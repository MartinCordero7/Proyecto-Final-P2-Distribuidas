import { SpanKind } from '@opentelemetry/api';
import type { Pool, PoolClient } from 'pg';
import { classifyPostgresError, connectPostgres, queryPostgres, readPostgres, writePostgres } from './postgres.js';
import { changedTaskFields } from './task-changes.js';
import { taskFilterStrategies } from './task-filter-strategies.js';
import { composeTaskFilters, type TaskFilterValues } from './task-filters.js';
import type { CreateTaskInput, UpdateTaskInput } from './task-input.js';
import type {
  AdminTaskReader, PersonalTaskRepository, Task, TaskHistoryEvent, TaskHistoryReader, TaskStatusReader, TaskUpdateResult,
} from './task-repository-contract.js';
import { observedOperation, taskOperation, transactionFinished, transactionResult } from './telemetry/business.js';

const taskColumns = 'id, owner_uid AS "ownerUid", title, description, status, priority, created_at AS "createdAt", updated_at AS "updatedAt", version';

// SOLID - SRP: Concentra las consultas y el mapeo de filas. Los cambios
// de persistencia se resuelven fuera de las rutas y respuestas HTTP.
// SOLID - LSP: El CRUD personal conserva los resultados del contrato que usa
// tasksRouter. La misma suite comprueba este adaptador y el de memoria.
export class TaskRepository implements PersonalTaskRepository, AdminTaskReader, TaskStatusReader, TaskHistoryReader {
  constructor(private readonly db: Pick<Pool, 'query' | 'connect'>) {}

  async list(ownerUid: string) {
    const result = await readPostgres<Task>(this.db,
      `SELECT ${taskColumns} FROM tasks WHERE owner_uid = $1 ORDER BY created_at DESC, id DESC`, [ownerUid],
    );
    return result.rows;
  }

  async create(ownerUid: string, task: CreateTaskInput) {
    const result = await writePostgres<Task>(this.db,
      `INSERT INTO tasks (owner_uid, title, description, status, priority)
       VALUES ($1, $2, $3, $4, $5) RETURNING ${taskColumns}`,
      [ownerUid, task.title, task.description, task.status, task.priority],
    );
    return result.rows[0];
  }

  async read(ownerUid: string, id: string): Promise<Task | undefined> {
    const result = await readPostgres<Task>(this.db,
      `SELECT ${taskColumns} FROM tasks WHERE owner_uid = $1 AND id = $2`, [ownerUid, id],
    );
    return result.rows[0];
  }

  async update(ownerUid: string, id: string, patch: UpdateTaskInput): Promise<TaskUpdateResult> {
    return observedOperation('task.update', SpanKind.INTERNAL, () => this.updateTransaction(ownerUid, id, patch));
  }

  private async updateTransaction(ownerUid: string, id: string, patch: UpdateTaskInput): Promise<TaskUpdateResult> {
    const client = await connectPostgres(this.db);
    let discard = false;
    let began = false;
    let outcome: 'safe' | 'uncertain' = 'safe';
    let updated: Awaited<ReturnType<typeof updateOwnedTask>>;
    try {
      // ACID - ATOMICIDAD: BEGIN, actualización, historial y COMMIT usan el mismo cliente.
      await queryPostgres(client, 'BEGIN ISOLATION LEVEL READ COMMITTED');
      began = true;
      updated = await updateOwnedTask(client, ownerUid, id, patch);
      // ACID - DURABILIDAD: se responde después de COMMIT. PostgreSQL conserva los cambios con su WAL y volumen.
      outcome = 'uncertain';
      await queryPostgres(client, 'COMMIT');
    } catch (error) {
      // ACID - ATOMICIDAD: ROLLBACK revierte ambas escrituras. Si falla, descarta el cliente.
      try {
        await queryPostgres(client, 'ROLLBACK');
      } catch {
        discard = true;
      }
      const result = transactionResult(began, outcome === 'uncertain', !discard);
      if (result) transactionFinished(result);
      throw classifyPostgresError(error, outcome);
    } finally {
      client.release(discard);
    }
    if (updated.result.kind === 'ok' && updated.result.task.version !== patch.version) {
      transactionFinished('committed');
      if (updated.stateChanged) taskOperation('change_state');
    }
    return updated.result;
  }

