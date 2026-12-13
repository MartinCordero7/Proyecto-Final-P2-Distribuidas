import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { composeTaskFilters, taskFilterShape, type TaskFilterStrategy } from '../src/task-filters.js';
import { taskFilterStrategies } from '../src/task-filter-strategies.js';

describe('composición de filtros administrativos', () => {
  it('conserva la consulta abierta cuando no se seleccionan filtros', () => {
    expect(composeTaskFilters(taskFilterStrategies, {})).toEqual({ where: '', values: [] });
  });

  it('une condiciones registradas y mantiene los valores fuera del SQL', () => {
    const titleStrategy: TaskFilterStrategy = { parameter: 'title', column: 'title', schema: z.string().min(1) };
    const registered = [...taskFilterStrategies, titleStrategy];
    const query = z.strictObject(taskFilterShape(registered));
    const values = query.parse({ status: 'completed', title: "Caso d'aula" });

    expect(composeTaskFilters(registered, values)).toEqual({
      where: 'WHERE status = $1 AND title = $2',
      values: ['completed', "Caso d'aula"],
    });
  });

  it('valida valores y rechaza parámetros desconocidos o repetidos', () => {
    const query = z.strictObject(taskFilterShape(taskFilterStrategies));
    for (const input of [{ status: '' }, { status: "completed'" }, { status: ['completed', 'pending'] }, { other: 'x' }]) {
      expect(query.safeParse(input).success).toBe(false);
    }
  });
});
