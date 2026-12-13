import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { expect, expectTypeOf, it, vi } from 'vitest';
import { adminStats, countUsers, listAdminTasks, listAdminUsers } from '../src/admin-handlers.js';
import { handleError } from '../src/errors.js';
import type { Task } from '../src/task-repository-contract.js';
import { registerTaskReads, registerTaskWrites } from '../src/tasks.js';

const owner = 'isp-owner';
const task: Task = {
  id: '243bbade-7e68-4f28-8d74-33d447d123aa',
  ownerUid: owner,
  title: 'Revisar contratos',
  description: '',
  status: 'completed',
  priority: 'high',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  version: 1,
};
const listedUser = { uid: owner, disabled: false, metadata: { creationTime: 'Thu, 01 Jan 2026 00:00:00 GMT' } };
const taskPath = '/tasks/' + task.id;

async function withHttp(router: express.Router, run: (origin: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.locals.identity = { uid: owner };
    next();
  });
  app.use(router);
  app.use(handleError);
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address === 'object');
    await run('http://127.0.0.1:' + address.port);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

it('ISP-CP01 atiende las consultas personales con solo list y read', async () => {
  const reader = { list: vi.fn(async () => [task]), read: vi.fn(async () => task) };
  const router = express.Router();
  registerTaskReads(router, reader);

  await withHttp(express.Router().use('/tasks', router), async origin => {
    const list = await fetch(origin + '/tasks');
    const read = await fetch(origin + taskPath);
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({ data: [{ id: task.id }] });
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ data: { id: task.id } });
  });
  expect(reader.list).toHaveBeenCalledWith(owner);
  expect(reader.read).toHaveBeenCalledWith(owner, task.id);
});

it('ISP-CP02 crea, actualiza y elimina con solo create, update y remove', async () => {
  const writer = {
    create: vi.fn(async () => task),
    update: vi.fn(async () => ({ kind: 'ok' as const, task })),
    remove: vi.fn(async () => true),
  };
  const router = express.Router();
  registerTaskWrites(router, writer);
  const headers = { 'content-type': 'application/json' };
  await withHttp(express.Router().use('/tasks', router), async origin => {
    const created = await fetch(origin + '/tasks', {
      method: 'POST', headers, body: JSON.stringify({ title: task.title, status: 'completed', priority: 'high' }),
    });
    expect(created.status).toBe(201);
    expect(created.headers.get('location')).toBe('/api' + taskPath);
    expect(await created.json()).toMatchObject({ data: { id: task.id } });
    const updated = await fetch(origin + taskPath, {
      method: 'PATCH', headers, body: JSON.stringify({ status: 'completed', version: 1 }),
    });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ data: { status: 'completed' } });
    expect((await fetch(origin + taskPath, { method: 'DELETE' })).status).toBe(204);
  });
  expect(writer.create).toHaveBeenCalledWith(owner, {
    title: task.title, description: '', status: 'completed', priority: 'high',
  });
  expect(writer.update).toHaveBeenCalledWith(owner, task.id, { status: 'completed', version: 1 });
  expect(writer.remove).toHaveBeenCalledWith(owner, task.id);
});

it('ISP-CP03 countUsers recibe un doble que solo expone listUsers', async () => {
  const listUsers = vi.fn(async () => ({ users: [listedUser] }));
  expect(await countUsers({ listUsers })).toBe(1);
  expect(listUsers).toHaveBeenCalledExactlyOnceWith(1000, undefined);
});

it('ISP-CP04 countUsers sigue el cursor y suma todas las páginas', async () => {
  const listUsers = vi.fn(async (_limit?: number, cursor?: string) => cursor
    ? { users: [{ ...listedUser, uid: 'isp-other' }] }
    : { users: [listedUser], pageToken: 'next-page' });
  expect(await countUsers({ listUsers })).toBe(2);
  expect(listUsers.mock.calls).toEqual([[1000, undefined], [1000, 'next-page']]);
});

it('ISP-CP05 countUsers devuelve cero cuando no hay usuarios', async () => {
  expect(await countUsers({ listUsers: async () => ({ users: [] }) })).toBe(0);
});

it('ISP-CP06 los consumidores ADMIN reciben solo su operación de consulta', async () => {
  const listSystem = vi.fn(async () => ({ items: [task], hasNext: false, total: 26 }));
  const counts = { pending: 0, in_progress: 0, completed: 1, total: 1 };
  const countByStatus = vi.fn(async () => counts);
  const listUsers = vi.fn(async (limit?: number, _cursor?: string) => limit === 25
    ? { users: [{ ...listedUser, customClaims: { admin: true } }], pageToken: 'next-page' }
    : { users: [listedUser] });
  const router = express.Router();
  router.get('/tasks', listAdminTasks({ listSystem }, 25));
  router.get('/users', listAdminUsers({ listUsers }, 25));
  router.get('/stats', adminStats({ countByStatus }, { listUsers }));

  await withHttp(router, async origin => {
    const tasks = await fetch(origin + '/tasks?page=2&status=completed&priority=high');
    expect(tasks.status).toBe(200);
    expect(await tasks.json()).toMatchObject({ data: { items: [{ id: task.id }], hasNext: false, total: 26 } });
    const users = await fetch(origin + '/users?cursor=previous-page');
    expect(users.status).toBe(200);
    expect(await users.json()).toEqual({ data: { items: [{
      uid: owner, email: null, name: null, role: 'ADMIN', disabled: false, createdAt: listedUser.metadata.creationTime,
    }], nextCursor: 'next-page' } });
    const stats = await fetch(origin + '/stats');
    expect(stats.status).toBe(200);
    expect(await stats.json()).toEqual({ data: { users: 1, tasks: counts } });
  });
  expect(listSystem).toHaveBeenCalledExactlyOnceWith(2, 25, { status: 'completed', priority: 'high' });
  expect(listUsers.mock.calls).toEqual([[25, 'previous-page'], [1000, undefined]]);
  expect(countByStatus).toHaveBeenCalledTimes(1);
});

it('ISP-CP07 las firmas de los consumidores declaran solo las operaciones requeridas', () => {
  expectTypeOf<keyof Parameters<typeof registerTaskReads>[1]>().toEqualTypeOf<'list' | 'read'>();
  expectTypeOf<keyof Parameters<typeof registerTaskWrites>[1]>().toEqualTypeOf<'create' | 'update' | 'remove'>();
  expectTypeOf<keyof Parameters<typeof countUsers>[0]>().toEqualTypeOf<'listUsers'>();
  expectTypeOf<keyof Parameters<typeof listAdminUsers>[0]>().toEqualTypeOf<'listUsers'>();
  expectTypeOf<keyof Parameters<typeof listAdminTasks>[0]>().toEqualTypeOf<'listSystem'>();
  expectTypeOf<keyof Parameters<typeof adminStats>[0]>().toEqualTypeOf<'countByStatus'>();
  expectTypeOf<keyof Parameters<typeof adminStats>[1]>().toEqualTypeOf<'listUsers'>();
});
