import { randomUUID } from 'node:crypto';
import type { CreateTaskInput, UpdateTaskInput } from '../../src/task-input.js';
import type { PersonalTaskRepository, Task } from '../../src/task-repository-contract.js';

// SOLID - LSP: La suite comparte con PostgreSQL las reglas de propiedad,
// edición parcial y ausencia. Este adaptador vive en el entorno de pruebas.
export class InMemoryTaskRepository implements PersonalTaskRepository {
  private readonly tasks: Map<string, Task>;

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
      id: randomUUID(), ownerUid, title, description, status, priority, createdAt: now, updatedAt: new Date(now),
    };
    this.tasks.set(task.id, task);
    return structuredClone(task);
  }

  async read(ownerUid: string, id: string) {
    return structuredClone(this.findOwned(ownerUid, id));
  }

  async update(ownerUid: string, id: string, patch: UpdateTaskInput) {
    const task = this.findOwned(ownerUid, id);
    if (!task) return undefined;

    const updated: Task = {
      ...task,
      title: patch.title ?? task.title,
      description: patch.description ?? task.description,
      status: patch.status ?? task.status,
      priority: patch.priority ?? task.priority,
      updatedAt: new Date(),
    };
    this.tasks.set(task.id, updated);
    return structuredClone(updated);
  }

  async remove(ownerUid: string, id: string) {
    const task = this.findOwned(ownerUid, id);
    return task ? this.tasks.delete(task.id) : false;
  }

  private findOwned(ownerUid: string, id: string) {
    const task = this.tasks.get(id.toLowerCase());
    return task?.ownerUid === ownerUid ? task : undefined;
  }
}
