import { metrics, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import { logEvent, serviceName } from './logging.js';

const tracer = trace.getTracer(serviceName);
const meter = metrics.getMeter(serviceName);
const operations = meter.createCounter('securetask_task_operations');
const transactions = meter.createCounter('securetask_transactions');
const conflicts = meter.createCounter('securetask_version_conflicts');
const rejections = meter.createCounter('securetask_rejections');
const dependencyFailures = meter.createCounter('securetask_dependency_failures');

export function taskOperation(operation: 'create' | 'update' | 'delete' | 'change_state') {
  const events = { create: 'task.created', update: 'task.updated', delete: 'task.deleted', change_state: 'task.state_changed' } as const;
  operations.add(1, { operation });
  logEvent('info', events[operation], { operation });
  if (operation === 'change_state') trace.getActiveSpan()?.addEvent('task.state_changed');
}

export function versionConflict() {
  conflicts.add(1);
  logEvent('warn', 'task.version_conflict', { operation: 'update' });
  trace.getActiveSpan()?.addEvent('task.version_conflict');
}

export function requestRejection(result: 'invalid_input' | 'unauthenticated' | 'forbidden') {
  const events = { invalid_input: 'http.validation_failed', unauthenticated: 'auth.rejected', forbidden: 'auth.forbidden' } as const;
  rejections.add(1, { result });
  logEvent('warn', events[result]);
}

export function dependencyFailure(dependency: 'postgresql' | 'firebase', reason: 'unavailable' | 'constraint' | 'transaction-aborted' | 'idle_connection') {
  dependencyFailures.add(1, { dependency, reason });
  logEvent(reason === 'unavailable' ? 'warn' : 'error', 'dependency.failed', { dependency, reason });
}

export function transactionResult(began: boolean, commitSent: boolean, rollbackSucceeded: boolean) {
  if (!began) return undefined;
  return !commitSent && rollbackSucceeded ? 'rolled_back' : 'unknown';
}

export function transactionFinished(result: 'committed' | 'rolled_back' | 'unknown') {
  transactions.add(1, { result });
  logEvent(result === 'committed' ? 'info' : 'warn', 'transaction.finished', { result });
  trace.getActiveSpan()?.setAttribute('transaction.result', result);
}

// Los spans reciben nombres acotados del adaptador. Los errores se marcan por estado, sin serializar excepciones.
export function observedOperation<T>(name: string, kind: SpanKind, run: () => Promise<T>): Promise<T> {
  return tracer.startActiveSpan(name, { kind }, async span => {
    try {
      return await run();
    } catch (error) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}

export function observeRuntime(pool: { totalCount: number; idleCount: number; waitingCount: number }) {
  meter.createObservableGauge('securetask_backend_available').addCallback(result => result.observe(1));
  meter.createObservableGauge('securetask_process_memory', { unit: 'By' }).addCallback(result => result.observe(process.memoryUsage.rss()));
  meter.createObservableGauge('securetask_postgres_pool').addCallback(result => {
    result.observe(pool.totalCount - pool.idleCount, { state: 'active' });
    result.observe(pool.idleCount, { state: 'idle' });
    result.observe(pool.waitingCount, { state: 'waiting' });
  });
}
