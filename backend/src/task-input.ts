import { z } from 'zod';

// SOLID - SRP: Los formatos, límites y valores predeterminados de las entradas
// cambian aquí. El router decide la respuesta y el repositorio ejecuta las consultas.
const statuses = ['pending', 'in_progress', 'completed'] as const;
const priorities = ['low', 'medium', 'high'] as const;

const fields = {
  title: z.string().trim().min(1, 'Escribe un título.').max(120, 'Usa hasta 120 caracteres.'),
  description: z.string().trim().max(2000, 'Usa hasta 2000 caracteres.'),
  status: z.enum(statuses, { error: 'Selecciona un estado válido.' }),
  priority: z.enum(priorities, { error: 'Selecciona una prioridad válida.' }),
};
export const createTask = z.strictObject({
  ...fields,
  description: fields.description.default(''),
  status: fields.status.default('pending'),
  priority: fields.priority.default('medium'),
});
export const updateTask = z.strictObject(fields).partial().refine(
  (patch) => Object.keys(patch).length > 0, 'Envía al menos un campo.',
);
export const taskId = z.uuid({ error: 'El identificador de la tarea es inválido.' });
export const taskPageQuery = z.strictObject({ page: z.coerce.number().int().min(1).max(100000).default(1) });

export type CreateTaskInput = z.output<typeof createTask>;
export type UpdateTaskInput = z.output<typeof updateTask>;
