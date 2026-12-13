import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import { createApp, type AppDependencies } from '../src/app.js';
import { changeAdminRole } from '../src/admin-role.js';
import { firebaseAuthBoundary } from '../src/firebase.js';
import { classifyPostgresError } from '../src/postgres.js';
import * as logging from '../src/telemetry/logging.js';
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

it('AUTH-CP13 conserva el bloqueo ADMIN si quedó pendiente revocar sesiones', async () => {
  let claims: Record<string, unknown> = { admin: true, fixture: true };
  const account = () => ({ uid: 'fixture-admin', disabled: false, customClaims: claims });
  const revokeRefreshTokens = vi.fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error('Interrupción de prueba'))
    .mockResolvedValueOnce(undefined);
  const admin = {
    getUser: async () => account(),
    getUserByEmail: async () => account(),
    async setCustomUserClaims(_uid: string, next: Record<string, unknown>) { claims = next; },
    revokeRefreshTokens,
  };
  const request = await mount(dependencies({ adminAccounts: admin }));
  const headers = session('fixture-admin');
  expect((await request('/api/admin/stats', { headers })).status).toBe(200);
  expect(await changeAdminRole(admin, 'revoke', 'uid:fixture-admin')).toBe('claim_removed_pending_revocation');
  expect(claims).toEqual({ fixture: true });
  expect((await request('/api/admin/stats', { headers })).status).toBe(403);
  expect((await request('/api/tasks', { headers })).status).toBe(200);
  expect(await changeAdminRole(admin, 'revoke', 'uid:fixture-admin')).toBe('revoked');
  expect(revokeRefreshTokens).toHaveBeenCalledTimes(2);
});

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

async function expectPublicError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const error: unknown = await response.json();
  expect(error).toEqual({ error: { code, message: expect.any(String) } });
  console.info(`HTTP ${status} ${JSON.stringify(error)}`);
  return error;
}

it('EXC-CP01 valida campos, versión, UUID, estados, prioridades y filtros ADMIN', async () => {
  const request = await mount(dependencies());
  const original = await request('/api/tasks', taskWrite('POST', 'fixture-owner', { title: 'Tarea de validación' }));
  const path = createdTaskPath(original);
  for (const response of [
    await request('/api/tasks', taskWrite('POST', 'fixture-owner', {})),
    await request('/api/tasks/id-inválido', { headers: session('fixture-owner') }),
    await request(path, taskWrite('PATCH', 'fixture-owner', { title: 'Sin versión' })),
    await request(path, taskWrite('PATCH', 'fixture-owner', { version: 1 })),
    await request(path, taskWrite('PATCH', 'fixture-owner', { version: 0, status: 'pending' })),
    await request(path, taskWrite('PATCH', 'fixture-owner', { version: 1, status: 'archived' })),
    await request(path, taskWrite('PATCH', 'fixture-owner', { version: 1, priority: 'urgent' })),
    await request('/api/admin/tasks?page=0', { headers: session('fixture-admin') }),
    await request('/api/admin/tasks?status=archived', { headers: session('fixture-admin') }),
  ]) {
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: 'INVALID_INPUT', fields: expect.any(Array) } });
  }
  const response = await request(path, taskWrite('PATCH', 'fixture-owner', { version: 1, status: 'archived' }));
  console.info(`HTTP ${response.status} ${JSON.stringify(await response.json())}`);
});

it('EXC-CP02 rechaza JSON malformado, límite y codificación sin copiar el cuerpo', async () => {
  const request = await mount(dependencies());
  const headers = { ...session('fixture-owner'), 'Content-Type': 'application/json' };
  for (const response of [
    await request('/api/tasks', { method: 'POST', headers, body: '{"title":"MARCADOR-PRIVADO"' }),
    await request('/api/tasks', { method: 'POST', headers, body: JSON.stringify({ title: 'x'.repeat(17000) }) }),
    await request('/api/tasks', { method: 'POST', headers: { ...headers, 'Content-Encoding': 'fixture' }, body: '{}' }),
  ]) {
    await expectPublicError(response, 400, 'INVALID_BODY');
  }
});

