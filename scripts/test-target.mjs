import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

export const labProject = 'securetask-p2-acid-validation';
export const labOrigin = 'http://localhost:18085';
export const labAuth = 'http://localhost:9299';

export function parseLabArguments(args, extraOptions = {}) {
  const { values, tokens } = parseArgs({
    args, tokens: true, options: { project: { type: 'string' }, ...extraOptions },
  });
  assert.equal(tokens.filter(token => token.kind === 'option' && token.name === 'project').length, 1,
    'Indica una sola vez --project ' + labProject + '.');
  assert.equal(values.project === labProject, true, 'Indica explícitamente --project ' + labProject + '.');
  return values;
}

export function docker(args) {
  return execFileSync('docker', args, { encoding: 'utf8', timeout: 120_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

export function inspectLab(project, run = docker) {
  assert.equal(project, labProject, 'Proyecto de laboratorio no autorizado.');
  const services = {};
  for (const service of ['frontend', 'backend', 'postgres', 'firebase']) {
    const id = run(['ps', '-q', '--no-trunc', '--filter', 'label=com.docker.compose.project=' + project,
      '--filter', 'label=com.docker.compose.service=' + service]);
    assert.match(id, /^[a-f0-9]{64}$/, 'Se requiere un único contenedor activo para ' + service + '.');
    const info = JSON.parse(run(['inspect', '--format', '{{json .}}', id]));
    assert.equal(info.Id, id);
    assert.equal(info.Config.Labels['com.docker.compose.project'], project, 'Etiqueta de proyecto inesperada.');
    assert.equal(info.Config.Labels['com.docker.compose.service'], service, 'Etiqueta de servicio inesperada.');
    assert.equal(info.State.Running, true, 'Servicio detenido: ' + service);
    services[service] = info;
  }

  function verifyBinding(service, target, published) {
    const bindings = services[service].NetworkSettings.Ports[target] ?? [];
    assert(bindings.length === 1 && bindings[0].HostIp === '127.0.0.1' &&
      bindings[0].HostPort === published, 'Enlace de loopback incorrecto para ' + service + '.');
  }
  function verifyVolume(service, destination, suffix) {
    assert(services[service].Mounts.some(mount => mount.Type === 'volume' &&
      mount.Destination === destination && mount.Name === project + '_' + suffix),
    'Volumen independiente ausente para ' + service + '.');
  }

  verifyBinding('frontend', '8080/tcp', '18085');
  verifyBinding('firebase', '9299/tcp', '9299');
  verifyVolume('postgres', '/var/lib/postgresql/data', 'pg_demo_data');
  verifyVolume('firebase', '/emulator-data', 'firebase_demo_data');
  for (const variable of ['AUTH_MODE=emulator', 'FIREBASE_PROJECT_ID=demo-securetask',
    'FIREBASE_AUTH_EMULATOR_HOST=firebase:9299', 'APP_ORIGIN=' + labOrigin, 'PGHOST=postgres',
    'PGDATABASE=securetask_lsp_test', 'PGUSER=securetask_app']) {
    assert(services.backend.Config.Env.includes(variable), 'Configuración de backend incompatible con el laboratorio.');
  }
  assert(!services.backend.Config.Env.some(line => line.startsWith('GOOGLE_APPLICATION_CREDENTIALS=')));
  return services;
}
