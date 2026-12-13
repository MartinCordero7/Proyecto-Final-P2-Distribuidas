import { z } from 'zod';
import type { TaskFilterStrategy } from './task-filters.js';

export const taskStatus = z.enum(['pending', 'in_progress', 'completed'], { error: 'Selecciona un estado válido.' });
export const taskPriority = z.enum(['low', 'medium', 'high'], { error: 'Selecciona una prioridad válida.' });

// Las columnas SQL son definiciones internas del registro. El cliente solo aporta valores.
export const taskFilterStrategies = [
  { parameter: 'status', column: 'status', schema: taskStatus },
  { parameter: 'priority', column: 'priority', schema: taskPriority },
] satisfies readonly TaskFilterStrategy[];