it('EXC-CP03 rechaza credencial ausente o encabezado malformado antes de consultar Firebase', async () => {
  const verifyIdToken = vi.fn();
  const request = await mount(dependencies({ tokenVerifier: { verifyIdToken } }));
  for (const headers of [undefined, { Authorization: 'Basic fixture' }, { Authorization: 'Bearer a,b' }]) {
    const response = await request('/api/tasks', { headers });
    expect(response.headers.get('WWW-Authenticate')).toBe('Bearer');
    await expectPublicError(response, 401, 'UNAUTHENTICATED');
  }
  expect(verifyIdToken).not.toHaveBeenCalled();
});

it('EXC-CP04 separa token inválido, expirado, revocado y usuario deshabilitado', async () => {
  const verifyIdToken = vi.fn(async (code: string) => { throw { code, message: 'Detalle interno' }; });
  const request = await mount(dependencies({ tokenVerifier: { verifyIdToken } }));
  for (const code of ['auth/invalid-id-token', 'auth/id-token-expired', 'auth/id-token-revoked', 'auth/user-disabled']) {
    const response = await request('/api/tasks', { headers: session(code) });
    expect(response.headers.get('WWW-Authenticate')).toBe('Bearer');
    await expectPublicError(response, 401, 'UNAUTHENTICATED');
  }
  expect(verifyIdToken).toHaveBeenCalledTimes(4);
  expect(verifyIdToken).toHaveBeenNthCalledWith(1, 'auth/invalid-id-token', true);
});

it('EXC-CP05 conserva HTTP 403 para USER y rechaza una cuenta desaparecida al comprobar ADMIN', async () => {
  const getUser = vi.fn(async () => { throw { code: 'auth/user-not-found' }; });
  const request = await mount(dependencies({ adminAccounts: { getUser } }));
  await expectPublicError(await request('/api/admin/stats', { headers: session('fixture-owner') }), 403, 'FORBIDDEN');
  await expectPublicError(await request('/api/admin/stats', { headers: session('fixture-admin') }), 401, 'UNAUTHENTICATED');
  expect(getUser).toHaveBeenCalledTimes(1);
});

it('EXC-CP06/07 oculta por igual ausencia y propiedad ajena, incluso en el historial', async () => {
  const request = await mount(dependencies());
  const path = createdTaskPath(await request('/api/tasks', taskWrite('POST', 'fixture-owner', { title: 'Tarea privada' })));
  const missing = '/api/tasks/4b3bb52d-5e2c-42bf-89bb-a4b234432e32';
  const other = session('fixture-other');
  const results: unknown[] = [];
  for (const route of [missing, path]) {
    results.push(await expectPublicError(await request(route, { headers: other }), 404, 'NOT_FOUND'));
    results.push(await expectPublicError(await request(route + '/history', { headers: other }), 404, 'NOT_FOUND'));
    results.push(await expectPublicError(await request(route, taskWrite('PATCH', 'fixture-other', {
      title: 'Otro título', version: 500,
    })), 404, 'NOT_FOUND'));
  }
  expect(results.every(result => JSON.stringify(result) === JSON.stringify(results[0]))).toBe(true);
});

it('EXC-CP08 devuelve 409 únicamente a la versión obsoleta de una tarea propia', async () => {
  const request = await mount(dependencies());
  const owner = 'fixture-owner';
  const path = createdTaskPath(await request('/api/tasks', taskWrite('POST', owner, { title: 'Tarea original' })));
  expect((await request(path, taskWrite('PATCH', owner, { version: 1, status: 'completed' }))).status).toBe(200);
  const headers = session(owner);
  const before = await (await request(path + '/history', { headers })).json();
  await expectPublicError(await request(path, taskWrite('PATCH', owner, { version: 1, title: 'Obsoleto' })),
    409, 'TASK_VERSION_CONFLICT');
  expect(await (await request(path, { headers })).json()).toMatchObject({ data: { title: 'Tarea original', version: 2 } });
  expect(await (await request(path + '/history', { headers })).json()).toEqual(before);
});

