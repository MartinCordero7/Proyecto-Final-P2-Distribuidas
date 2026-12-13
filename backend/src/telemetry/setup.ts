import { metrics } from '@opentelemetry/api';
import { logs } from '@opentelemetry/api-logs';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';
import { MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { AlwaysOnSampler, BatchSpanProcessor, NodeTracerProvider } from '@opentelemetry/sdk-trace-node';

let providers: { shutdown(): Promise<void> }[] = [];

export function configureTelemetry() {
  if (process.env.OBSERVABILITY_ENABLED !== '1') return;
  const endpoint = 'http://collector:4318';
  const resource = resourceFromAttributes({
    'service.name': 'securetask-api',
    'deployment.environment.name': process.env.AUTH_MODE === 'real' ? 'real' : 'emulator',
  });
  const exporter = { timeoutMillis: 2000, concurrencyLimit: 1, headers: {} };
  const batch = { maxQueueSize: 256, maxExportBatchSize: 64, scheduledDelayMillis: 1200, exportTimeoutMillis: 2500 };
  const tracer = new NodeTracerProvider({
    resource, sampler: new AlwaysOnSampler(),
    spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({ ...exporter, url: endpoint + '/v1/traces' }), batch)],
  });
  const meter = new MeterProvider({
    resource,
    readers: [new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter({ ...exporter, url: endpoint + '/v1/metrics' }),
      exportIntervalMillis: 4000, exportTimeoutMillis: 2500,
    })],
  });
  const logger = new LoggerProvider({
    resource, processors: [new BatchLogRecordProcessor(new OTLPLogExporter({ ...exporter, url: endpoint + '/v1/logs' }), batch)],
  });
  tracer.register({ propagator: new W3CTraceContextPropagator() });
  metrics.setGlobalMeterProvider(meter);
  logs.setGlobalLoggerProvider(logger);
  providers = [tracer, meter, logger];
}

export async function shutdownTelemetry() {
  if (!providers.length) return;
  const pending = providers;
  providers = [];
  let limit: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      Promise.allSettled(pending.map(provider => provider.shutdown())),
      new Promise<void>(resolve => { limit = setTimeout(resolve, 4000); }),
    ]);
  } finally {
    clearTimeout(limit);
  }
}
