import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { once } from 'node:events';

if (existsSync('.env')) loadEnvFile();
const origin = process.env.APP_ORIGIN ?? 'http://localhost:18084';
const emulator = process.env.SECURETASK_TEST_AUTH_URL ?? `http://localhost:${process.env.FIREBASE_AUTH_PORT ?? '9199'}`;
const email = `persistencia-${randomBytes(5).toString('hex')}@example.test`;
const password = randomBytes(24).toString('base64url') + 'aA0!';
const flags = ['compose', '-p', 'securetask-p2-emulator', '-f', 'compose.yaml', '-f', 'compose.emulator.yaml'];

function compose(...args) {
  execFileSync('docker', [...flags, ...args], { stdio: 'inherit' });
}

async function authenticate(action) {
  const response = await fetch(`${emulator}/identitytoolkit.googleapis.com/v1/accounts:${action}?key=demo-securetask-key`, {
    method: 'POST',
    // Una conexión abierta antes del reinicio puede quedar obsoleta en el anfitrión.
    headers: { 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(response.status, 200, 'Firebase Emulator debe responder correctamente');
  return await response.json();
}

async function task(path, token, method = 'GET', body) {
  return fetch(`${origin}/api/tasks${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Connection: 'close' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const initial = await authenticate('signUp');
const created = await task('', initial.idToken, 'POST', { title: 'Comprobar persistencia' });
assert.equal(created.status, 201);
const { data: original } = await created.json();
if (process.argv.includes('--external-restart')) {
  console.log('Tarea guardada. Detén y levanta la pila emulada con Docker Compose y luego presiona Entrar.');
  process.stdin.resume();
  await once(process.stdin, 'data');
  process.stdin.pause();
} else {
  compose('stop');
  compose('up', '-d', '--wait', '--wait-timeout', '120');
}
const after = await authenticate('signInWithPassword');
assert.equal(after.localId, initial.localId, 'La cuenta emulada debe conservar su UID');
const fetched = await task(`/${original.id}`, after.idToken);
assert.equal(fetched.status, 200, 'PostgreSQL debe conservar la tarea');
assert.deepEqual((await fetched.json()).data, original);
assert.equal((await task(`/${original.id}`, after.idToken, 'DELETE')).status, 204);
console.log('CP15 aprobado: la identidad y la tarea se conservaron después de reiniciar los servicios.');