it('EXC-CP09/15/16 protege detalles de excepciones y recoge rechazos asíncronos en HTTP', async () => {
  const marker = 'MARCADOR-PRIVADO-DE-PRUEBA';
  const tasks = new InMemoryTaskRepository();
  vi.spyOn(tasks, 'list').mockRejectedValue(new Error(marker));
  const diagnostics = vi.spyOn(logging, 'logEvent').mockImplementation(() => {});
  try {
    const request = await mount(dependencies({
      tasks, adminTasks: { listSystem: async () => { throw new TypeError(marker); } },
      userLister: { listUsers: async () => { throw { code: 'auth/internal-error', message: marker }; } },
    }));
    for (const path of ['/api/tasks', '/api/admin/tasks', '/api/admin/users']) {
      const result = await expectPublicError(await request(path, { headers: session('fixture-admin') }), 500, 'INTERNAL_ERROR');
      expect(JSON.stringify(result)).not.toContain(marker);
    }
    const unknown = await request('/api/tasks', taskWrite('POST', 'fixture-owner', { title: 'Tarea', [marker]: 'valor' }));
    expect(unknown.status).toBe(400);
    expect(await unknown.text()).not.toContain(marker);
    expect(diagnostics.mock.calls.filter(([, event]) => event === 'http.unexpected_error')).toHaveLength(3);
    expect(JSON.stringify(diagnostics.mock.calls)).not.toContain(marker);
  } finally {
    diagnostics.mockRestore();
  }
});

it('EXC-CP10 traduce conexión rechazada y mantiene HTTP 500 para configuración y COMMIT incierto', async () => {
  let failure: unknown;
  const request = await mount(dependencies({ checkHealth: async () => { throw failure; } }));
  const connectivity = Object.assign(new Error('Dirección privada'), { code: 'ECONNREFUSED' });
  for (const code of ['08006', '57P03', '53300', 'ENOTFOUND']) {
    failure = classifyPostgresError({ code, description: 'Dato privado' }, 'safe');
    await expectPublicError(await request('/api/health'), 503, 'DEPENDENCY_UNAVAILABLE');
  }
  failure = classifyPostgresError(connectivity, 'safe');
  expect(failure).toHaveProperty('cause', connectivity);
  await expectPublicError(await request('/api/health'), 503, 'DEPENDENCY_UNAVAILABLE');
  for (const [code, phase] of [
    ['28P01', 'safe'], ['08004', 'safe'], ['40001', 'safe'], ['40P01', 'safe'], ['08007', 'safe'], ['ECONNRESET', 'uncertain'],
  ] as const) {
    failure = classifyPostgresError({ code }, phase);
    await expectPublicError(await request('/api/health'), 500, 'INTERNAL_ERROR');
  }
});

it('EXC-CP11 separa transporte de Firebase de credenciales y configuración', async () => {
  let failure: unknown = { code: 'app/network-error', cause: { code: 'ECONNREFUSED' } };
  const getUser = vi.fn(async () => { throw failure; });
  const firebase = firebaseAuthBoundary({
    async verifyIdToken(token) {
      if (token === 'fixture-owner') throw failure;
      return { uid: 'fixture-admin', admin: true, firebase: { sign_in_provider: 'password' } };
    },
    getUser,
    async listUsers() { throw failure; },
  });
  const request = await mount(dependencies({ tokenVerifier: firebase, adminAccounts: firebase, userLister: firebase }));
  await expectPublicError(await request('/api/tasks', { headers: session('fixture-owner') }), 503, 'DEPENDENCY_UNAVAILABLE');
  await expectPublicError(await request('/api/admin/users', { headers: session('fixture-admin') }), 503, 'DEPENDENCY_UNAVAILABLE');
  failure = { code: 'app/network-timeout' };
  await expectPublicError(await request('/api/admin/stats', { headers: session('fixture-admin') }), 503, 'DEPENDENCY_UNAVAILABLE');
  for (const error of [{ code: 'auth/internal-error' }, { code: 'auth/invalid-credential' }, { code: 'app/network-error', cause: { code: 'ENOTFOUND' } }]) {
    failure = error;
    await expectPublicError(await request('/api/tasks', { headers: session('fixture-owner') }), 500, 'INTERNAL_ERROR');
  }
  await expect(firebaseAuthBoundary({
    ...firebase, getUser: async () => { throw failure; },
  }, 'firebase:9299').getUser('fixture-admin')).rejects.toMatchObject({
    dependency: 'firebase', reason: 'unavailable', cause: failure,
  });
});

it('EXC-CP01 conserva el cursor inválido como un error corregible del listado', async () => {
  const request = await mount(dependencies({
    userLister: { listUsers: async () => { throw { code: 'auth/invalid-page-token', message: 'Cursor rechazado' }; } },
  }));
  await expectPublicError(await request('/api/admin/users?cursor=fixture', { headers: session('fixture-admin') }), 400, 'INVALID_CURSOR');
});
