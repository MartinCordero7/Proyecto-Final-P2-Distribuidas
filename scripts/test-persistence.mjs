import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { docker, inspectLab, labAuth, labOrigin, parseLabArguments } from './test-target.mjs';

const { project, 'validate-only': validateOnly } = parseLabArguments(process.argv.slice(2), {
  'validate-only': { type: 'boolean' },
});
const before = inspectLab(project);
console.log('CP15: destino comprobado, ' + project + ', puertos y volúmenes locales.');
if (validateOnly) process.exit(0);

const email = 'persistencia-' + randomBytes(5).toString('hex') + '@example.test';
const password = randomBytes(24).toString('base64url') + 'aA0!';

async function authenticate(action) {
  const response = await fetch(labAuth + '/identitytoolkit.googleapis.com/v1/accounts:' + action + '?key=demo-securetask-key', {
    method: 'POST', signal: AbortSignal.timeout(5000),
    headers: { 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(response.status, 200, 'Firebase Emulator debe responder correctamente.');
  return response.json();
}

async function task(path, token, method = 'GET', body) {
  return fetch(labOrigin + '/api/tasks' + path, {
    method, signal: AbortSignal.timeout(6000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Connection: 'close' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function recoveredSession() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const health = await fetch(labOrigin + '/api/health', { signal: AbortSignal.timeout(3000) });
      if (health.ok) return await authenticate('signInWithPassword');
    } catch {
      // El emulador y la conexión SQL pueden tardar varios segundos al reiniciar.
    }
    await delay(500);
  }
  throw new Error('El laboratorio no recuperó sus dependencias dentro del plazo.');
}

const initial = await authenticate('signUp');
const created = await task('', initial.idToken, 'POST', { title: 'Comprobar persistencia' });
assert.equal(created.status, 201);
const { data: original } = await created.json();
const current = inspectLab(project);
const restart = ['postgres', 'firebase'];
for (const service of restart) assert.equal(current[service].Id, before[service].Id);
docker(['restart', ...restart.map(service => current[service].Id)]);

const after = await recoveredSession();
const recovered = inspectLab(project);
for (const service of restart) {
  assert.equal(recovered[service].Id, before[service].Id);
  assert.notEqual(recovered[service].State.StartedAt, before[service].State.StartedAt);
}
for (const service of ['backend', 'frontend']) {
  assert.equal(recovered[service].Id, before[service].Id);
  assert.equal(recovered[service].State.StartedAt, before[service].State.StartedAt);
}
assert.equal(after.localId, initial.localId, 'Firebase Emulator debe conservar el UID.');
const fetched = await task('/' + original.id, after.idToken);
assert.equal(fetched.status, 200);
assert.deepEqual((await fetched.json()).data, original);
assert.equal((await task('/' + original.id, after.idToken, 'DELETE')).status, 204);
console.log('CP15 aprobado: sólo reiniciaron PostgreSQL y Auth Emulator del laboratorio. Mismo UID y misma tarea.');
