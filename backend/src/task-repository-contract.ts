import type { CreateTaskInput, UpdateTaskInput } from './task-input.js';

export type Task = {
  id: string;
  ownerUid: string;
  title: string;
  description: string;
  status: CreateTaskInput['status'];
  priority: CreateTaskInput['priority'];
  createdAt: Date;
  updatedAt: Date;
};

// SOLID - LSP: tasksRouter puede sustituir PostgreSQL por un repositorio que
// conserve propiedad, orden y resultados de ausencia. La misma suite los verifica.
/**
 * Recibe un UID autenticado, UUID válidos y datos ya validados por task-input.
 * Lee y modifica únicamente tareas del UID indicado. Un ID ajeno se trata como ausente.
 * Devuelve copias independientes del almacenamiento. Los fallos operativos se propagan.
 */
export interface PersonalTaskRepository {
  /** Ordena por instante de creación descendente y, en empate, por UUID descendente. */
  list(ownerUid: string): Promise<Task[]>;
  /** Asigna un UUID, el propietario indicado y las fechas de creación y actualización. */
  create(ownerUid: string, task: CreateTaskInput): Promise<Task>;
  /** Devuelve undefined si la tarea es ajena o no existe. */
  read(ownerUid: string, id: string): Promise<Task | undefined>;
  /** Conserva ID, propietario, fecha de creación y campos omitidos. Devuelve undefined si está ausente. */
  update(ownerUid: string, id: string, patch: UpdateTaskInput): Promise<Task | undefined>;
  /** Devuelve true al eliminar una tarea propia. Para una ajena, inexistente o ya borrada, devuelve false. */
  remove(ownerUid: string, id: string): Promise<boolean>;
}
