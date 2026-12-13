import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { inspectLab } from './test-target.mjs';

const project = 'securetask-p2-acid-validation';
const localEnv = '.local/acid/stack.env';
const flags = ['compose', '--env-file', localEnv, '-p', project, '-f', 'compose.yaml',
  '-f', 'compose.emulator.yaml', '-f', '.local/acid/stack.yaml',
  '-f', 'compose.observability.yaml', '--profile', 'observability'];
const origin = 'http://localhost:18085';
const grafana = 'http://127.0.0.1:13001';
const marker = 'OBS_PRIVATE_' + randomBytes(8).toString('hex');

function docker(args, input) {
  return execFileSync('docker', args, { encoding: 'utf8', timeout: 90_000, input,
    stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}

function compose(...args) {
  return docker([...flags, ...args]);
}

function inspect(service, volume) {
  const id = compose('ps', '-q', service);
  assert.match(id, /^[0-9a-f]{12,64}$/);
  const state = JSON.parse(docker(['inspect', '--format', '{{json .}}', id]));
  assert.equal(state.Config.Labels['com.docker.compose.project'], project);
  assert.equal(state.Config.Labels['com.docker.compose.service'], service);
  if (volume) assert(state.Mounts.some(m => m.Type === 'volume' && m.Name === project + '_' + volume));
  return state;
}

function sql(command, taskId) {
  const user = envValue(credentials, 'POSTGRES_MIGRATION_PASSWORD') ? 'securetask_migrator' : 'securetask_demo';
  return docker([...flags, 'exec', '-T', 'postgres', 'psql', '-XAt', '-U', user,
    '-d', 'securetask_lsp_test', '-v', 'ON_ERROR_STOP=1', '-v', 'task_id=' + taskId], command);
}

const endpoints = {
  collector: 'http://collector:13133',
  loki: 'http://loki:3100',
  prometheus: 'http://prometheus:9090',
  tempo: 'http://tempo:3200',
};

function readInternal(service, path) {
  const program = 'const r=await fetch(process.argv[1],{signal:AbortSignal.timeout(4000)});' +
    'if(!r.ok)process.exit(1);process.stdout.write(await r.text());';
  return compose('exec', '-T', 'backend', 'node', '--input-type=module', '-e', program, endpoints[service] + path);
}

async function eventually(name, run, timeout = 65_000) {
  const deadline = Date.now() + timeout;
  let lastError;
  do {
    try {
      return await run();
    } catch (error) {
      lastError = error;
    }
    await delay(950);
  } while (Date.now() < deadline);
  throw new Error('No se verificó ' + name, { cause: lastError });
}

const traceId = () => randomBytes(16).toString('hex');
const parentId = () => randomBytes(8).toString('hex');
async function api(path, { token, method = 'GET', data, id = traceId(), parent = parentId(), status = 200 } = {}) {
  const response = await fetch(origin + path, {
    method, signal: AbortSignal.timeout(12_000),
    headers: {
      traceparent: '00-' + id + '-' + parent + '-01',
      'X-Request-ID': marker,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(data ? { 'Content-Type': 'application/json' } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  assert.equal(response.status, status, method + ' debe devolver HTTP ' + status);
  const requestId = response.headers.get('x-request-id');
  assert.match(requestId ?? '', /^[a-f0-9-]{36}$/);
  const payload = response.status === 204 ? undefined : await response.json();
  return { payload, requestId, id, parent };
}

function prometheus(expression) {
  const result = JSON.parse(readInternal('prometheus', '/api/v1/query?query=' + encodeURIComponent(expression)));
  assert.equal(result.status, 'success');
  return result.data.result;
}

function value(expression) {
  return Number(prometheus('sum(' + expression + ') or vector(0)')[0].value[1]);
}

function logs(filter = '') {
  const query = '{service_name="securetask-api"} | json' + filter;
  const result = JSON.parse(readInternal('loki', '/loki/api/v1/query_range?limit=400&query=' + encodeURIComponent(query)));
  assert.equal(result.status, 'success');
  const events = result.data.result.flatMap(stream => stream.values.map(([, line]) => JSON.parse(line)));
  assert(!JSON.stringify(result).includes(marker));
  return events;
}

function trace(id) {
  const document = JSON.parse(readInternal('tempo', '/api/traces/' + id));
  assert(!JSON.stringify(document).includes(marker));
  const groups = document.batches ?? document.resourceSpans ?? document.trace?.resourceSpans;
  assert(Array.isArray(groups));
  return groups.flatMap(group => group.scopeSpans.flatMap(scope => scope.spans));
}

const prometheusExpressions = {
  http400: 'securetask_http_requests_total{status="400",route="/api/tasks/:id"}',
  http409: 'securetask_http_requests_total{status="409",route="/api/tasks/:id"}',
  durations: 'securetask_http_request_duration_seconds_count{route="/api/tasks/:id",method="PATCH"}',
  commits: 'securetask_transactions_total{result="committed"}',
  rollbacks: 'securetask_transactions_total{result="rolled_back"}',
  conflicts: 'securetask_version_conflicts_total',
  dependency: 'securetask_dependency_failures_total{dependency="postgresql",reason="unavailable"}',
  stateChanges: 'securetask_task_operations_total{operation="change_state"}',
};

const envValue = (environment, key) => environment.find(line => line.startsWith(key + '='))?.slice(key.length + 1);
const credentials = readFileSync(localEnv, 'utf8').split(/\r?\n/);
const adminPassword = envValue(credentials, 'GRAFANA_ADMIN_PASSWORD');
assert(adminPassword);
const authorization = 'Basic ' + Buffer.from((envValue(credentials, 'GRAFANA_ADMIN_USER') ?? 'admin') + ':' + adminPassword).toString('base64');
async function grafanaApi(path) {
  const response = await fetch(grafana + path, {
    headers: { Authorization: authorization }, signal: AbortSignal.timeout(6000),
  });
  assert.equal(response.status, 200, 'Grafana ' + path);
  return response.json();
}

async function verifyGrafana() {
  await eventually('aprovisionamiento Grafana', async () => {
    const status = await grafanaApi('/api/health');
    assert.equal(status.database, 'ok');
    for (const name of ['prometheus', 'loki', 'tempo']) {
      const source = await grafanaApi('/api/datasources/uid/securetask-' + name + '/health');
      assert.equal(source.status, 'OK');
    }
    const loki = await grafanaApi('/api/datasources/uid/securetask-loki');
    assert.equal(loki.jsonData.derivedFields[0].datasourceUid, 'securetask-tempo');
    assert.equal(loki.jsonData.derivedFields[0].url, '$' + '{__value.raw}');
    const { dashboard } = await grafanaApi('/api/dashboards/uid/securetask-observabilidad');
    assert.equal(dashboard.title, 'SecureTask 2.0 — Observabilidad');
    assert(dashboard.panels.length >= 18);
    for (const panel of dashboard.panels) {
      if (panel.datasource?.uid !== 'securetask-prometheus') continue;
      for (const query of panel.targets) {
        prometheus(query.expr.replaceAll('$__range', '15m').replaceAll('$__rate_interval', '1m'));
      }
    }
  });
}

inspectLab(project);
inspect('postgres', 'pg_demo_data');
const backend = inspect('backend');
assert.equal(envValue(backend.Config.Env, 'OBSERVABILITY_ENABLED'), '1');
assert.equal(envValue(backend.Config.Env, 'AUTH_MODE'), 'emulator');
for (const [name, path] of [['collector', '/'], ['loki', '/ready'], ['prometheus', '/-/ready'], ['tempo', '/ready']]) {
  await eventually(name + ' operativo', () => readInternal(name, path));
}
await eventually('métricas antes del tráfico', () => {
  assert.equal(value('securetask_backend_available'), 1);
  const response = JSON.parse(readInternal('prometheus', '/api/v1/targets'));
  assert(response.data.activeTargets.some(target => target.health === 'up' && target.scrapeUrl.includes('collector:9464')));
});
const before = Object.fromEntries(Object.entries(prometheusExpressions).map(([key, expression]) => [key, value(expression)]));
await api('/api/health');
const signup = await fetch('http://127.0.0.1:9299/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-securetask-key', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000),
  body: JSON.stringify({ email: marker.toLowerCase() + '@example.invalid', password: marker + '-test', returnSecureToken: true }),
});
assert.equal(signup.status, 200);
const { idToken: token } = await signup.json();
await api('/api/auth/me', { token });
const first = (await api('/api/tasks', {
  method: 'POST', status: 201, token, data: { title: marker, description: 'Ejemplo sintético de observabilidad' },
})).payload.data;
const second = (await api('/api/tasks', { method: 'POST', status: 201, token, data: { title: 'Segunda tarea sintética' } })).payload.data;
const path = '/api/tasks/' + first.id;
const commit = await api(path + '?diagnostic=' + marker, {
  method: 'PATCH', token, data: { status: 'in_progress', version: first.version },
});
assert.equal(commit.payload.data.version, first.version + 1);
assert.equal(commit.payload.data.status, 'in_progress');
const conflict = await api(path, { method: 'PATCH', token, status: 409, data: { status: 'completed', version: first.version } });
assert.equal(conflict.payload.error.code, 'TASK_VERSION_CONFLICT');
const invalid = await api(path, { method: 'PATCH', token, status: 400, data: { status: marker, version: 2 } });
const missing = await api('/api/tasks', { status: 401 });
const history = (await api(path + '/history', { token })).payload.data;
assert.equal(history.length, 1);
await api('/api/tasks/' + second.id, { token });
await api(path, { token });

const constraint = 'obs_test_reject_' + randomBytes(5).toString('hex');
sql('ALTER TABLE task_history ADD CONSTRAINT ' + constraint + " CHECK(task_id <> :'task_id'::uuid) NOT VALID;", first.id);
let rollback;
try {
  rollback = await api(path, { method: 'PATCH', token, status: 500, data: { status: 'completed', version: first.version + 1 } });
  assert.equal(rollback.payload.error.code, 'INTERNAL_ERROR');
} finally {
  sql('ALTER TABLE task_history DROP CONSTRAINT ' + constraint + ';', first.id);
}
assert.deepEqual((await api(path, { token })).payload.data, commit.payload.data);
assert.deepEqual((await api(path + '/history', { token })).payload.data, history);

let outage;
if (process.argv.includes('--outages')) {
  compose('stop', 'postgres');
  try {
    outage = await api(path, { token, status: 503 });
    assert.equal(outage.payload.error.code, 'DEPENDENCY_UNAVAILABLE');
  } finally {
    compose('start', 'postgres');
  }
  await eventually('recuperación PostgreSQL', async () => {
    assert.deepEqual((await api(path, { token })).payload.data, commit.payload.data);
  });
}

const logChecks = [
  [commit, ['http.request', 'task.state_changed', 'transaction.finished']],
  [conflict, ['http.request', 'task.version_conflict']],
  [invalid, ['http.request', 'http.validation_failed']],
  [missing, ['http.request', 'auth.rejected']],
  [rollback, ['http.request', 'transaction.finished', 'dependency.failed']],
  ...(outage ? [[outage, ['http.request', 'dependency.failed']]] : []),
];
await eventually('LOG-CP01–08 Loki y correlación', () => {
  for (const [request, expected] of logChecks) {
    const entries = logs(' | request_id="' + request.requestId + '"');
    for (const event of expected) {
      assert(entries.some(entry => entry.event === event && entry.trace_id === request.id),
        event + ' en ' + request.requestId + '; eventos recibidos: ' + entries.map(entry => entry.event).join(', '));
    }
    if (request === commit || request === rollback) {
      const result = request === commit ? 'committed' : 'rolled_back';
      assert(entries.some(entry => entry.event === 'transaction.finished' && entry.result === result));
    }
  }
});
const stdout = compose('logs', '--no-color', '--no-log-prefix', '--tail', '1000', 'backend');
assert(!stdout.includes(marker));
assert(stdout.split('\n').some(line => {
  try {
    const event = JSON.parse(line);
    return event.request_id === commit.requestId && event.event === 'http.request' && event.http_status === 200;
  } catch {
    return false;
  }
}));
const indexLabels = JSON.parse(readInternal('loki', '/loki/api/v1/series?match%5B%5D=%7Bservice_name%3D%22securetask-api%22%7D')).data;
assert(indexLabels.length > 0);
for (const labels of indexLabels) {
  assert(Object.keys(labels).every(label => ['service_name', 'deployment_environment_name'].includes(label)), Object.keys(labels).join(','));
}
console.log('LOG-CP01–08 JSON, validación, conflicto, COMMIT, ROLLBACK, redacción stdout/OTLP y consulta Loki verificados.');
console.log(JSON.stringify(logs(' | request_id="' + rollback.requestId + '"').find(event => event.event === 'transaction.finished')));
console.log(JSON.stringify(logs(' | request_id="' + commit.requestId + '"').find(event => event.event === 'transaction.finished')));

const increments = await eventually('MET-CP01–09 contadores e histograma', () => {
  const delta = Object.fromEntries(Object.entries(prometheusExpressions).map(([key, expression]) => [key, value(expression) - before[key]]));
  for (const [key, minimum] of Object.entries({
    http400: 1, http409: 1, durations: 4, commits: 1, rollbacks: 1, conflicts: 1,
    stateChanges: 1, dependency: outage ? 1 : 0,
  })) assert(delta[key] >= minimum, key + ': ' + delta[key]);
  for (const { metric } of prometheus('securetask_http_requests_total{route="/api/tasks/:id",method="GET"}')) {
    assert.equal(metric.route, '/api/tasks/:id');
    const allowed = ['__name__', 'job', 'instance', 'exported_job', 'otel_scope_name', 'route', 'method', 'status'];
    assert(Object.keys(metric).every(key => allowed.includes(key)));
  }
  assert(prometheus('securetask_http_request_duration_seconds_bucket{route="/api/tasks/:id"}').length);
  return delta;
});
console.log('MET-CP01–09 incrementos observados ' + JSON.stringify(increments));

function verifyTrace(spans, request, status, expectedSql) {
  const http = spans.find(span => span.name === 'PATCH /api/tasks/:id' || span.name === 'GET /api/tasks/:id');
  assert(http);
  assert.equal(Buffer.from(http.traceId, 'base64').toString('hex'), request.id);
  assert.equal(Buffer.from(http.parentSpanId, 'base64').toString('hex'), request.parent);
  assert(http.attributes.some(attribute => attribute.key === 'http.response.status_code' && Number(attribute.value.intValue) === status));
  const operation = spans.find(span => span.name === 'task.update');
  if (expectedSql.length) {
    assert(operation);
    assert.equal(operation.parentSpanId, http.spanId);
    for (const name of expectedSql) assert(spans.some(span => span.name === 'postgresql.' + name && span.parentSpanId === operation.spanId));
  }
  return spans.map(span => span.name);
}

await eventually('TRA-CP01–09 Tempo, parentesco, transacciones y fallo', () => {
  const committedSpans = verifyTrace(trace(commit.id), commit, 200, ['BEGIN', 'SELECT', 'UPDATE', 'INSERT', 'COMMIT']);
  const revertedSpans = verifyTrace(trace(rollback.id), rollback, 500, ['BEGIN', 'SELECT', 'UPDATE', 'INSERT', 'ROLLBACK']);
  if (outage) verifyTrace(trace(outage.id), outage, 503, []);
  const result = JSON.parse(readInternal('tempo', '/api/search?q=' + encodeURIComponent('{ name = "task.update" }')));
  assert(Array.isArray(result.traces) && result.traces.length > 0);
  console.log('TRA-CP01–09 HTTP 200 ' + commit.id + ' ' + committedSpans.join(', '));
  console.log('TRA-CP01–09 HTTP 500 ' + rollback.id + ' ' + revertedSpans.join(', '));
});
await verifyGrafana();
console.log('Grafana: dashboard, PromQL, tres fuentes de datos y vínculo Loki → Tempo verificados.');

if (process.argv.includes('--outages')) {
  for (const [service, volume] of [['collector'], ['loki', 'loki_data'], ['prometheus', 'prometheus_data'],
    ['tempo', 'tempo_data'], ['grafana', 'grafana_data']]) {
    inspect(service, volume);
    compose('stop', service);
    try {
      await api('/api/tasks', { token, method: 'POST', status: 201, data: { title: 'Continuidad durante caída de ' + service } });
      console.log('Continuidad de negocio sin ' + service + ': HTTP 201');
    } finally {
      compose('start', service);
    }
  }
  const oldGrafana = inspect('grafana', 'grafana_data').Id;
  compose('up', '-d', '--no-deps', '--force-recreate', 'grafana');
  assert.notEqual(inspect('grafana', 'grafana_data').Id, oldGrafana);
  await verifyGrafana();
  await eventually('señales conservadas tras reinicios', () => {
    assert(logs(' | request_id="' + commit.requestId + '"').some(event => event.event === 'task.state_changed'));
    assert(trace(commit.id).length > 0);
    assert(prometheus('max_over_time(securetask_transactions_total{result="committed"}[15m])').length);
  });
  console.log('Fuentes y dashboard después de recrear Grafana. Señales consultables después de reiniciar almacenes.');
}
console.log('Evidencia de exploración: trace_id=' + commit.id + ' request_id=' + commit.requestId);
