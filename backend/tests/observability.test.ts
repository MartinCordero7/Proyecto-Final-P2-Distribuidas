import { expect, it } from 'vitest';
import { classifyHttpRoute, normalizeMethod } from '../src/telemetry/http.js';
import { createEventLogger } from '../src/telemetry/logging.js';
import { transactionResult } from '../src/telemetry/business.js';

it('LOG-CP07 descarta campos y valores ajenos a la lista permitida antes de escribir JSON', () => {
  const lines: string[] = [];
  const log = createEventLogger({ write: value => lines.push(value) }, 'debug');
  const extra = {
    operation: 'update' as const, status: 503, body: { credentials: 'MARCADOR_OBS_INTERNO' },
    error: { stack: 'MARCADOR_OBS_INTERNO' }, authorization: 'MARCADOR_OBS_INTERNO',
  };
  log('warn', 'dependency.failed', extra);
  expect(lines).toHaveLength(1);
  expect(JSON.parse(lines[0])).toMatchObject({ event: 'dependency.failed', operation: 'update', http_status: 503, level: 'warn' });
  expect(lines[0]).not.toMatch(/MARCADOR_OBS_INTERNO|authorization|credentials|stack/);
});

it('MET-CP08 normaliza UUID, parámetros de consulta y métodos a un conjunto finito', () => {
  for (const id of ['b370f195-22a3-4623-a463-2546164da812', '674efec9-beb6-47ad-bbfc-093ab73d9520']) {
    expect(classifyHttpRoute('/api/tasks/' + id + '/history?ignored=private')).toBe('/api/tasks/:id/history');
  }
  expect(classifyHttpRoute('/api/admin/tasks?priority=high')).toBe('/api/admin/tasks');
  expect(classifyHttpRoute('/api/private/identifier')).toBe('unmatched');
  expect(normalizeMethod('MARCADOR_OBS_INTERNO')).toBe('OTHER');
});

it('LOG-CP05/MET-CP05 no presenta una confirmación incierta como rollback confirmado', () => {
  expect(transactionResult(true, false, true)).toBe('rolled_back');
  expect(transactionResult(true, true, true)).toBe('unknown');
  expect(transactionResult(true, false, false)).toBe('unknown');
  expect(transactionResult(false, false, true)).toBeUndefined();
});
