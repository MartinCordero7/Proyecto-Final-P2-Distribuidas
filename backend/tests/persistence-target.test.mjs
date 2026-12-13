import { describe, expect, it, vi } from 'vitest';
import { inspectLab, labProject, parseLabArguments } from '../../scripts/test-target.mjs';

const definitions = ['frontend', 'backend', 'postgres', 'firebase'];

function lab() {
  const containers = Object.fromEntries(definitions.map((name, index) => [name, {
    Id: String(index + 1).repeat(64),
    Config: {
      Labels: { 'com.docker.compose.project': labProject, 'com.docker.compose.service': name },
      Env: [],
    },
    State: { Running: true },
    Mounts: [],
    NetworkSettings: { Ports: {} },
  }]));
  containers.frontend.NetworkSettings.Ports['8080/tcp'] = [{ HostIp: '127.0.0.1', HostPort: '18085' }];
  containers.firebase.NetworkSettings.Ports['9299/tcp'] = [{ HostIp: '127.0.0.1', HostPort: '9299' }];
  containers.postgres.Mounts.push({
    Type: 'volume', Destination: '/var/lib/postgresql/data', Name: labProject + '_pg_demo_data',
  });
  containers.firebase.Mounts.push({
    Type: 'volume', Destination: '/emulator-data', Name: labProject + '_firebase_demo_data',
  });
  containers.backend.Config.Env.push('AUTH_MODE=emulator', 'FIREBASE_PROJECT_ID=demo-securetask',
    'FIREBASE_AUTH_EMULATOR_HOST=firebase:9299', 'APP_ORIGIN=http://localhost:18085',
    'PGHOST=postgres', 'PGDATABASE=securetask_lsp_test', 'PGUSER=securetask_app');

  const run = vi.fn(args => {
    if (args[0] === 'ps') return containers[args.at(-1).split('=').at(-1)].Id;
    if (args[0] === 'inspect') return JSON.stringify(Object.values(containers).find(info => info.Id === args.at(-1)));
    throw new Error('La verificación sólo puede leer Docker.');
  });
  return { containers, run };
}

describe('TEST-002 · CP15 selecciona un laboratorio', () => {
  it('exige proyecto explícito y acepta únicamente el de laboratorio', () => {
    for (const args of [[], ['--project', 'securetask-p2-emulator'], ['--project', 'securetask-demo'],
      ['--project', 'securetask-p2-real'], ['--project', labProject, '--project', labProject],
      ['--external-restart'], ['--project', labProject, '--env-file', '.env']]) {
      expect(() => parseLabArguments(args)).toThrow();
    }
    expect(parseLabArguments(['--project', labProject]).project).toBe(labProject);
  });

  it('bloquea el proyecto habitual sin invocar Docker', () => {
    const { run } = lab();
    expect(() => inspectLab('securetask-p2-emulator', run)).toThrow();
    expect(run).not.toHaveBeenCalled();
  });

  it('identifica PostgreSQL y Auth únicamente dentro del laboratorio', () => {
    const { containers, run } = lab();
    expect(inspectLab(labProject, run)).toEqual(containers);
    expect(run).toHaveBeenCalledTimes(8);
  });

  it.each([
    ['etiqueta ajena', c => { c.postgres.Config.Labels['com.docker.compose.project'] = 'securetask-demo'; }],
    ['volumen habitual', c => { c.postgres.Mounts[0].Name = 'securetask-p2-emulator_pg_demo_data'; }],
    ['volumen Firebase ajeno', c => { c.firebase.Mounts[0].Name = 'securetask-demo_firebase_demo_data'; }],
    ['puerto habitual', c => { c.frontend.NetworkSettings.Ports['8080/tcp'][0].HostPort = '18084'; }],
    ['enlace no local', c => { c.firebase.NetworkSettings.Ports['9299/tcp'][0].HostIp = '0.0.0.0'; }],
    ['modo real', c => { c.backend.Config.Env[0] = 'AUTH_MODE=real'; }],
  ])('rechaza %s antes de un reinicio', (_label, manipulate) => {
    const { containers, run } = lab();
    manipulate(containers);
    expect(() => inspectLab(labProject, run)).toThrow();
    expect(run.mock.calls.every(([args]) => ['ps', 'inspect'].includes(args[0]))).toBe(true);
  });
});
