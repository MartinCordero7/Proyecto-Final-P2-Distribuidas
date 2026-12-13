import pg from 'pg';
import { createApp } from './app.js';
import { firebaseAuthBoundary, initializeFirebase } from './firebase.js';
import { readPostgres } from './postgres.js';
import { TaskRepository } from './task-repository.js';
import { dependencyFailure, observeRuntime } from './telemetry/business.js';
import { logEvent } from './telemetry/logging.js';
import { shutdownTelemetry } from './telemetry/setup.js';

// Una excepción fatal se informa sin mostrar su contenido y termina el proceso.
process.on('uncaughtException', () => {
  logEvent('fatal', 'server.fatal');
  process.exit(1);
});

const db = new pg.Pool({
  host: process.env.PGHOST,
  port: Number(process.env.PGPORT ?? 5432),
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  max: 10,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
});
db.on('error', () => dependencyFailure('postgresql', 'idle_connection'));

async function closePool() {
  try {
    await db.end();
  } catch {
    logEvent('error', 'server.pool_close_failed');
    process.exitCode = 1;
  }
}

async function start() {
  const auth = firebaseAuthBoundary(initializeFirebase(), process.env.FIREBASE_AUTH_EMULATOR_HOST);
  const origin = process.env.APP_ORIGIN;
  if (!origin || !/^https?:$/.test(new URL(origin).protocol) || new URL(origin).origin !== origin) {
    throw new Error('APP_ORIGIN debe ser un origen HTTP o HTTPS sin ruta.');
  }
  const { rows } = await db.query<{ name: string }>('SELECT current_user AS name');
  if (rows[0]?.name !== 'securetask_app') throw new Error('Rol SQL de ejecución incorrecto.');
  await db.query('SELECT 1 FROM public.tasks, public.task_history LIMIT 0');
  observeRuntime(db);
  const port = Number(process.env.PORT ?? 3000);
  // SOLID - DIP: El arranque resuelve los contratos de Express con un
  // repositorio conectado al pool existente y una instancia de Firebase Admin.
  const tasks = new TaskRepository(db);
  const app = createApp({
    tasks,
    taskHistory: tasks,
    adminTasks: tasks,
    taskStatus: tasks,
    tokenVerifier: auth,
    adminAccounts: auth,
    userLister: auth,
    checkHealth: async () => { await readPostgres(db, 'SELECT 1'); },
    origin,
    behindProxy: process.env.BEHIND_PROXY === 'true',
  });
  const server = app.listen(port, '0.0.0.0', () => logEvent('info', 'server.started'));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      logEvent('info', 'server.stopping');
      server.close(() => { void Promise.allSettled([closePool(), shutdownTelemetry()]); });
    });
  }
}

start().catch(async () => {
  logEvent('fatal', 'server.start_failed');
  process.exitCode = 1;
  await Promise.allSettled([closePool(), shutdownTelemetry()]);
});
