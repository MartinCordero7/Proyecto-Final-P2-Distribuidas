import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { docker, inspectLab, labAuth, labOrigin, parseLabArguments } from './test-target.mjs';

const { project } = parseLabArguments(process.argv.slice(2));
const { backend } = inspectLab(project);
const file = '.local/defensa/accesos.json';
assert(!existsSync(file), 'Ya existe un archivo de accesos. Utiliza el escenario previamente preparado.');
const suffix = randomBytes(5).toString('hex');

async function signUp(label) {
  const email = 'defensa-' + label + '-' + suffix + '@example.test';
  const password = randomBytes(20).toString('base64url') + 'aA0!';
  const response = await fetch(labAuth + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-securetask-key', {
    method: 'POST', signal: AbortSignal.timeout(5000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(response.status, 200, 'No se pudo registrar la cuenta sintética.');
  const { localId, idToken } = await response.json();
  return { email, password, localId, idToken };
}

async function writeTask(token, method, path, data, expected) {
  const send = () => fetch(labOrigin + '/api/tasks' + path, {
    method, signal: AbortSignal.timeout(6000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  let response = await send();
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('retry-after'));
    assert(retryAfter > 0 && retryAfter <= 60, 'Espera a que termine el límite HTTP del laboratorio.');
    await response.body?.cancel();
    await delay((retryAfter + 1) * 1000);
    response = await send();
  }
  assert.equal(response.status, expected, 'Resultado HTTP inesperado al preparar el escenario.');
  return { body: await response.json(), requestId: response.headers.get('x-request-id') };
}

const user = await signUp('user');
const admin = await signUp('admin');
assert.match(admin.localId, /^[A-Za-z0-9_-]{1,128}$/);
docker(['exec', backend.Id, 'node', 'backend/dist/scripts/admin-role.js', 'grant', 'uid:' + admin.localId]);

const pending = await writeTask(user.idToken, 'POST', '', { title: 'Preparar revisión', priority: 'low' }, 201);
const active = await writeTask(user.idToken, 'POST', '', { title: 'Verificar telemetría', priority: 'high' }, 201);
const done = await writeTask(user.idToken, 'POST', '', { title: 'Validar criterios', priority: 'medium' }, 201);
const updated = await writeTask(user.idToken, 'PATCH', '/' + active.body.data.id,
  { version: active.body.data.version, status: 'in_progress' }, 200);
await writeTask(user.idToken, 'PATCH', '/' + done.body.data.id,
  { version: done.body.data.version, status: 'completed' }, 200);
const conflict = await writeTask(user.idToken, 'PATCH', '/' + active.body.data.id,
  { version: active.body.data.version, status: 'completed' }, 409);
assert.equal(conflict.body.error.code, 'TASK_VERSION_CONFLICT');

mkdirSync('.local/defensa', { recursive: true });
writeFileSync(file, JSON.stringify({
  origen: labOrigin,
  user: { correo: user.email, contrasena: user.password },
  admin: { correo: admin.email, contrasena: admin.password },
  tareas: [pending.body.data.id, active.body.data.id, done.body.data.id],
  solicitudConfirmada: updated.requestId,
  solicitudConflicto: conflict.requestId,
}, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
console.log('Escenario preparado: dos cuentas del emulador, tres tareas, dos transiciones y un conflicto HTTP 409.');
console.log('Accesos sintéticos y referencias de solicitud guardados en ' + file + '.');
