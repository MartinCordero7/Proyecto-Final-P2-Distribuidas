import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { handleError } from '../src/errors.js';
import { createTask } from '../src/task-input.js';
import type { PersonalTaskRepository, Task, TaskHistoryReader } from '../src/task-repository-contract.js';
import { TaskRepository } from '../src/task-repository.js';
import { tasksRouter } from '../src/tasks.js';
import { InMemoryTaskRepository } from './support/in-memory-task-repository.js';

type Repository = PersonalTaskRepository & TaskHistoryReader;
type RepositoryFactory = (seed?: readonly Task[]) => Promise<Repository>;

const newOwner = () => `lsp-${randomUUID()}`;
const input = () => createTask.parse({ title: 'Preparar demostración', priority: 'high' });

function testRepositoryContract(makeRepository: RepositoryFactory) {
  describe('contrato de persistencia', () => {
    let repository: Repository;
    let owner: string;
    let other: string;

    beforeEach(async () => {
      repository = await makeRepository();
      owner = newOwner();
      other = newOwner();
    });

    it('LSP-CP01 crea una tarea con los datos validados y el propietario', async () => {
      const task = await repository.create(owner, input());
      expect(task).toMatchObject({ ...input(), ownerUid: owner, version: 1 });
      expect(task.id).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
      expect(Number.isFinite(task.createdAt.getTime())).toBe(true);
      expect(task.updatedAt).toEqual(task.createdAt);
    });

    it('LSP-CP02 recupera la tarea propia por su UUID', async () => {
      const task = await repository.create(owner, input());
      expect(await repository.read(owner, task.id)).toEqual(task);
      expect(await repository.read(owner, task.id.toUpperCase())).toEqual(task);
    });

    it('LSP-CP03 lista solamente las tareas del propietario', async () => {
      const owned = await repository.create(owner, input());
      const unrelated = await repository.create(other, input());
      expect(await repository.list(owner)).toEqual([owned]);
      expect(await repository.list(other)).toEqual([unrelated]);
    });

    it('LSP-CP04 devuelve ausencia al consultar una tarea ajena', async () => {
      const task = await repository.create(owner, input());
      expect(await repository.read(other, task.id)).toBeUndefined();
    });

    it('LSP-CP05 rechaza una edición ajena y conserva la tarea', async () => {
      const task = await repository.create(owner, input());
      expect(await repository.update(other, task.id, { status: 'completed', version: 1 })).toEqual({ kind: 'missing' });
      expect(await repository.read(owner, task.id)).toEqual(task);
    });

    it('LSP-CP06 rechaza un borrado ajeno y conserva la tarea', async () => {
      const task = await repository.create(owner, input());
      expect(await repository.remove(other, task.id)).toBe(false);
      expect(await repository.read(owner, task.id)).toEqual(task);
    });

    it('LSP-CP07 aplica el parche propio y conserva los campos omitidos', async () => {
      const task = await repository.create(owner, { ...input(), description: 'Borrador' });
      const updated = await repository.update(owner, task.id, { description: '', status: 'completed', version: 1 });
      expect(updated).toEqual({
        kind: 'ok', task: { ...task, description: '', status: 'completed', version: 2, updatedAt: expect.any(Date) },
      });
      expect(await repository.read(owner, task.id)).toEqual(updated.kind === 'ok' ? updated.task : undefined);
    });

    it('LSP-CP08 devuelve ausencia para un UUID inexistente', async () => {
      expect(await repository.read(owner, randomUUID())).toBeUndefined();
    });

    it('LSP-CP09 devuelve ausencia al editar un UUID inexistente', async () => {
      expect(await repository.update(owner, randomUUID(), { status: 'completed', version: 1 })).toEqual({ kind: 'missing' });
      expect(await repository.list(owner)).toEqual([]);
    });

    it('LSP-CP10 elimina una tarea propia existente', async () => {
      const task = await repository.create(owner, input());
      expect(await repository.remove(owner, task.id)).toBe(true);
      expect(await repository.read(owner, task.id)).toBeUndefined();
      expect(await repository.list(owner)).toEqual([]);
    });

    it('LSP-CP11 distingue el borrado exitoso de los intentos posteriores', async () => {
      const task = await repository.create(owner, input());
      expect(await repository.remove(owner, task.id)).toBe(true);
      expect(await repository.remove(owner, task.id)).toBe(false);
      expect(await repository.remove(owner, randomUUID())).toBe(false);
    });

    it('LSP-CP12 devuelve una lista vacía para el propietario sin tareas', async () => {
      await repository.create(other, input());
      expect(await repository.list(owner)).toEqual([]);
    });

    it('LSP-CP13 ordena por fecha descendente y desempata por UUID descendente', async () => {
      const [smaller, larger] = [randomUUID(), randomUUID()].sort();
      const seed = (id: string, time: string): Task => ({
        ...input(), id, ownerUid: owner, createdAt: new Date(time), updatedAt: new Date(time), version: 1,
      });
      const low = seed(smaller, '2026-01-01T00:00:01.000Z');
      const high = seed(larger, '2026-01-01T00:00:01.000Z');
      const older = seed(randomUUID(), '2026-01-01T00:00:00.000Z');
      const ordered = await makeRepository([low, older, high]);
      expect(await ordered.list(owner)).toEqual([high, low, older]);
    });

    it('LSP-CP14 devuelve copias que no modifican el almacenamiento por referencia', async () => {
      const task = await repository.create(owner, input());
      const original = structuredClone(task);
      task.title = 'Cambio en la copia';
      task.createdAt.setTime(0);
      const listed = await repository.list(owner);
      listed[0].description = 'Cambio en el listado';
      const read = await repository.read(owner, task.id);
      assert(read);
      read.updatedAt.setTime(0);
      expect(await repository.read(owner, task.id)).toEqual(original);
    });

    it('LSP-CP15 conserva fecha y versión para un parche idéntico', async () => {
      const task = await repository.create(owner, input());
      expect(await repository.update(owner, task.id, { version: 1, title: task.title })).toEqual({ kind: 'ok', task });
      expect(await repository.listHistory(owner, task.id)).toEqual([]);
    });

    it('LSP-CP16 rechaza la versión obsoleta y ordena solo cambios efectivos de estado', async () => {
      const task = await repository.create(owner, input());
      await repository.update(owner, task.id, { version: 1, status: 'in_progress' });
      expect(await repository.update(owner, task.id, { version: 1, status: 'completed' })).toEqual({ kind: 'conflict' });
      await repository.update(owner, task.id, { version: 2, title: 'Título revisado' });
      await repository.update(owner, task.id, { version: 3, status: 'completed' });
      expect(await repository.listHistory(owner, task.id)).toMatchObject([
        { previousStatus: 'in_progress', newStatus: 'completed', taskVersion: 4 },
        { previousStatus: 'pending', newStatus: 'in_progress', taskVersion: 2 },
      ]);
      expect(await repository.listHistory(other, task.id)).toBeUndefined();
      await repository.remove(owner, task.id);
      expect(await repository.listHistory(owner, task.id)).toBeUndefined();
    });
  });

  it('LSP-HTTP01 conserva el CRUD propio y los 404 ajenos o inexistentes en el mismo router', async () => {
    const repository = await makeRepository();
    const identities = { owner: newOwner(), other: newOwner() };
    const app = express();
    app.use(express.json());
    // Identidad controlada para aislar la sustitución del repositorio respecto a Firebase.
    app.use('/api/tasks', (req, res, next) => {
      const actor = req.get('X-LSP-Actor');
      assert(actor === 'owner' || actor === 'other');
      res.locals.identity = { uid: identities[actor] };
      next();
    }, tasksRouter(repository, repository));
    app.use(handleError);
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    try {
      const address = server.address();
      assert(address && typeof address !== 'string');
      const send = (actor: keyof typeof identities, method: string, path: string, body?: object) =>
        fetch(`http://127.0.0.1:${address.port}${path}`, {
          method,
          headers: { 'X-LSP-Actor': actor, 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        });

      const created = await send('owner', 'POST', '/api/tasks', { title: ' Preparar demostración ', priority: 'high' });
      expect(created.status).toBe(201);
      const location = created.headers.get('location');
      assert(location && location.startsWith('/api/tasks/'));
      const initial: unknown = await created.json();
      expect(initial).toMatchObject({ data: { ...input(), ownerUid: identities.owner } });
      const own = await send('owner', 'GET', location);
      expect(own.status).toBe(200);
      expect(await own.json()).toEqual(initial);

      const patch = { status: 'completed', version: 1 };
      const edited = await send('owner', 'PATCH', location, patch);
      expect(edited.status).toBe(200);
      const updated: unknown = await edited.json();
      expect(updated).toMatchObject({ data: { ...input(), status: patch.status, version: 2, ownerUid: identities.owner } });

      const absent = `/api/tasks/${randomUUID()}`;
      const scenarios = [
        { actor: 'other', path: location },
        { actor: 'owner', path: absent },
      ] as const;
      for (const { actor, path } of scenarios) {
        for (const method of ['GET', 'PATCH', 'DELETE']) {
          const response = await send(actor, method, path, method === 'PATCH' ? { title: 'Edición rechazada', version: 1 } : undefined);
          expect(response.status).toBe(404);
          expect(await response.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
        }
      }

      expect(await (await send('owner', 'GET', location)).json()).toEqual(updated);
      const removed = await send('owner', 'DELETE', location);
      expect(removed.status).toBe(204);
      expect(await removed.text()).toBe('');
      expect((await send('owner', 'DELETE', location)).status).toBe(404);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  });
}

describe('En memoria', () => {
  testRepositoryContract(async seed => new InMemoryTaskRepository(seed));
});

describe.runIf(process.env.SECURETASK_LSP_POSTGRES === '1')('PostgreSQL real', () => {
  let db: pg.Pool;

  beforeAll(async () => {
    const port = Number(process.env.PGPORT);
    if (process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== 'securetask_lsp_test' ||
        !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('Usa la base desechable securetask_lsp_test publicada en loopback.');
    }
    db = new pg.Pool({ connectionTimeoutMillis: 5_000 });
    const { rows } = await db.query<{ name: string }>('SELECT current_database() AS name');
    assert.equal(rows[0].name, 'securetask_lsp_test');
  });

  afterAll(async () => { await db?.end(); });

  testRepositoryContract(async seed => {
    for (const task of seed ?? []) {
      await db.query(
        'INSERT INTO tasks (id, owner_uid, title, description, status, priority, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [task.id, task.ownerUid, task.title, task.description, task.status, task.priority, task.createdAt, task.updatedAt],
      );
    }
    return new TaskRepository(db);
  });
});
