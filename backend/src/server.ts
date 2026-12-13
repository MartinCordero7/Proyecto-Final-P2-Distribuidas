import pg from 'pg';
import { createApp } from './app.js';
import { firebaseAuthBoundary, initializeFirebase } from './firebase.js';
import { migrate } from './migrate.js';
import { readPostgres } from './postgres.js';
import { TaskRepository } from './task-repository.js';

// Una excepción fatal se informa sin mostrar su contenido y termina el proceso.
process.on('uncaughtException', () => {
  console.error('Fallo fatal del proceso de la API.');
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
db.on('error', () => console.error('Se interrumpió una conexión inactiva de PostgreSQL.'));

async function closePool() {
  try {
    await db.end();
  } catch {
    console.error('No se pudo cerrar el pool de PostgreSQL.');
    process.exitCode = 1;
  }
}

async function start() {
  const auth = firebaseAuthBoundary(initializeFirebase(), process.env.FIREBASE_AUTH_EMULATOR_HOST);
  const origin = process.env.APP_ORIGIN;
  if (!origin || !/^https?:$/.test(new URL(origin).protocol) || new URL(origin).origin !== origin) {
    throw new Error('APP_ORIGIN debe ser un origen HTTP o HTTPS sin ruta.');
  }
  await migrate(db);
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
  const server = app.listen(port, '0.0.0.0', () => console.log(`API SecureTask en el puerto ${port}.`));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => server.close(() => void closePool()));
  }
}

start().catch(async () => {
  console.error('No se pudo iniciar la API. Revisa Firebase, APP_ORIGIN y la conexión o migración de PostgreSQL.');
  process.exitCode = 1;
  await closePool();
});
