import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { inspectLab } from './test-target.mjs';

const project = 'securetask-p2-acid-validation';
const expectedVolume = project + '_pg_demo_data';
const origin = 'http://localhost:18085';
const auth = 'http://localhost:9299';
const flags = ['compose', '--env-file', '.local/acid/stack.env', '-p', project, '-f', 'compose.yaml',
  '-f', 'compose.emulator.yaml', '-f', '.local/acid/stack.yaml'];

function docker(args, input) {
  return execFileSync('docker', args, { encoding: 'utf8', input, timeout: 150_000 }).trim();
}

function compose(...args) {
  return docker([...flags, ...args]);
}

function postgres() {
  const id = compose('ps', '-aq', 'postgres');
  assert.match(id, /^[0-9a-f]{12,64}$/);
  const info = JSON.parse(docker(['inspect', '--format', '{{json .}}', id]));
  assert.equal(info.Config.Labels['com.docker.compose.project'], project);
  assert.equal(info.Config.Labels['com.docker.compose.service'], 'postgres');
  assert.equal(info.Mounts.find(mount => mount.Destination === '/var/lib/postgresql/data')?.Name, expectedVolume);
  return { id: info.Id, started: info.State.StartedAt };
}

function sql(statement, id) {
  const args = ['exec', '-T', 'postgres', 'psql', '-XAt', '-U', 'securetask_demo', '-d', 'securetask_lsp_test',
    '-v', 'ON_ERROR_STOP=1'];
  if (id) args.push('-v', 'task_id=' + id);
  return docker([...flags, ...args], statement);
}

async function waitForApi() {
  for (let i = 0; i < 60; i++) {
    const response = await fetch(origin + '/api/health', { signal: AbortSignal.timeout(2000) }).catch(() => null);
    if (response?.ok) return;
    await delay(500);
  }
  throw new Error('La API desechable no recuperó la salud.');
}

async function api(path, token, method = 'GET', body) {
  const response = await fetch(origin + '/api/tasks' + path, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(6000),
  });
  assert.equal(response.status, method === 'POST' ? 201 : method === 'DELETE' ? 204 : 200);
  if (method !== 'DELETE') return (await response.json()).data;
}

async function snapshot(id, token) {
  assert.match(id, /^[0-9a-f-]{36}$/);
  const stored = JSON.parse(sql(`
    SELECT jsonb_build_object(
      'task', jsonb_build_object('id', id, 'status', status, 'version', version, 'updatedAt', updated_at),
      'events', (SELECT jsonb_agg(jsonb_build_object(
        'id', h.id, 'previousStatus', h.previous_status, 'newStatus', h.new_status,
        'changedAt', h.changed_at, 'taskVersion', h.task_version) ORDER BY h.task_version DESC)
        FROM task_history h WHERE h.task_id = t.id)
    ) FROM tasks t WHERE t.id = :'task_id';`, id));
  const task = await api('/' + id, token);
  const events = await api('/' + id + '/history', token);
  assert.equal(task.id, stored.task.id);
  assert.equal(task.status, stored.task.status);
  assert.equal(task.version, stored.task.version);
  assert.equal(task.updatedAt, new Date(stored.task.updatedAt).toISOString());
  assert.deepEqual(events, stored.events.map(event => ({ ...event, changedAt: new Date(event.changedAt).toISOString() })));
  return {
    stored, task, events,
    hash: createHash('sha256').update(JSON.stringify({ stored, task, events })).digest('hex'),
  };
}

inspectLab(project);
const start = postgres();
const running = compose('ps', '--format', 'json', 'frontend', 'firebase')
  .split('\n').map(line => JSON.parse(line));
assert(running.some(service => service.Service === 'frontend' && service.Publishers.some(p => p.PublishedPort === 18085)));
assert(running.some(service => service.Service === 'firebase' && service.Publishers.some(p => p.PublishedPort === 9299)));
await waitForApi();
const settings = JSON.parse(sql(`
  SELECT jsonb_build_object('database', current_database(), 'data_directory', current_setting('data_directory'),
    'fsync', current_setting('fsync'), 'synchronous_commit', current_setting('synchronous_commit'),
    'full_page_writes', current_setting('full_page_writes'));`));
assert.deepEqual(settings, {
  database: 'securetask_lsp_test', data_directory: '/var/lib/postgresql/data',
  fsync: 'on', synchronous_commit: 'on', full_page_writes: 'on',
});
console.log('Configuración PostgreSQL: ' + JSON.stringify(settings));
console.log('Volumen verificado: ' + expectedVolume);

const signUp = await fetch(auth + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-securetask-key', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(6000),
  body: JSON.stringify({
    email: 'durabilidad-' + randomBytes(6).toString('hex') + '@example.test',
    password: randomBytes(22).toString('base64url') + 'a1!', returnSecureToken: true,
  }),
});
assert.equal(signUp.status, 200);
const { idToken } = await signUp.json();
const created = await api('', idToken, 'POST', { title: 'Verificar durabilidad ACID' });
const active = await api('/' + created.id, idToken, 'PATCH', { version: created.version, status: 'in_progress' });
await api('/' + created.id, idToken, 'PATCH', { version: active.version, status: 'completed' });
const baseline = await snapshot(created.id, idToken);
assert.equal(baseline.task.version, 3);
assert.equal(baseline.events.length, 2);
console.log('Antes del reinicio · SQL: ' + JSON.stringify(baseline.stored));
console.log('Huella SHA-256 inicial (SQL y API): ' + baseline.hash);

async function verify(label, previous, recreated) {
  compose('up', '-d', '--no-deps', '--wait', '--wait-timeout', '90', 'postgres');
  await waitForApi();
  const current = postgres();
  if (recreated) assert.notEqual(current.id, previous.id);
  else assert.equal(current.id, previous.id);
  assert.notEqual(current.started, previous.started);
  const recovered = await snapshot(created.id, idToken);
  assert.deepEqual(recovered, baseline);
  console.log(label + ' · contenedor ' + current.id.slice(0, 12) + ' · volumen idéntico · versión ' +
    recovered.task.version + ' · ' + recovered.events.length + ' eventos · SHA-256 ' + recovered.hash);
  return current;
}

try {
  compose('restart', 'postgres');
  const restarted = await verify('DUR-CP01/03/04 reinicio, SQL y API', start, false);
  compose('up', '-d', '--no-deps', '--force-recreate', '--wait', '--wait-timeout', '90', 'postgres');
  const replaced = await verify('DUR-CP02/03/04 recreación, SQL y API', restarted, true);
  if (process.argv.includes('--crash')) {
    docker(['kill', '--signal=SIGKILL', postgres().id]);
    await verify('DUR-CP05 SIGKILL y recuperación, SQL y API', replaced, false);
  }
} finally {
  await api('/' + created.id, idToken, 'DELETE');
}
