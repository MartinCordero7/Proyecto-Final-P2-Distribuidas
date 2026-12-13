export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export async function clearSessionSafely(clearSession: () => Promise<void>) {
  try {
    await clearSession();
  } catch {
    // El fallo al cerrar sesión no sustituye la respuesta original de autenticación.
  }
}

export async function readApiResponse<T>(
  response: Response, clearSession: () => Promise<void>, signal?: AbortSignal,
): Promise<T> {
  if (response.status === 401 && !signal?.aborted) await clearSessionSafely(clearSession);
  if (response.status === 204) return undefined as T;

  const envelope: unknown = await response.json().catch(error => {
    if (signal?.aborted) throw error;
    return undefined;
  });
  if (response.ok) {
    if (isRecord(envelope) && Object.hasOwn(envelope, 'data')) return envelope.data as T;
    throw new ApiError('El servicio devolvió una respuesta inesperada. Vuelve a intentarlo.', response.status);
  }

  if (response.status === 503) {
    throw new ApiError('El servicio no está disponible temporalmente. Vuelve a intentarlo.', 503, 'DEPENDENCY_UNAVAILABLE');
  }
  if (response.status >= 500) {
    throw new ApiError('No se pudo completar la operación. Vuelve a intentarlo.', response.status);
  }

  const problem = isRecord(envelope) && isRecord(envelope.error) ? envelope.error : undefined;
  const first = Array.isArray(problem?.fields) ? problem.fields[0] : undefined;
  const message = isRecord(first) && typeof first.message === 'string' ? first.message : problem?.message;
  const code = typeof problem?.code === 'string' ? problem.code : undefined;
  const fallback = response.status === 401 ? 'Inicia sesión para continuar.' : 'No se pudo completar la solicitud.';
  throw new ApiError(typeof message === 'string' ? message : fallback, response.status, code);
}
