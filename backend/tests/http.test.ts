import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import { createApp, type AppDependencies } from '../src/app.js';
import { InMemoryTaskRepository } from './support/in-memory-task-repository.js';

const taskCounts = { pending: 0, in_progress: 0, completed: 0, total: 0 };
let server: Server | undefined;

function dependencies(overrides: Partial<AppDependencies> = {}): AppDependencies {
  const tasks = new InMemoryTaskRepository();
  return {
    origin: 'http://localhost:8080',
    tasks,
    taskHistory: tasks,
    adminTasks: { listSystem: async () => ({ items: [], hasNext: false }) },
    taskStatus: { countByStatus: async () => taskCounts },
    tokenVerifier: {
      async verifyIdToken(credential) {
        switch (credential) {
          case 'fixture-owner':
          case 'fixture-other':
            return { uid: credential, firebase: { sign_in_provider: 'password' } };
          case 'fixture-admin':
            return { uid: credential, firebase: { sign_in_provider: 'password' }, admin: true };
          default:
            throw Object.assign(new Error('Credencial rechazada por el doble'), { code: 'auth/argument-error' });
        }
      },
    },
    adminAccounts: { getUser: async () => ({ disabled: false, customClaims: { admin: true } }) },
    userLister: { listUsers: async () => ({ users: [] }) },
    checkHealth: async () => {},
    ...overrides,
  };
}

async function mount(deps: AppDependencies) {
  server = createApp(deps).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  return (path: string, init?: RequestInit) => fetch('http://127.0.0.1:' + address.port + path, init);
}

afterEach(async () => {
  const running = server;
  server = undefined;
  if (running) await new Promise<void>((resolve, reject) => running.close(error => error ? reject(error) : resolve()));
});

function session(credential: string): HeadersInit {
  return { Authorization: 'Bearer ' + credential };
}

function taskWrite(method: 'POST' | 'PATCH', credential: string, body: Record<string, string | number>): RequestInit {
  const headers = new Headers(session(credential));
  headers.set('Content-Type', 'application/json');
  return { method, headers, body: JSON.stringify(body) };
}

function createdTaskPath(response: Response): string {
  expect(response.status).toBe(201);
  const path = response.headers.get('location');
  assert(path && path.startsWith('/api/tasks/'));
  return path;
}

it('DIP-CP01 monta Express con dependencias alternativas', async () => {
  const request = await mount(dependencies());
  const response = await request('/ruta-inexistente');
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
});

it('DIP-CP02 ofrece salud pública mediante una comprobación inyectada', async () => {
  const checkHealth = vi.fn(async () => {});
  const request = await mount(dependencies({ checkHealth }));
  const response = await request('/api/health');
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(await response.json()).toEqual({ data: { status: 'ok' } });
  expect(checkHealth).toHaveBeenCalledTimes(1);
});

it('DIP-CP03 conserva HTTP 500 y la respuesta genérica si falla salud', async () => {
  const checkHealth = vi.fn(async () => { throw new Error('Fallo controlado de infraestructura'); });
  const request = await mount(dependencies({ checkHealth }));
  const response = await request('/api/health');
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({
    error: { code: 'INTERNAL_ERROR', message: 'No se pudo completar la operación.' },
  });
  expect(checkHealth).toHaveBeenCalledTimes(1);
});

it('DIP-CP04 usa la identidad verificada y solicita comprobar revocación', async () => {
  const verifyIdToken = vi.fn(async () => ({
    uid: 'dip-identity', email_verified: true, firebase: { sign_in_provider: 'password' },
  }));
  const request = await mount(dependencies({ tokenVerifier: { verifyIdToken } }));
  const response = await request('/api/auth/me', { headers: session('fixture-owner') });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    data: { uid: 'dip-identity', email: null, name: null, emailVerified: true, provider: 'password', role: 'USER' },
  });
  expect(verifyIdToken).toHaveBeenCalledExactlyOnceWith('fixture-owner', true);
});

