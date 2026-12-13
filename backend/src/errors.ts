import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { DependencyFailure } from './dependency-failure.js';
import { dependencyFailure, requestRejection } from './telemetry/business.js';
import { logEvent } from './telemetry/logging.js';

export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export const unauthenticated = () => new HttpError(401, 'UNAUTHENTICATED', 'Inicia sesión para continuar.');
export const forbidden = () => new HttpError(403, 'FORBIDDEN', 'Esta operación requiere el rol ADMIN.');
export const missing = () => new HttpError(404, 'NOT_FOUND', 'No se encontró el recurso.');

const bodyErrorTypes = new Set([
  'entity.parse.failed', 'entity.too.large', 'request.size.invalid', 'charset.unsupported', 'encoding.unsupported',
]);

// Express deriva aquí tanto excepciones síncronas como promesas rechazadas.
// Solo se exponen campos del contrato público y categorías diagnósticas predefinidas.
export const handleError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) return next(new Error('Falló una respuesta ya iniciada.'));
  if (error instanceof ZodError) {
    requestRejection('invalid_input');
    res.status(400).json({
      error: {
        code: 'INVALID_INPUT',
        message: 'Revisa los campos enviados.',
        fields: error.issues.map(issue => ({
          field: issue.path.join('.'),
          message: issue.code === 'unrecognized_keys' ? 'La solicitud contiene campos no permitidos.' : issue.message,
        })),
      },
    });
    return;
  }
  if (error instanceof HttpError) {
    if (error.status === 401) {
      requestRejection('unauthenticated');
      res.set('WWW-Authenticate', 'Bearer');
    }
    if (error.status === 403) requestRejection('forbidden');
    if (error.status === 400) requestRejection('invalid_input');
    res.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error && typeof error === 'object' && 'type' in error &&
      typeof error.type === 'string' && bodyErrorTypes.has(error.type)) {
    requestRejection('invalid_input');
    res.status(400).json({ error: { code: 'INVALID_BODY', message: 'El cuerpo JSON es inválido o supera el límite.' } });
    return;
  }
  if (error instanceof DependencyFailure) {
    // Nunca se registra la causa cruda: puede incluir SQL, datos de conexión o mensajes del SDK.
    dependencyFailure(error.dependency, error.reason);
    if (error.reason === 'unavailable') {
      res.status(503).json({
        error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'El servicio no está disponible temporalmente. Vuelve a intentarlo.' },
      });
      return;
    }
  } else {
    logEvent('error', 'http.unexpected_error', { status: 500 });
  }
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'No se pudo completar la operación.' } });
};
