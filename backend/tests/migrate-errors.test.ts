import { expect, it, vi } from 'vitest';
import { migrate } from '../src/migrate.js';

it('EXC-CP13 conserva el fallo original de migración si también falla el rollback', async () => {
  const original = new Error('Fallo controlado al adquirir el bloqueo de migración');
  const query = vi.fn()
    .mockResolvedValueOnce({ rows: [] })
    .mockRejectedValueOnce(original)
    .mockRejectedValueOnce(new Error('Conexión perdida durante ROLLBACK'));
  const release = vi.fn();
  const connect = vi.fn(async () => ({ query, release }));

  await expect(migrate({ connect }, new URL('../migrations/', import.meta.url))).rejects.toBe(original);
  expect(connect).toHaveBeenCalledTimes(1);
  expect(query.mock.calls).toEqual([['BEGIN'], ['SELECT pg_advisory_xact_lock($1)', [371605]], ['ROLLBACK']]);
  expect(release).toHaveBeenCalledExactlyOnceWith(true);
});