it('DIP-CP05 rechaza el acceso privado sin una credencial válida', async () => {
  const request = await mount(dependencies());
  for (const headers of [undefined, session('fixture-invalid')]) {
    const response = await request('/api/tasks', { headers });
    expect(response.status).toBe(401);
    expect(response.headers.get('WWW-Authenticate')).toBe('Bearer');
    expect(await response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
  }
});

it('DIP-CP06 rechaza a USER y a una identidad ADMIN cuyo permiso ya no está vigente', async () => {
  const getUser = vi.fn(async () => ({ disabled: false }));
  const request = await mount(dependencies({ adminAccounts: { getUser } }));
  for (const credential of ['fixture-owner', 'fixture-admin']) {
    const response = await request('/api/admin/stats', { headers: session(credential) });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });
  }
  expect(getUser).toHaveBeenCalledExactlyOnceWith('fixture-admin');
});

it('DIP-CP07 conserva el CRUD personal con el repositorio en memoria', async () => {
  const request = await mount(dependencies());
  const credential = 'fixture-owner';
  const created = await request('/api/tasks', taskWrite('POST', credential, { title: 'Revisar DIP', priority: 'high' }));
  const path = createdTaskPath(created);
  const headers = session(credential);
  const listed = await request('/api/tasks', { headers });
  expect(listed.status).toBe(200);
  expect(await listed.json()).toMatchObject({ data: [{ title: 'Revisar DIP' }] });
  const updated = await request(path, taskWrite('PATCH', credential, { status: 'completed', version: 1 }));
  expect(updated.status).toBe(200);
  expect((await request(path, { headers })).status).toBe(200);
  expect(await updated.json()).toMatchObject({
    data: { title: 'Revisar DIP', ownerUid: credential, status: 'completed', priority: 'high' },
  });
  expect((await request(path, { headers, method: 'DELETE' })).status).toBe(204);
  expect((await request(path, { headers })).status).toBe(404);
});

it('DIP-CP08 oculta tareas ajenas y protege sus datos frente a edición y borrado', async () => {
  const request = await mount(dependencies());
  const created = await request('/api/tasks', taskWrite('POST', 'fixture-owner', { title: 'Tarea privada' }));
  const path = createdTaskPath(created);
  const headers = session('fixture-other');
  expect((await request(path, { headers })).status).toBe(404);
  expect((await request(path, taskWrite('PATCH', 'fixture-other', { title: 'Otro título', version: 1 }))).status).toBe(404);
  expect((await request(path, { headers, method: 'DELETE' })).status).toBe(404);
  const owned = await request(path, { headers: session('fixture-owner') });
  expect(await owned.json()).toMatchObject({ data: { title: 'Tarea privada' } });
});

it('DIP-CP09 conecta las consultas ADMIN con capacidades de listado y recuento separadas', async () => {
  const listSystem = vi.fn(async () => ({ items: [], hasNext: false, total: 0 }));
  const countByStatus = vi.fn(async () => taskCounts);
  const listUsers = vi.fn(async () => ({ users: [] }));
  const request = await mount(dependencies({
    adminTasks: { listSystem }, taskStatus: { countByStatus }, userLister: { listUsers },
  }));
  const headers = session('fixture-admin');
  const tasks = await request('/api/admin/tasks?page=2&status=pending&priority=high', { headers });
  const users = await request('/api/admin/users?cursor=fixture-page', { headers });
  const stats = await request('/api/admin/stats', { headers });
  expect([tasks.status, users.status, stats.status]).toEqual([200, 200, 200]);
  expect(await tasks.json()).toEqual({ data: { items: [], hasNext: false, total: 0 } });
  expect(await users.json()).toEqual({ data: { items: [], nextCursor: null } });
  expect(await stats.json()).toEqual({ data: { users: 0, tasks: taskCounts } });
  expect(listSystem).toHaveBeenCalledExactlyOnceWith(2, 25, { status: 'pending', priority: 'high' });
  expect(listUsers).toHaveBeenNthCalledWith(1, 25, 'fixture-page');
  expect(listUsers).toHaveBeenNthCalledWith(2, 1000, undefined);
  expect(countByStatus).toHaveBeenCalledTimes(1);
});

it('rechaza un origen no permitido', async () => {
  const request = await mount(dependencies());
  const response = await request('/api/tasks', { headers: { Origin: 'https://example.test' } });
  expect(response.status).toBe(403);
  expect(response.headers.has('Access-Control-Allow-Origin')).toBe(false);
  expect(await response.json()).toMatchObject({ error: { code: 'ORIGIN_FORBIDDEN' } });
});
