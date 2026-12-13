type Dependency = 'postgresql' | 'firebase';
type FailureReason = 'unavailable' | 'constraint' | 'transaction-aborted';

export class DependencyFailure extends Error {
  constructor(readonly dependency: Dependency, readonly reason: FailureReason, cause: unknown) {
    super('Falló una dependencia de la aplicación.', { cause });
  }
}

export function errorCode(error: unknown) {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') return error.code;
  return undefined;
}

export function errorCause(error: unknown): unknown {
  if (error && typeof error === 'object' && 'cause' in error) return error.cause;
  return undefined;
}

const transientNetworkCodes = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ECONNABORTED', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'EAI_AGAIN', 'EPIPE',
]);

export function isTransientNetworkCode(code: string | undefined) {
  return code !== undefined && transientNetworkCodes.has(code);
}
