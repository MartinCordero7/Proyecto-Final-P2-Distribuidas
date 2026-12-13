import { z } from 'zod';
import { taskFilterStrategies, taskPriority, taskStatus } from './task-filter-strategies.js';
import { taskFilterShape } from './task-filters.js';

// SOLID - SRP: Los formatos, límites y valores predeterminados de las entradas
// cambian aquí. El router decide la respuesta y el repositorio ejecuta las consultas.
const fields = {
  title: z.string().trim().min(1, 'Escribe un título.').max(120, 'Usa hasta 120 caracteres.'),
  description: z.string().trim().max(2000, 'Usa hasta 2000 caracteres.'),
  status: taskStatus,
  priority: taskPriority,
};
export const createTask = z.strictObject({
  ...fields,
  description: fields.description.default(''),
  status: fields.status.default('pending'),
  priority: fields.priority.default('medium'),
});
// ACID - CONSISTENCIA: el contrato de versión coincide con el integer positivo de PostgreSQL.
export const updateTask = z.strictObject({
  ...z.object(fields).partial().shape,
  version: z.int().min(1).max(2_147_483_647),
}).refine(
  ({ title, description, status, priority }) =>
    title !== undefined || description !== undefined || status !== undefined || priority !== undefined,
  'Envía al menos un campo de la tarea.',
);
export const taskId = z.uuid({ error: 'El identificador de la tarea es inválido.' });
export const taskPageQuery = z.strictObject({
  ...taskFilterShape(taskFilterStrategies),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});

export type CreateTaskInput = z.output<typeof createTask>;
export type UpdateTaskInput = z.output<typeof updateTask>;
