import { AsyncLocalStorage } from 'node:async_hooks';
import { context, trace } from '@opentelemetry/api';
import { logs, SeverityNumber } from '@opentelemetry/api-logs';
import pino, { type DestinationStream } from 'pino';

export const serviceName = 'securetask-api';
export const environment = process.env.AUTH_MODE === 'real' ? 'real' : 'emulator';
export const requestContext = new AsyncLocalStorage<{ requestId: string; method: string; route: string }>();

const events = {
  'server.started': 'API iniciada',
  'server.stopping': 'API en cierre',
  'server.start_failed': 'Fallo al iniciar la API',
  'server.pool_close_failed': 'Fallo al cerrar el pool',
  'server.fatal': 'Fallo fatal del proceso',
  'http.request': 'Solicitud procesada',
  'http.validation_failed': 'Entrada rechazada',
  'auth.rejected': 'Autenticación rechazada',
  'auth.forbidden': 'Acceso prohibido',
  'task.created': 'Tarea creada',
  'task.updated': 'Tarea editada',
  'task.deleted': 'Tarea eliminada',
  'task.state_changed': 'Cambio de estado confirmado',
  'task.version_conflict': 'Conflicto de versión',
  'transaction.finished': 'Transacción finalizada',
  'dependency.failed': 'Fallo de dependencia',
  'http.unexpected_error': 'Error interno de solicitud',
} as const;

type Level = 'debug' | 'info' | 'warn' | 'error' | 'fatal';
type Event = keyof typeof events;
type Fields = {
  operation?: 'create' | 'update' | 'delete' | 'change_state';
  result?: 'committed' | 'rolled_back' | 'unknown';
  dependency?: 'postgresql' | 'firebase';
  reason?: 'unavailable' | 'constraint' | 'transaction-aborted' | 'idle_connection';
  status?: number;
  durationMs?: number;
};
const severity = {
  debug: SeverityNumber.DEBUG, info: SeverityNumber.INFO, warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR, fatal: SeverityNumber.FATAL,
};

export function createEventLogger(output: DestinationStream, level: string, exportLogs = false) {
  const otlpLogger = exportLogs ? logs.getLogger(serviceName) : undefined;
  const destination = otlpLogger ? {
    write(line: string) {
      output.write(line);
      try {
        const record = JSON.parse(line);
        const levelName: Level = record.level;
        otlpLogger.emit({ body: line.trim(), severityNumber: severity[levelName], severityText: levelName, context: context.active() });
      } catch {
        // La escritura local se conserva aunque falle el transporte de telemetría.
      }
    },
  } : output;
  const logger = pino({
    level: Object.hasOwn(severity, level) || level === 'silent' ? level : 'info',
    base: { service: serviceName, environment },
    timestamp: () => ',"timestamp":' + JSON.stringify(new Date().toISOString()),
    formatters: { level: label => ({ level: label }) },
    messageKey: 'message',
  }, destination);

  // La lista permitida construye un objeto plano. Nunca se entregan a Pino req, errores, valores SQL ni campos anidados.
  return (levelName: Level, event: Event, fields: Fields = {}) => {
    try {
      if (!Object.hasOwn(events, event)) return;
      const request = requestContext.getStore();
      const span = trace.getActiveSpan()?.spanContext();
      logger[levelName]({
        event,
        request_id: request?.requestId, http_method: request?.method, http_route: request?.route,
        trace_id: span && trace.isSpanContextValid(span) ? span.traceId : undefined,
        span_id: span && trace.isSpanContextValid(span) ? span.spanId : undefined,
        operation: fields.operation && ['create', 'update', 'delete', 'change_state'].includes(fields.operation) ? fields.operation : undefined,
        result: fields.result && ['committed', 'rolled_back', 'unknown'].includes(fields.result) ? fields.result : undefined,
        dependency: fields.dependency === 'postgresql' || fields.dependency === 'firebase' ? fields.dependency : undefined,
        reason: fields.reason && ['unavailable', 'constraint', 'transaction-aborted', 'idle_connection'].includes(fields.reason) ? fields.reason : undefined,
        http_status: Number.isInteger(fields.status) ? fields.status : undefined,
        duration_ms: Number.isFinite(fields.durationMs) ? fields.durationMs : undefined,
      }, events[event]);
    } catch {
      // El registro es auxiliar y nunca sustituye el resultado funcional.
    }
  };
}

export const logEvent = createEventLogger(process.stdout,
  process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  process.env.OBSERVABILITY_ENABLED === '1');
