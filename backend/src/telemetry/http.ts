import { randomUUID } from 'node:crypto';
import { context, metrics, propagation, ROOT_CONTEXT, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import type { RequestHandler } from 'express';
import { logEvent, requestContext, serviceName } from './logging.js';

const staticRoutes = new Set(['/api/health', '/api/auth/me', '/api/tasks', '/api/admin/users', '/api/admin/tasks', '/api/admin/stats']);
const taskRoute = /^\/api\/tasks\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}(\/history)?$/;
const methods = new Set(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS', 'PUT']);
const tracer = trace.getTracer(serviceName);
const meter = metrics.getMeter(serviceName);
const requests = meter.createCounter('securetask_http_requests');
const failures = meter.createCounter('securetask_http_errors');
const active = meter.createUpDownCounter('securetask_http_active_requests');
const duration = meter.createHistogram('securetask_http_request_duration', {
  unit: 's',
  advice: { explicitBucketBoundaries: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10] },
});

export function classifyHttpRoute(url: string) {
  const path = url.split('?', 1)[0].toLowerCase().replace(/\/$/, '');
  if (staticRoutes.has(path)) return path;
  const match = taskRoute.exec(path);
  return match ? '/api/tasks/:id' + (match[1] ?? '') : 'unmatched';
}

export function normalizeMethod(method: string) {
  return methods.has(method) ? method : 'OTHER';
}

export const observeHttp: RequestHandler = (req, res, next) => {
  const route = classifyHttpRoute(req.originalUrl);
  const method = normalizeMethod(req.method);
  const requestId = randomUUID();
  res.set('X-Request-ID', requestId);
  const start = performance.now();
  const health = route === '/api/health';
  const header = req.get('traceparent');
  // Se acepta únicamente la forma W3C v00; no se propaga baggage ni tracestate externo.
  const parent = header && /^00-[a-f0-9]{32}-[a-f0-9]{16}-[a-f0-9]{2}$/.test(header)
    ? propagation.extract(ROOT_CONTEXT, { traceparent: header }) : ROOT_CONTEXT;
  const span = health ? undefined : tracer.startSpan(method + ' ' + route, {
    kind: SpanKind.SERVER, attributes: { 'http.request.method': method, 'http.route': route },
  }, parent);
  const current = span ? trace.setSpan(parent, span) : ROOT_CONTEXT;
  const request = { requestId, method, route };
  active.add(1);

  res.once('close', () => context.with(current, () => requestContext.run(request, () => {
    const status = res.writableFinished ? res.statusCode : 0;
    const elapsed = performance.now() - start;
    const dimensions = { method, route, status: String(status) };
    active.add(-1);
    requests.add(1, dimensions);
    duration.record(elapsed / 1000, dimensions);
    if (status >= 400) failures.add(1, dimensions);
    if (status !== 0) span?.setAttribute('http.response.status_code', status);
    if (status >= 500 || status === 0) span?.setStatus({ code: SpanStatusCode.ERROR });
    if (!health || status >= 400) {
      logEvent(status >= 500 ? 'error' : status >= 400 || status === 0 ? 'warn' : 'info',
        'http.request', { status, durationMs: Math.round(elapsed * 100) / 100 });
    }
    span?.end();
  })));
  context.with(current, () => requestContext.run(request, next));
};
