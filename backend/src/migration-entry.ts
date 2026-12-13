import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { migrate } from './migrate.js';

const db = new pg.Pool({ connectionTimeoutMillis: 5000, statement_timeout: 30_000 });
try {
  const result = await db.query<{ name: string }>('SELECT current_user AS name');
  if (result.rows[0]?.name !== 'securetask_migrator') throw new Error('Rol de migración incorrecto.');
  await migrate(db);
  // A single simple-query batch applies all grants in one transaction.
  await db.query(await readFile('/securetask/application-grants.sql', 'utf8'));
  console.info('Migraciones y permisos de aplicación verificados.');
} catch {
  console.error('No se completaron las migraciones o la asignación de permisos.');
  process.exitCode = 1;
} finally {
  await db.end();
}
