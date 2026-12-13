import type { z } from 'zod';

export interface TaskFilterStrategy {
  readonly parameter: string;
  readonly column: string;
  readonly schema: z.ZodType<string>;
}

export type TaskFilterValues = Readonly<Record<string, string | undefined>>;

export function taskFilterShape(strategies: readonly TaskFilterStrategy[]) {
  return Object.fromEntries(strategies.map(({ parameter, schema }) => [parameter, schema.optional()]));
}

// SOLID - OCP: Una estrategia registrada aporta su parámetro, esquema y columna.
// El compositor aplica la misma conjunción parametrizada para cada extensión.
export function composeTaskFilters(strategies: readonly TaskFilterStrategy[], criteria: TaskFilterValues) {
  const conditions: string[] = [];
  const values: string[] = [];
  for (const { parameter, column } of strategies) {
    const value = criteria[parameter];
    if (value === undefined) continue;
    values.push(value);
    conditions.push(`${column} = $${values.length}`);
  }
  return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', values };
}
