import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import express from 'express';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { handleError } from '../src/errors.js';
import { migrate } from '../src/migrate.js';
import { createTask } from '../src/task-input.js';
import { TaskRepository } from '../src/task-repository.js';
import { tasksRouter } from '../src/tasks.js';

describe.runIf(process.env.SECURETASK_ACID_POSTGRES === '1')('PostgreSQL desechable · ACID', () => {
  let writer: pg.Pool;
  let observer: pg.Pool;
  let repository: TaskRepository;
  let server: Server;
  let origin: string;
  const fixturePassword = process.env.SECURETASK_ACID_MIGRATOR_PASSWORD;
  const owner = 'acid-owner';
  const other = 'acid-other';

  beforeAll(async () => {
    const port = Number(process.env.PGPORT);
    assert(process.env.PGHOST === '127.0.0.1' && process.env.PGDATABASE === 'securetask_lsp_test' &&
      Number.isInteger(port) && port > 0 && port <= 65535, 'Se requiere la base desechable securetask_lsp_test en loopback.');
    observer = new pg.Pool({
      connectionTimeoutMillis: 5000, application_name: 'securetask-acid-observer',
      ...(fixturePassword ? { user: 'securetask_migrator', password: fixturePassword } : {}),
    });
    const { rows: [target] } = await observer.query<{ database: string }>('SELECT current_database() AS database');
    assert.equal(target.database, 'securetask_lsp_test');
    writer = new pg.Pool({
      connectionTimeoutMillis: 5000, statement_timeout: 10_000, application_name: 'securetask-acid-write', max: 4,
    });
    repository = new TaskRepository(writer);
    const app = express();
    app.use(express.json());
    app.use('/tasks', (req, res, next) => {
      res.locals.identity = { uid: req.get('X-Test-Actor') ?? owner };
      next();
    }, tasksRouter(repository, repository));
    app.use(handleError);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address === 'object');
    origin = 'http://127.0.0.1:' + address.port;
  });

  afterAll(async () => {
    if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await writer?.end();
    await observer?.end();
  });

  const create = (uid = owner) => repository.create(uid, createTask.parse({ title: 'Tarea sintética ACID' }));
  const patch = (id: string, body: object, uid = owner) => fetch(origin + '/tasks/' + id, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Test-Actor': uid }, body: JSON.stringify(body),
  });
  const history = (id: string, uid = owner) => fetch(origin + '/tasks/' + id + '/history', { headers: { 'X-Test-Actor': uid } });

  async function snapshot(id: string) {
    const { rows: [row] } = await observer.query<{ snapshot: unknown }>(`
      SELECT jsonb_build_object(
        'task', to_jsonb(t),
        'events', COALESCE((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.task_version)
                            FROM task_history h WHERE h.task_id = t.id), '[]'::jsonb)
      ) AS snapshot FROM tasks t WHERE t.id = $1`, [id]);
    return row?.snapshot;
  }

  async function waitForBlockedQueries(fragment: string, count: number) {
    const deadline = Date.now() + 4500;
    while (Date.now() < deadline) {
      const { rows: [row] } = await writer.query<{ waiting: number }>(
        `SELECT count(DISTINCT pid)::int AS waiting FROM pg_stat_activity
         WHERE application_name = 'securetask-acid-write' AND state = 'active'
           AND wait_event_type = 'Lock' AND position($1 in query) > 0`, [fragment],
      );
      if (row.waiting === count) return row.waiting;
      await delay(20);
    }
    throw new Error('No se observaron las sesiones de actualización bloqueadas en PostgreSQL.');
  }

  it('ACI-CP01 confirma tarea, versión y evento con el actor autenticado', async () => {
    const task = await create();
    const response = await patch(task.id, { version: 1, status: 'in_progress' });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { status: 'in_progress', version: 2 } });
    const committed = await snapshot(task.id);
    expect(committed).toMatchObject({
      task: { status: 'in_progress', version: 2 },
      events: [{ previous_status: 'pending', new_status: 'in_progress', task_version: 2, changed_by: owner }],
    });
    console.info('ACI-CP01 PostgreSQL confirmó estado in_progress, versión 2 y un evento pending → in_progress.');
  });

  it('ACI-CP02 revierte todo al fallar el INSERT y ACI-CP05 permite confirmar después', async () => {
    const uid = 'acid-rollback-fixture';
    const task = await create(uid);
    const before = await snapshot(task.id);
    await observer.query(`
      CREATE FUNCTION acid_test_reject_history() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (SELECT FROM tasks WHERE id = NEW.task_id AND version = NEW.task_version
                   AND status = 'completed' AND title = 'Título provisional' AND priority = 'high') THEN
          RAISE EXCEPTION 'ACI: UPDATE visible dentro de la transacción, INSERT rechazado' USING ERRCODE = 'P0702';
        END IF;
        RAISE EXCEPTION 'El UPDATE no alcanzó el punto de fallo previsto' USING ERRCODE = 'P0703';
      END;
      $$`);
    try {
      await observer.query(`CREATE TRIGGER acid_test_reject_history BEFORE INSERT ON task_history
        FOR EACH ROW WHEN (NEW.changed_by = 'acid-rollback-fixture') EXECUTE FUNCTION acid_test_reject_history()`);
      await expect(repository.update(uid, task.id, {
        version: 1, status: 'completed', title: 'Título provisional', priority: 'high', description: 'Borrador provisional',
      })).rejects.toMatchObject({ code: 'P0702' });
      const after = await snapshot(task.id);
      expect(after).toEqual(before);
      console.info('ACI-CP02 SQLSTATE P0702 confirmó UPDATE previo al fallo. SQL independiente: misma fila completa y mismos eventos tras ROLLBACK.');
      console.info('ACI-CP02 SQL antes: ' + JSON.stringify(before));
      console.info('ACI-CP02 SQL después: ' + JSON.stringify(after));
      console.info('EXC-CP13: el fallo del INSERT preservó la excepción PostgreSQL, la fila y el historial.');
    } finally {
      await observer.query('DROP TRIGGER IF EXISTS acid_test_reject_history ON task_history');
      await observer.query('DROP FUNCTION acid_test_reject_history()');
    }
    expect(await repository.update(uid, task.id, { version: 1, status: 'completed' })).toMatchObject({
      kind: 'ok', task: { version: 2, status: 'completed' },
    });
    expect(await repository.listHistory(uid, task.id)).toHaveLength(1);
    expect(writer.waitingCount).toBe(0);
    expect(writer.idleCount).toBe(writer.totalCount);
    console.info('ACI-CP05 confirmó una edición posterior, con los clientes devueltos al pool.');
  });

  it('EXC-CP12 trata una restricción interna de historial como HTTP 500 y revierte la edición', async () => {
    const uid = 'exc-internal-constraint';
    const task = await create(uid);
    const before = await snapshot(task.id);
    await observer.query(`ALTER TABLE task_history ADD CONSTRAINT exc_test_history_actor
      CHECK (changed_by <> 'exc-internal-constraint')`);
    try {
      const result = await patch(task.id, { version: 1, status: 'completed' }, uid);
      expect(result.status).toBe(500);
      const payload = await result.json();
      expect(payload).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'No se pudo completar la operación.' } });
      expect(await snapshot(task.id)).toEqual(before);
      console.info('EXC-CP12 PostgreSQL CHECK interno → HTTP 500 ' + JSON.stringify(payload) + ' · datos y versión intactos.');
    } finally {
      await observer.query('ALTER TABLE task_history DROP CONSTRAINT exc_test_history_actor');
    }
  });

  it('ACI-CP03 una edición de título incrementa la versión y un parche idéntico la conserva', async () => {
    const task = await create();
    expect(await repository.update(owner, task.id, { version: 1, title: 'Título revisado' })).toMatchObject({
      kind: 'ok', task: { version: 2 },
    });
    const before = await snapshot(task.id);
    expect((await patch(task.id, { version: 2, title: 'Título revisado', status: 'pending' })).status).toBe(200);
    expect(await snapshot(task.id)).toEqual(before);
    expect(await repository.listHistory(owner, task.id)).toEqual([]);
  });

  it('ACI-CP04 y AIS-CP07 ocultan recursos ajenos aunque la versión sea obsoleta', async () => {
    const task = await create();
    await repository.update(owner, task.id, { version: 1, status: 'in_progress' });
    const before = await snapshot(task.id);
    const response = await patch(task.id, { version: 1, status: 'completed' }, other);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
    expect(await snapshot(task.id)).toEqual(before);
  });

  it('CON-CP01 admite los tres estados actuales sin limitar sus transiciones', async () => {
    const task = await create();
    const states = ['in_progress', 'completed', 'pending'];
    for (const [index, status] of states.entries()) {
      const response = await patch(task.id, { version: index + 1, status });
      expect(response.status).toBe(200);
    }
    expect(await repository.listHistory(owner, task.id)).toMatchObject([
      { previousStatus: 'completed', newStatus: 'pending', taskVersion: 4 },
      { previousStatus: 'in_progress', newStatus: 'completed', taskVersion: 3 },
      { previousStatus: 'pending', newStatus: 'in_progress', taskVersion: 2 },
    ]);
  });

  it('CON-CP02 rechaza estado, prioridad, versión y campos de identidad inválidos en HTTP', async () => {
    const task = await create();
    const before = await snapshot(task.id);
    for (const body of [
      { version: 1, status: 'archived' }, { status: 'completed' }, { version: 0, status: 'completed' },
      { version: '1', status: 'completed' }, { version: 2_147_483_648, status: 'completed' },
      { version: 1, changed_by: other, status: 'completed' }, { version: 1, priority: 'urgent' },
    ]) {
      const response = await patch(task.id, body);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: 'INVALID_INPUT' } });
    }
    expect(await snapshot(task.id)).toEqual(before);
  });

  it('CON-CP03 PostgreSQL rechaza estados y prioridades inválidos', async () => {
    const task = await create();
    await expect(writer.query('UPDATE tasks SET status = $2 WHERE id = $1', [task.id, 'archived']))
      .rejects.toMatchObject({ code: '23514', constraint: 'tasks_status_check' });
    await expect(writer.query('UPDATE tasks SET priority = $2 WHERE id = $1', [task.id, 'urgent']))
      .rejects.toMatchObject({ code: '23514', constraint: 'tasks_priority_check' });
    await expect(insertHistory(task.id, 'pending', 'archived', owner, 2))
      .rejects.toMatchObject({ code: '23514', constraint: 'task_history_new_status_check' });
    console.info('CON-CP03 PostgreSQL devolvió 23514 por estado, prioridad y estado del historial inválidos.');
  });

  const insertHistory = (id: string, before: string, after: string, uid: string, version: number) => writer.query(
    'INSERT INTO task_history (task_id, previous_status, new_status, changed_by, task_version) VALUES ($1,$2,$3,$4,$5)',
    [id, before, after, uid, version],
  );

  it('CON-CP04 rechaza un evento huérfano con SQLSTATE 23503', async () => {
    await expect(insertHistory(randomUUID(), 'pending', 'completed', owner, 2)).rejects.toMatchObject({ code: '23503' });
  });

  it('CON-CP05 rechaza estados iguales y actores vacíos con SQLSTATE 23514', async () => {
    const task = await create();
    await expect(insertHistory(task.id, 'pending', 'pending', owner, 2))
      .rejects.toMatchObject({ code: '23514', constraint: 'task_history_status_changed' });
    await expect(insertHistory(task.id, 'pending', 'completed', ' ', 2))
      .rejects.toMatchObject({ code: '23514', constraint: 'task_history_changed_by_check' });
  });

  it('CON-CP06 rechaza versiones inválidas y nulas con SQLSTATE 23514 y 23502', async () => {
    const task = await create();
    await expect(writer.query('UPDATE tasks SET version = 0 WHERE id = $1', [task.id]))
      .rejects.toMatchObject({ code: '23514', constraint: 'tasks_version_positive' });
    await expect(writer.query('UPDATE tasks SET version = NULL WHERE id = $1', [task.id]))
      .rejects.toMatchObject({ code: '23502', column: 'version' });
    await expect(insertHistory(task.id, 'pending', 'completed', owner, 1))
      .rejects.toMatchObject({ code: '23514', constraint: 'task_history_task_version_check' });
  });

  it('CON-CP07 rechaza una segunda entrada para la misma tarea y versión con SQLSTATE 23505', async () => {
    const task = await create();
    await repository.update(owner, task.id, { version: 1, status: 'completed' });
    await expect(insertHistory(task.id, 'pending', 'completed', owner, 2))
      .rejects.toMatchObject({ code: '23505', constraint: 'task_history_task_version_key' });
  });

  it('CON-CP08 elimina el historial en cascada', async () => {
    const task = await create();
    await repository.update(owner, task.id, { version: 1, status: 'completed' });
    expect(await repository.remove(owner, task.id)).toBe(true);
    const count = await observer.query<{ count: number }>('SELECT count(*)::int AS count FROM task_history WHERE task_id = $1', [task.id]);
    expect(count.rows[0].count).toBe(0);
  });

  it('CON-CP09 distingue historial vacío propio de ausencia y oculta el historial ajeno', async () => {
    const task = await create();
    const empty = await history(task.id);
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ data: [] });
    await repository.update(owner, task.id, { version: 1, status: 'completed' });
    expect((await history(task.id, other)).status).toBe(404);
    expect((await history(randomUUID())).status).toBe(404);
    expect(await (await history(task.id)).json()).toEqual({ data: [{
      id: expect.any(String), previousStatus: 'pending', newStatus: 'completed',
      changedAt: expect.any(String), taskVersion: 2,
    }] });
  });

  it('CON-CP10 aplica migraciones en un esquema vacío y las vuelve a ejecutar sin alterar datos', async () => {
    const schema = fixturePassword ? 'acid_migration_test' : 'acid_' + randomUUID().replaceAll('-', '');
    if (!fixturePassword) await observer.query(`CREATE SCHEMA ${schema}`);
    const clean = new pg.Pool({
      options: '-c search_path=' + schema,
      ...(fixturePassword ? { user: 'securetask_migrator', password: fixturePassword } : {}),
    });
    try {
      await migrate(clean, new URL('../migrations/', import.meta.url));
      const fresh = new TaskRepository(clean);
      const task = await fresh.create(owner, createTask.parse({ title: 'Base vacía ACID' }));
      await fresh.update(owner, task.id, { version: 1, status: 'in_progress' });
      await migrate(clean, new URL('../migrations/', import.meta.url));
      const { rows } = await clean.query('SELECT name FROM schema_migrations ORDER BY name');
      expect(rows).toEqual([{ name: '001_tasks.sql' }, { name: '002_task_history.sql' }]);
      expect(await fresh.read(owner, task.id)).toMatchObject({ title: task.title, version: 2 });
      expect(await fresh.listHistory(owner, task.id)).toHaveLength(1);
    } finally {
      await clean.end();
      if (fixturePassword) {
        await observer.query('DROP TABLE IF EXISTS acid_migration_test.task_history, acid_migration_test.tasks, acid_migration_test.schema_migrations');
      } else {
        await observer.query(`DROP SCHEMA ${schema} CASCADE`);
      }
    }
  });

  it('AIS-CP01 acepta la versión vigente, AIS-CP02 devuelve 409 y AIS-CP06 permite recuperar y editar', async () => {
    const task = await create();
    expect((await patch(task.id, { version: 1, status: 'in_progress' })).status).toBe(200);
    const stale = await patch(task.id, { version: 1, status: 'completed' });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ error: { code: 'TASK_VERSION_CONFLICT' } });
    const recovered = await fetch(origin + '/tasks/' + task.id);
    expect(recovered.status).toBe(200);
    const { data } = await recovered.json();
    expect(data.version).toBe(2);
    const response = await patch(task.id, { version: data.version, status: 'completed' });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { version: 3, status: 'completed' } });
  });

  it('AIS-CP03 y AIS-CP05 coordinan dos PATCH y conservan un solo incremento y evento', async () => {
    for (let round = 1; round <= 3; round++) {
      const task = await create();
      const locker = await observer.connect();
      let competitors: Promise<Response>[] = [];
      try {
        await locker.query('BEGIN');
        await locker.query('SELECT id FROM tasks WHERE id = $1 FOR UPDATE', [task.id]);
        competitors = [
          patch(task.id, { version: 1, status: 'in_progress' }),
          patch(task.id, { version: 1, status: 'completed' }),
        ];
        const waiting = await waitForBlockedQueries('FOR UPDATE', 2);
        expect(waiting).toBe(2);
      } finally {
        try { await locker.query('ROLLBACK'); } finally { locker.release(); }
      }
      const responses = await Promise.all(competitors);
      expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
      const [winner, loser] = responses[0].status === 200 ? responses : responses.toReversed();
      const { data } = await winner.json();
      expect(data).toMatchObject({ version: 2 });
      expect(await loser.json()).toMatchObject({ error: { code: 'TASK_VERSION_CONFLICT' } });
      expect(await snapshot(task.id)).toMatchObject({
        task: { version: 2, status: data.status },
        events: [{ previous_status: 'pending', new_status: data.status, task_version: 2 }],
      });
      console.info(`AIS-CP03/AIS-CP05 ronda ${round}: 2 PID observados en Lock; HTTP 200/409; versión 1 → 2; un evento hacia ${data.status}.`);
    }
  }, 18_000);

  it('AIS-CP04 una conexión lectora solo observa datos confirmados', async () => {
    const uid = 'acid-visibility-fixture';
    const task = await create(uid);
    const before = await snapshot(task.id);
    const locker = await observer.connect();
    let pending: Promise<Response> | undefined;
    await observer.query(`
      CREATE FUNCTION acid_test_pause_history() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM pg_advisory_xact_lock(70100904);
        RETURN NEW;
      END;
      $$`);
    try {
      await observer.query(`CREATE TRIGGER acid_test_pause_history BEFORE INSERT ON task_history
        FOR EACH ROW WHEN (NEW.changed_by = 'acid-visibility-fixture') EXECUTE FUNCTION acid_test_pause_history()`);
      await locker.query('BEGIN');
      await locker.query('SELECT pg_advisory_xact_lock(70100904)');
      pending = patch(task.id, { version: 1, status: 'completed' }, uid);
      expect(await waitForBlockedQueries('INSERT INTO task_history', 1)).toBe(1);
      const { rows: [setting] } = await observer.query('SHOW transaction_isolation');
      expect(setting.transaction_isolation).toBe('read committed');
      expect(await snapshot(task.id)).toEqual(before);
      console.info('AIS-CP04 READ COMMITTED: INSERT bloqueado tras UPDATE, lector externo aún vio versión 1 e historial vacío.');
    } finally {
      try {
        await locker.query('ROLLBACK');
        if (pending) expect((await pending).status).toBe(200);
      } finally {
        locker.release();
        await observer.query('DROP TRIGGER IF EXISTS acid_test_pause_history ON task_history');
        await observer.query('DROP FUNCTION acid_test_pause_history()');
      }
    }
    expect(await snapshot(task.id)).toMatchObject({
      task: { version: 2, status: 'completed' },
      events: [{ new_status: 'completed', task_version: 2 }],
    });
  }, 12_000);
});
