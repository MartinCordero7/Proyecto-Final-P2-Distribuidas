import type { Pool, QueryResultRow } from 'pg';
import { taskFilterStrategies } from './task-filter-strategies.js';
import { composeTaskFilters, type TaskFilterValues } from './task-filters.js';
import type { CreateTaskInput, UpdateTaskInput } from './task-input.js';

interface Task extends QueryResultRow {
  id: string;
  ownerUid: string;
  title: string;
  description: string;
  status: CreateTaskInput['status'];
  priority: CreateTaskInput['priority'];
  createdAt: Date;
  updatedAt: Date;
}

const taskColumns = 'id, owner_uid AS "ownerUid", title, description, status, priority, created_at AS "createdAt", updated_at AS "updatedAt"';

// SOLID - SRP: Concentra las consultas y el mapeo de filas. Los cambios
// de persistencia se resuelven fuera de las rutas y respuestas HTTP.
export class TaskRepository {
  constructor(private readonly db: Pick<Pool, 'query'>) {}

  async list(ownerUid: string) {
    const result = await this.db.query<Task>(
      `SELECT ${taskColumns} FROM tasks WHERE owner_uid = $1 ORDER BY created_at DESC, id DESC`, [ownerUid],
    );
    return result.rows;
  }

  async create(ownerUid: string, task: CreateTaskInput) {
    const result = await this.db.query<Task>(
      `INSERT INTO tasks (owner_uid, title, description, status, priority)
       VALUES ($1, $2, $3, $4, $5) RETURNING ${taskColumns}`,
      [ownerUid, task.title, task.description, task.status, task.priority],
    );
    return result.rows[0];
  }

  async read(ownerUid: string, id: string) {
    const result = await this.db.query<Task>(
      `SELECT ${taskColumns} FROM tasks WHERE owner_uid = $1 AND id = $2`, [ownerUid, id],
    );
    return result.rows[0];
  }

  async update(ownerUid: string, id: string, task: UpdateTaskInput) {
    const result = await this.db.query<Task>(
      `UPDATE tasks
       SET title = COALESCE($3, title), description = COALESCE($4, description),
           status = COALESCE($5, status), priority = COALESCE($6, priority), updated_at = statement_timestamp()
       WHERE owner_uid = $1 AND id = $2 RETURNING ${taskColumns}`,
      [ownerUid, id, task.title ?? null, task.description ?? null, task.status ?? null, task.priority ?? null],
    );
    return result.rows[0];
  }

  async remove(ownerUid: string, id: string) {
    const result = await this.db.query('DELETE FROM tasks WHERE owner_uid = $1 AND id = $2', [ownerUid, id]);
    return result.rowCount === 1;
  }

  async listSystem(page: number, size: number, filters: TaskFilterValues = {}) {
    const offset = (page - 1) * size;
    const { where, values } = composeTaskFilters(taskFilterStrategies, filters);
    if (!where) {
      const result = await this.db.query<Task>(
        `SELECT ${taskColumns} FROM tasks ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2`,
        [size + 1, offset],
      );
      return { items: result.rows.slice(0, size), hasNext: result.rows.length > size };
    }

    // El agregado produce una fila aun cuando la página está vacía.
    const result = await this.db.query<(Task | { id: null }) & { total: string }>(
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
    const result = await this.db.query<{ status: Task['status']; count: number }>(
      'SELECT status, count(*)::int AS count FROM tasks GROUP BY status',
    );
    const counts = { pending: 0, in_progress: 0, completed: 0 };
    for (const row of result.rows) counts[row.status] = row.count;
    return { ...counts, total: counts.pending + counts.in_progress + counts.completed };
  }
}
