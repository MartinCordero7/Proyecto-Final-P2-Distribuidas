import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { inspectLab } from './test-target.mjs';

// Es el proyecto desechable documentado para las suites PostgreSQL de ACID y LSP.
const project = 'securetask-p2-acid-validation';
const flags = ['compose', '--env-file', '.local/acid/stack.env', '-p', project, '-f', 'compose.yaml',
  '-f', 'compose.emulator.yaml', '-f', '.local/acid/stack.yaml'];
const origin = 'http://localhost:18085';
const emulator = 'http://localhost:9299';
const unavailable = {
  error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'El servicio no está disponible temporalmente. Vuelve a intentarlo.' },
};

function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8', timeout: 120_000 }).trim();
}

const compose = (...args) => docker(...flags, ...args);

function inspect(service, volume) {
  const id = compose('ps', '-q', service);
  assert.match(id, /^[0-9a-f]{12,64}$/);
  const info = JSON.parse(docker('inspect', '--format', '{{json .}}', id));
  assert.equal(info.Config.Labels['com.docker.compose.project'], project);
  assert.equal(info.Config.Labels['com.docker.compose.service'], service);
  if (volume) assert(info.Mounts.some(mount => mount.Name === project + '_' + volume && mount.Type === 'volume'));
  return info;
}

async function api(path, { token, method = 'GET', data } = {}) {
  return fetch(origin + path, {
    method, signal: AbortSignal.timeout(12_000),
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(data ? { 'Content-Type': 'application/json' } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
}

async function dataFrom(response, status = 200) {
  assert.equal(response.status, status);
  return (await response.json()).data;
}

async function verifyUnavailable(path, token, marker) {
  const start = Date.now();
  const response = await api(path, { token });
  assert.equal(response.status, 503);
  const payload = await response.json();
  assert.deepEqual(payload, unavailable);
  console.log(`${marker} ${path.replace(/\/tasks\/[^/]+/, '/tasks/:id')} → HTTP 503 ${JSON.stringify(payload)} · ${Date.now() - start} ms`);
}

async function waitFor(path, token) {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const response = await api(path, { token }).catch(() => undefined);
    if (response?.status === 200) {
      await response.body?.cancel();
      return;
    }
    await response?.body?.cancel();
    await delay(400);
  }
  throw new Error('El servicio desechable no se recuperó dentro del plazo.');
}

inspectLab(project);
inspect('postgres', 'pg_demo_data');
const firebase = inspect('firebase', 'firebase_demo_data');
const frontend = inspect('frontend');
const backend = inspect('backend');
assert(firebase.NetworkSettings.Ports['9299/tcp'].some(({ HostIp, HostPort }) => HostIp === '127.0.0.1' && HostPort === '9299'));
assert(frontend.NetworkSettings.Ports['8080/tcp'].some(({ HostIp, HostPort }) => HostIp === '127.0.0.1' && HostPort === '18085'));
assert(backend.Config.Env.includes('PGDATABASE=securetask_lsp_test') && backend.Config.Env.includes('AUTH_MODE=emulator'));
await waitFor('/api/health');

const email = 'recuperacion-' + randomBytes(6).toString('hex') + '@example.test';
const password = randomBytes(22).toString('base64url') + 'a1!';
async function authenticate(action) {
  const response = await fetch(emulator + '/identitytoolkit.googleapis.com/v1/accounts:' + action + '?key=demo-securetask-key', {
    method: 'POST', signal: AbortSignal.timeout(6000),
    headers: { 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(response.status, 200);
  return response.json();
}

const initial = await authenticate('signUp');
let token = initial.idToken;
const task = await dataFrom(await api('/api/tasks', { token, method: 'POST', data: { title: 'Tarea sintética de recuperación' } }), 201);
const path = '/api/tasks/' + task.id;
const saved = await dataFrom(await api(path, {
  token, method: 'PATCH', data: { version: task.version, status: 'in_progress' },
}));
const history = await dataFrom(await api(path + '/history', { token }));
assert.equal(saved.version, 2);
assert.equal(history.length, 1);

async function verifyRecovered() {
  await waitFor('/api/health');
  await waitFor(path, token);
  assert.deepEqual(await dataFrom(await api(path, { token })), saved);
  assert.deepEqual(await dataFrom(await api(path + '/history', { token })), history);
  const current = inspect('backend');
  assert.equal(current.Id, backend.Id);
  assert.equal(current.State.StartedAt, backend.State.StartedAt);
}

try {
  console.log('Antes de la interrupción: HTTP 200, tarea sintética en versión 2 y un evento.');
  compose('stop', 'postgres');
  try {
    await verifyUnavailable('/api/health', undefined, 'EXC-CP10 PostgreSQL detenido');
    await verifyUnavailable(path + '/history', token, 'EXC-CP10 PostgreSQL detenido');
    const rejected = await api(path, { token, method: 'PATCH', data: { version: 2, status: 'completed' } });
    assert.equal(rejected.status, 503);
    assert.deepEqual(await rejected.json(), unavailable);
    console.log('EXC-CP10 PostgreSQL detenido · PATCH no adquirió conexión → HTTP 503.');
  } finally {
    compose('up', '-d', '--no-deps', '--wait', '--wait-timeout', '90', 'postgres');
  }
  await verifyRecovered();
  console.log('EXC-CP14 PostgreSQL recuperado → salud, tarea e historial HTTP 200. Misma versión y evento. API sin reinicio.');

  if (process.argv.includes('--firebase')) {
    compose('stop', 'firebase');
    try {
      await verifyUnavailable(path, token, 'EXC-CP11 Auth Emulator detenido');
      assert.equal((await api('/api/health')).status, 200);
      assert.equal((await api(path)).status, 401);
      console.log('Auth Emulator detenido · salud SQL HTTP 200 · solicitud sin token HTTP 401.');
    } finally {
      compose('up', '-d', '--no-deps', '--wait', '--wait-timeout', '90', 'firebase');
    }
    // CP15 comprueba la persistencia de la cuenta, no la reutilización del token previo al reinicio.
    const recovered = await authenticate('signInWithPassword');
    assert.equal(recovered.localId, initial.localId);
    token = recovered.idToken;
    await verifyRecovered();
    console.log('EXC-CP11 Auth Emulator recuperado → nuevo inicio de sesión del mismo UID, acceso HTTP 200 y datos intactos.');
  }
} finally {
  const response = await api(path, { token, method: 'DELETE' }).catch(() => undefined);
  if (response?.status !== 204) console.error('La tarea sintética se retirará con la pila desechable.');
}
