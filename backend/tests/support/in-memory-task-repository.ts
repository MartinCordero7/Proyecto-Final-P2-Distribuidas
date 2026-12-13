import { randomUUID } from 'node:crypto';
import { changedTaskFields } from '../../src/task-changes.js';
import type { CreateTaskInput, UpdateTaskInput } from '../../src/task-input.js';
import type {
  PersonalTaskRepository, Task, TaskHistoryEvent, TaskHistoryReader, TaskUpdateResult,
} from '../../src/task-repository-contract.js';

// SOLID - LSP: La suite comparte con PostgreSQL las reglas de propiedad,
// edición parcial y ausencia. Este adaptador vive en el entorno de pruebas.
export class InMemoryTaskRepository implements PersonalTaskRepository, TaskHistoryReader {
  private readonly tasks: Map<string, Task>;
  private readonly history = new Map<string, TaskHistoryEvent[]>();

  constructor(seed: readonly Task[] = []) {
    this.tasks = new Map(seed.map(task => [task.id, structuredClone(task)]));
  }

  async list(ownerUid: string) {
    const tasks = [...this.tasks.values()]
      .filter(task => task.ownerUid === ownerUid)
      .sort((first, second) => second.createdAt.getTime() - first.createdAt.getTime() || second.id.localeCompare(first.id));
    return structuredClone(tasks);
  }

  async create(ownerUid: string, { title, description, status, priority }: CreateTaskInput) {
    const now = new Date();
    const task: Task = {
      id: randomUUID(), ownerUid, title, description, status, priority, createdAt: now, updatedAt: new Date(now), version: 1,
    };
    this.tasks.set(task.id, task);
    return structuredClone(task);
  }

  async read(ownerUid: string, id: string) {
    return structuredClone(this.findOwned(ownerUid, id));
  }

  async update(ownerUid: string, id: string, patch: UpdateTaskInput): Promise<TaskUpdateResult> {
    const task = this.findOwned(ownerUid, id);
    if (!task) return { kind: 'missing' };
    if (task.version !== patch.version) return { kind: 'conflict' };
    const fields = changedTaskFields(task, patch);
    if (!fields) return { kind: 'ok', task: structuredClone(task) };

    const updated: Task = {
      ...task, ...fields, version: task.version + 1, updatedAt: new Date(),
    };
    this.tasks.set(task.id, updated);
    if (task.status !== updated.status) {
      const event = {
        id: randomUUID(), previousStatus: task.status, newStatus: updated.status,
        changedAt: updated.updatedAt, taskVersion: updated.version,
      };
      this.history.set(task.id, [event, ...this.history.get(task.id) ?? []]);
    }
    return { kind: 'ok', task: structuredClone(updated) };
  }

  async listHistory(ownerUid: string, id: string) {
    const task = this.findOwned(ownerUid, id);
    if (!task) return undefined;
    return structuredClone(this.history.get(task.id) ?? []);
  }

  async remove(ownerUid: string, id: string) {
    const task = this.findOwned(ownerUid, id);
    if (!task) return false;
    this.history.delete(task.id);
    return this.tasks.delete(task.id);
  }

  private findOwned(ownerUid: string, id: string) {
    const task = this.tasks.get(id.toLowerCase());
    return task?.ownerUid === ownerUid ? task : undefined;
  }
}
