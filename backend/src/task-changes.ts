import type { UpdateTaskInput } from './task-input.js';
import type { Task } from './task-repository-contract.js';

export function changedTaskFields(current: Task, patch: UpdateTaskInput) {
  const { title = current.title, description = current.description, status = current.status, priority = current.priority } = patch;
  if (title === current.title && description === current.description && status === current.status && priority === current.priority) {
    return undefined;
  }
  return { title, description, status, priority };
}
