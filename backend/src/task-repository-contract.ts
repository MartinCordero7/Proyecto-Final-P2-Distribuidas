import type { CreateTaskInput, UpdateTaskInput } from './task-input.js';
import type { TaskFilterValues } from './task-filters.js';

export type Task = {
  id: string;
  ownerUid: string;
  title: string;
  description: string;
  status: CreateTaskInput['status'];
  priority: CreateTaskInput['priority'];
  createdAt: Date;
  updatedAt: Date;
  version: number;
};

export type TaskUpdateResult = { kind: 'ok'; task: Task } | { kind: 'missing' } | { kind: 'conflict' };

export type TaskHistoryEvent = {
  id: string;
  previousStatus: Task['status'];
  newStatus: Task['status'];
  changedAt: Date;
  taskVersion: number;
};

export interface TaskHistoryReader {
  /** Devuelve undefined si la tarea no existe o es ajena. Orden por versión descendente. */
  listHistory(ownerUid: string, id: string): Promise<TaskHistoryEvent[] | undefined>;
}

export interface TaskReader {
  /** Ordena por instante de creación descendente y, en empate, por UUID descendente. */
  list(ownerUid: string): Promise<Task[]>;
  /** Devuelve undefined si la tarea es ajena o no existe. */
  read(ownerUid: string, id: string): Promise<Task | undefined>;
}

export interface TaskWriter {
  /** Asigna un UUID, el propietario indicado y las fechas de creación y actualización. */
  create(ownerUid: string, task: CreateTaskInput): Promise<Task>;
  /** Ausencia antes de comprobar versión. Un parche idéntico conserva versión y fecha. */
  update(ownerUid: string, id: string, patch: UpdateTaskInput): Promise<TaskUpdateResult>;
  /** Devuelve true al eliminar una tarea propia. Para una ajena, inexistente o ya borrada, devuelve false. */
  remove(ownerUid: string, id: string): Promise<boolean>;
}

// SOLID - LSP: tasksRouter puede sustituir PostgreSQL por un repositorio que
// conserve propiedad, orden y resultados de ausencia. La misma suite los verifica.
/**
 * Recibe un UID autenticado, UUID válidos y datos ya validados por task-input.
 * Lee y modifica únicamente tareas del UID indicado. Un ID ajeno se trata como ausente.
 * Devuelve copias independientes del almacenamiento. Los fallos operativos se propagan.
 */
export type PersonalTaskRepository = TaskReader & TaskWriter;

export interface AdminTaskReader {
  listSystem(page: number, size: number, filters?: TaskFilterValues): Promise<{
    items: Task[];
    hasNext: boolean;
    total?: number;
  }>;
}

export interface TaskStatusReader {
  countByStatus(): Promise<Record<Task['status'], number> & { total: number }>;
}
