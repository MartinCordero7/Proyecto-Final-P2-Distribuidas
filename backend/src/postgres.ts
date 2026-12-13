import { SpanKind } from '@opentelemetry/api';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { DependencyFailure, errorCause, errorCode, isTransientNetworkCode } from './dependency-failure.js';
import { observedOperation } from './telemetry/business.js';

// La API abre el puerto después de migrar. En ejecución, Docker puede retirar del DNS el servicio ya comprobado.
const unavailableCodes = new Set(['08000', '08001', '08003', '08006', '53300', '57P01', '57P02', '57P03', 'ENOTFOUND']);
const constraintCodes = new Set(['23502', '23503', '23505', '23514']);

// La fase distingue un fallo de conexión de una escritura cuyo resultado podría haberse confirmado.
export function classifyPostgresError(error: unknown, outcome: 'safe' | 'uncertain') {
  const code = errorCode(error);
  if (constraintCodes.has(code ?? '')) return new DependencyFailure('postgresql', 'constraint', error);
  if (code === '40001' || code === '40P01') return new DependencyFailure('postgresql', 'transaction-aborted', error);
  if (outcome === 'safe' && (unavailableCodes.has(code ?? '') || isTransientNetworkCode(code) ||
      isTransientNetworkCode(errorCode(errorCause(error))))) {
    return new DependencyFailure('postgresql', 'unavailable', error);
  }
  return error;
}

export async function readPostgres<Row extends QueryResultRow>(
  pool: Pick<Pool, 'query'>, statement: string, values?: unknown[],
) {
  try {
    return await queryPostgres<Row>(pool, statement, values);
  } catch (error) {
    throw classifyPostgresError(error, 'safe');
  }
}

export async function connectPostgres(pool: Pick<Pool, 'connect'>) {
  try {
    return await observedOperation('postgresql.connect', SpanKind.CLIENT, () => pool.connect());
  } catch (error) {
    throw classifyPostgresError(error, 'safe');
  }
}

export async function writePostgres<Row extends QueryResultRow>(
  pool: Pick<Pool, 'connect'>, statement: string, values: unknown[],
) {
  const client = await connectPostgres(pool);
  let discard = false;
  try {
    return await queryPostgres<Row>(client, statement, values);
  } catch (error) {
    discard = true;
    throw classifyPostgresError(error, 'uncertain');
  } finally {
    client.release(discard);
  }
}

export function queryPostgres<Row extends QueryResultRow>(
  connection: Pick<Pool | PoolClient, 'query'>, statement: string, values?: unknown[],
) {
  const verb = /^(SELECT|WITH|INSERT|UPDATE|DELETE|BEGIN|COMMIT|ROLLBACK)\b/i.exec(statement.trimStart())?.[1].toUpperCase();
  const operation = verb === 'WITH' ? 'SELECT' : verb ?? 'QUERY';
  return observedOperation('postgresql.' + operation, SpanKind.CLIENT, () => connection.query<Row>(statement, values));
}
