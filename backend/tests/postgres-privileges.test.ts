import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../src/migrate.js';
import { TaskRepository } from '../src/task-repository.js';
import { createTask } from '../src/task-input.js';

describe.runIf(process.env.SECURETASK_SQL_PRIVILEGES === '1')('PostgreSQL desechable · mínimo privilegio', () => {
  let app: pg.Pool;
  let migrator: pg.Pool;
  const migrations = new URL('../migrations/', import.meta.url);

  beforeAll(async () => {
    assert.equal(process.env.PGHOST, '127.0.0.1');
    assert.equal(process.env.PGPORT, '15434');
    assert.equal(process.env.PGDATABASE, 'securetask_lsp_test');
    assert.equal(process.env.PGUSER, 'securetask_app');
    assert(process.env.SECURETASK_ACID_MIGRATOR_PASSWORD);
    app = new pg.Pool({ connectionTimeoutMillis: 5000 });
    migrator = new pg.Pool({ user: 'securetask_migrator',
      password: process.env.SECURETASK_ACID_MIGRATOR_PASSWORD, connectionTimeoutMillis: 5000 });
    const { rows: [role] } = await app.query('SELECT current_user AS name, current_database() AS db');
    assert.deepEqual(role, { name: 'securetask_app', db: 'securetask_lsp_test' });
  });

  afterAll(async () => {
    await Promise.all([app?.end(), migrator?.end()]);
  });

  it('PRIV-CP01 confirma atributos, membresía, esquema y propiedad', async () => {
    const roles = await app.query(`
      SELECT rolname, rolsuper, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls, rolinherit
      FROM pg_roles WHERE rolname IN ('securetask_app', 'securetask_migrator') ORDER BY rolname`);
    expect(roles.rows).toEqual(['securetask_app', 'securetask_migrator'].map(rolname => ({
      rolname, rolsuper: false, rolcreaterole: false, rolcreatedb: false,
      rolreplication: false, rolbypassrls: false, rolinherit: false,
    })));
    const objects = await app.query(`
      SELECT nspowner::regrole::text AS owner FROM pg_namespace WHERE nspname = 'public'
      UNION ALL SELECT relowner::regrole::text FROM pg_class
      WHERE relnamespace = 'public'::regnamespace AND relname IN ('tasks', 'task_history', 'schema_migrations')`);
    expect(objects.rows).toEqual(Array.from({ length: 4 }, () => ({ owner: 'securetask_migrator' })));
    const rights = await app.query(`
      SELECT EXISTS (SELECT FROM pg_auth_members WHERE member = current_user::regrole) AS member,
             has_schema_privilege('public', 'CREATE') AS schema_create,
             has_database_privilege(current_database(), 'TEMP') AS temporary,
             has_table_privilege('public.tasks', 'SELECT WITH GRANT OPTION') AS grant_option,
             has_database_privilege('postgres', 'CONNECT') AS other_db`);
    expect(rights.rows).toEqual([{
      member: false, schema_create: false, temporary: false, grant_option: false, other_db: false,
    }]);
  });

  it.each([
    ['PRIV-CP02', 'CREATE ROLE securetask_privilege_fixture'],
    ['PRIV-CP03', 'CREATE DATABASE securetask_privilege_fixture'],
    ['PRIV-CP04', 'CREATE TABLE public.securetask_privilege_fixture (id int)'],
    ['PRIV-CP05', 'ALTER TABLE public.tasks ADD COLUMN security_fixture int'],
    ['PRIV-CP06', 'DROP TABLE public.task_history'],
    ['PRIV-CP07', 'GRANT securetask_migrator TO securetask_app'],
    ['PRIV-CP08', "INSERT INTO public.schema_migrations VALUES ('fixture')"],
    ['PRIV-CP09 UPDATE', 'UPDATE public.task_history SET task_version = 3 WHERE false'],
    ['PRIV-CP09 DELETE', 'DELETE FROM public.task_history WHERE false'],
    ['PRIV-CP09 TRUNCATE', 'TRUNCATE public.task_history'],
    ['PRIV-CP13', 'CREATE TEMP TABLE securetask_privilege_fixture (id int)'],
  ])('%s rechaza la operación con SQLSTATE 42501', async (id, sql) => {
    const client = await app.connect();
    try {
      // CREATE DATABASE cannot run in a transaction. Guard its test with the role attribute.
      if (id === 'PRIV-CP03') {
        const { rows } = await client.query('SELECT rolcreatedb FROM pg_roles WHERE rolname = current_user');
        expect(rows[0]?.rolcreatedb).toBe(false);
      } else {
        await client.query('BEGIN');
      }
      await expect(client.query(sql)).rejects.toMatchObject({ code: '42501' });
      console.info(id + ' SQLSTATE 42501');
    } finally {
      if (id !== 'PRIV-CP03') await client.query('ROLLBACK');
      client.release();
    }
  });

  it('PRIV-CP10 permite CRUD, historial y cascada con la cuenta de aplicación', async () => {
    const tasks = new TaskRepository(app);
    const uid = 'privilege-fixture-' + randomUUID();
    const task = await tasks.create(uid, createTask.parse({ title: 'Tarea sintética de privilegios' }));
    expect(await tasks.read(uid, task.id)).toMatchObject({ version: 1 });
    expect(await tasks.update(uid, task.id, { version: 1, status: 'completed' })).toMatchObject({ kind: 'ok' });
    expect(await tasks.listHistory(uid, task.id)).toMatchObject([{ taskVersion: 2, newStatus: 'completed' }]);
    expect(await tasks.remove(uid, task.id)).toBe(true);
    const events = await app.query('SELECT id FROM public.task_history WHERE task_id = $1', [task.id]);
    expect(events.rowCount).toBe(0);
  });

  it('PRIV-CP11 aplica el migrador con su propio usuario y conserva el registro', async () => {
    await migrate(migrator, migrations);
    const result = await migrator.query('SELECT name FROM public.schema_migrations ORDER BY name');
    expect(result.rows).toEqual([{ name: '001_tasks.sql' }, { name: '002_task_history.sql' }]);
  });

  it('PRIV-CP12 rechaza el migrador con la cuenta de aplicación', async () => {
    await expect(migrate(app, migrations)).rejects.toMatchObject({ code: '42501' });
  });

  it('PRIV-CP14 rechaza la conexión a la base administrativa', async () => {
    const administrative = new pg.Client({ database: 'postgres', connectionTimeoutMillis: 5000 });
    try {
      await expect(administrative.connect()).rejects.toMatchObject({ code: '42501' });
    } finally {
      await administrative.end();
    }
  });
});