  async listHistory(ownerUid: string, id: string): Promise<TaskHistoryEvent[] | undefined> {
    const { rows } = await readPostgres<TaskHistoryEvent | { id: null }>(this.db,
      `SELECT h.id, h.previous_status AS "previousStatus", h.new_status AS "newStatus",
              h.changed_at AS "changedAt", h.task_version AS "taskVersion"
       FROM tasks t LEFT JOIN task_history h ON h.task_id = t.id
       WHERE t.owner_uid = $1 AND t.id = $2
       ORDER BY h.task_version DESC`,
      [ownerUid, id],
    );
    if (!rows.length) return undefined;
    return rows.filter(row => row.id !== null);
  }

  async remove(ownerUid: string, id: string) {
    const result = await writePostgres(this.db, 'DELETE FROM tasks WHERE owner_uid = $1 AND id = $2', [ownerUid, id]);
    return result.rowCount === 1;
  }

  async listSystem(page: number, size: number, filters: TaskFilterValues = {}) {
    const offset = (page - 1) * size;
    const { where, values } = composeTaskFilters(taskFilterStrategies, filters);
    if (!where) {
      const result = await readPostgres<Task>(this.db,
        `SELECT ${taskColumns} FROM tasks ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2`,
        [size + 1, offset],
      );
      return { items: result.rows.slice(0, size), hasNext: result.rows.length > size };
    }

    // El agregado produce una fila aun cuando la página está vacía.
    const result = await readPostgres<(Task | { id: null }) & { total: string }>(this.db,
      `WITH matching AS NOT MATERIALIZED (
         SELECT ${taskColumns} FROM tasks ${where}
       )
       SELECT page.*, totals.total
       FROM (SELECT count(*)::text AS total FROM matching) AS totals
       LEFT JOIN LATERAL (
         SELECT * FROM matching ORDER BY "createdAt" DESC, id DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}
       ) AS page ON true
       ORDER BY page."createdAt" DESC, page.id DESC`,
      [...values, size, offset],
    );
    const total = Number(result.rows[0].total);
    const items = result.rows.flatMap(row => {
      if (row.id === null) return [];
      const { total: _total, ...task } = row;
      return [task];
    });
    return { items, hasNext: offset + items.length < total, total };
  }

  async countByStatus() {
    const result = await readPostgres<{ status: Task['status']; count: number }>(this.db,
      'SELECT status, count(*)::int AS count FROM tasks GROUP BY status',
    );
    const counts = { pending: 0, in_progress: 0, completed: 0 };
    for (const row of result.rows) counts[row.status] = row.count;
    return { ...counts, total: counts.pending + counts.in_progress + counts.completed };
  }
}

async function updateOwnedTask(
  client: PoolClient, ownerUid: string, id: string, patch: UpdateTaskInput,
): Promise<{ result: TaskUpdateResult; stateChanged?: boolean }> {
  // ACID - AISLAMIENTO: bloquea la fila propia antes de leer estado y versión.
  // En READ COMMITTED, quien esperaba el bloqueo compara la última versión confirmada.
  const { rows: [current] } = await queryPostgres<Task>(client,
    `SELECT ${taskColumns} FROM tasks WHERE owner_uid = $1 AND id = $2 FOR UPDATE`, [ownerUid, id],
  );
  if (!current) return { result: { kind: 'missing' } };
  if (current.version !== patch.version) return { result: { kind: 'conflict' } };
  const changes = changedTaskFields(current, patch);
  if (!changes) return { result: { kind: 'ok', task: current } };

  const { rows: [task] } = await queryPostgres<Task>(client,
    `UPDATE tasks
     SET title = $4, description = $5, status = $6, priority = $7,
         version = version + 1, updated_at = clock_timestamp()
     WHERE owner_uid = $1 AND id = $2 AND version = $3 RETURNING ${taskColumns}`,
    [ownerUid, id, patch.version, changes.title, changes.description, changes.status, changes.priority],
  );
  if (!task) throw new Error('La tarea bloqueada no se pudo actualizar.');

  // ACID - CONSISTENCIA: el actor es el propietario autenticado y el evento usa la versión devuelta por UPDATE.
  const stateChanged = current.status !== task.status;
  if (stateChanged) {
    await queryPostgres(client,
      'INSERT INTO task_history (task_id, previous_status, new_status, changed_by, task_version) VALUES ($1,$2,$3,$4,$5)',
      [task.id, current.status, task.status, ownerUid, task.version],
    );
  }
  return { result: { kind: 'ok', task }, stateChanged };
}
