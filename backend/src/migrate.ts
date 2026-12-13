import { readFile, readdir } from 'node:fs/promises';
import type { PoolClient } from 'pg';

type MigrationPool = { connect(): Promise<Pick<PoolClient, 'query' | 'release'>> };

export async function migrate(db: MigrationPool, directory = new URL('../../migrations/', import.meta.url)) {
  const files = (await readdir(directory)).filter((name) => /^\d+_[a-z_]+\.sql$/.test(name)).sort();
  const client = await db.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [371605]);
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)');
    const applied = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
    const known = new Set(applied.rows.map(({ name }) => name));
    for (const file of files) {
      if (known.has(file)) continue;
      await client.query(await readFile(new URL(file, directory), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    }
    await client.query('COMMIT');
  } catch (error) {
    // Conserva el error de migración incluso si la conexión falla durante el rollback.
    try {
      await client.query('ROLLBACK');
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
