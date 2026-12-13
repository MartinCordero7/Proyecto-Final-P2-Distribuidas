import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { bearer, changeRole, emulatorAuth, login, testEmail, testPassword } from './fixtures';

type TaskItem = { id: string; title: string; status: string; priority: string };
type TaskPage = { items: TaskItem[]; hasNext: boolean; total?: number };
const tasksPath = '/api/admin/tasks';

async function getTasks(request: APIRequestContext, headers: ReturnType<typeof bearer>, search = '') {
  const response = await request.get(tasksPath + search, { headers });
  expect(response.status()).toBe(200);
  return (await response.json()).data as TaskPage;
}

async function getUnfilteredTasks(request: APIRequestContext, headers: ReturnType<typeof bearer>) {
  const items: TaskItem[] = [];
  for (let page = 1; ; page++) {
    const result = await getTasks(request, headers, `?page=${page}`);
    expect(Object.keys(result).sort()).toEqual(['hasNext', 'items']);
    items.push(...result.items);
    if (!result.hasNext) return items;
  }
}

test('OCP aplica el estado antes de paginar y conserva el contrato sin filtros', async ({ request }) => {
  const email = testEmail('filtros-estado');
  const password = testPassword();
  const account = await emulatorAuth(request, 'signUp', email, password);
  expect((await request.get(tasksPath + '?status=completed')).status()).toBe(401);
  expect((await request.get(tasksPath + '?status=completed', { headers: bearer(account.idToken) })).status()).toBe(403);

  await changeRole('grant', account.localId);
  try {
    const { idToken } = await emulatorAuth(request, 'signInWithPassword', email, password);
    const headers = bearer(idToken);
    await getTasks(request, headers, '?status=completed&page=100000');

    for (let i = 1; i <= 27; i++) {
      const response = await request.post('/api/tasks', {
        headers, data: {
          title: `Caso OCP ${String(i).padStart(2, '0')}`,
          status: i <= 26 ? 'completed' : 'pending',
        },
      });
      expect(response.status()).toBe(201);
    }

    const expected = (await getUnfilteredTasks(request, headers)).filter(task => task.status === 'completed');
    expect(expected.length).toBeGreaterThanOrEqual(26);
    expect(await getTasks(request, headers, '?status=completed')).toEqual({
      items: expected.slice(0, 25), total: expected.length, hasNext: true,
    });
    expect(await getTasks(request, headers, '?status=completed&page=2')).toEqual({
      items: expected.slice(25, 50), total: expected.length, hasNext: expected.length > 50,
    });
    expect(await getTasks(request, headers, '?status=completed&page=100000')).toEqual({
      items: [], total: expected.length, hasNext: false,
    });

    for (const search of ['status=unknown', 'status=', 'status=completed&status=pending', 'other=completed']) {
      const response = await request.get(`${tasksPath}?${search}`, { headers });
      expect(response.status()).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: 'INVALID_INPUT' } });
    }
    const quoted = await request.get(tasksPath + '?status=' + encodeURIComponent("completed'"), { headers });
    expect(quoted.status()).toBe(400);
    expect(await getTasks(request, headers, '?status=completed&page=100000')).toEqual({
      items: [], total: expected.length, hasNext: false,
    });
  } finally {
    await changeRole('revoke', account.localId);
  }
});

async function captureFilters(page: Page, name: string) {
  const directory = process.env.SECURETASK_FILTER_CAPTURE_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `${directory}/${name}.png`,
    animations: 'disabled',
    mask: [page.locator('.account-info'), page.locator('td.owner')],
    maskColor: '#e4e7f2',
  });
}

test('OCP combina prioridad y estado en la API y permite limpiar filtros desde el listado', async ({ page, request }) => {
  const email = testEmail('filtros-prioridad');
  const password = testPassword();
  const account = await emulatorAuth(request, 'signUp', email, password);
  expect((await request.get(tasksPath + '?priority=high', { headers: bearer(account.idToken) })).status()).toBe(403);
  await changeRole('grant', account.localId);
  try {
    const { idToken } = await emulatorAuth(request, 'signInWithPassword', email, password);
    const headers = bearer(idToken);
    const fixtures = [
      { title: 'Revisar informe', status: 'completed', priority: 'high' },
      { title: 'Preparar presentación', status: 'pending', priority: 'high' },
      { title: 'Ordenar notas', status: 'completed', priority: 'low' },
    ];
    for (const data of fixtures) {
      expect((await request.post('/api/tasks', { headers, data })).status()).toBe(201);
    }
    const unfiltered = await getUnfilteredTasks(request, headers);
    const completed = unfiltered.filter(task => task.status === 'completed');
    const high = unfiltered.filter(task => task.priority === 'high');
    const combined = high.filter(task => task.status === 'completed');
    const expectedPage = (items: TaskItem[]) => ({ items: items.slice(0, 25), total: items.length, hasNext: items.length > 25 });
    expect(await getTasks(request, headers, '?priority=high')).toEqual(expectedPage(high));
    expect(await getTasks(request, headers, '?status=completed&priority=high')).toEqual(expectedPage(combined));
    expect(await getTasks(request, headers, '?status=in_progress&priority=low')).toEqual({
      items: [], total: 0, hasNext: false,
    });
    for (const search of ['priority=urgent', 'priority=', 'priority=high&priority=low']) {
      const response = await request.get(`${tasksPath}?${search}`, { headers });
      expect(response.status()).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: 'INVALID_INPUT' } });
    }

    await login(page, email, password);
    await expect(page.getByRole('heading', { name: 'Mi panel' })).toBeVisible();
    await page.goto('/admin/tareas');
    const statusFilter = page.getByLabel('Estado', { exact: true });
    const priorityFilter = page.getByLabel('Prioridad', { exact: true });
    const next = page.getByRole('button', { name: 'Siguiente' });
    await expect(page.getByText('Preparar presentación', { exact: true }).first()).toBeVisible();
    await captureFilters(page, '01-sin-filtros');

    await statusFilter.selectOption('completed');
    await expect(page.getByText(`Total filtrado: ${completed.length}`)).toBeVisible();
    await expect(page.getByText('Preparar presentación', { exact: true })).toHaveCount(0);
    await captureFilters(page, '02-estado');
    const lastPage = Math.ceil(completed.length / 25);
    for (let pageNumber = 2; pageNumber <= lastPage; pageNumber++) {
      await next.click();
      await expect(page.getByText(`Página ${pageNumber}`, { exact: true })).toBeVisible();
    }
    await expect(next).toBeDisabled();
    await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(completed.length - (lastPage - 1) * 25);
    await captureFilters(page, '05-paginacion-filtrada');

    await statusFilter.selectOption('');
    await priorityFilter.selectOption('high');
    await expect(page.getByText(`Total filtrado: ${high.length}`)).toBeVisible();
    await expect(page.getByText('Página 1', { exact: true })).toBeVisible();
    await expect(page.getByText('Ordenar notas', { exact: true })).toHaveCount(0);
    await captureFilters(page, '03-prioridad');

    await statusFilter.selectOption('completed');
    await expect(page.getByText(`Total filtrado: ${combined.length}`)).toBeVisible();
    await expect(page.getByText('Revisar informe', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Preparar presentación', { exact: true })).toHaveCount(0);
    await captureFilters(page, '04-combinados');

    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(statusFilter).toHaveValue('');
    await expect(priorityFilter).toHaveValue('');
    await expect(page.getByText('Preparar presentación', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Ordenar notas', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Total filtrado/)).toHaveCount(0);
  } finally {
    await changeRole('revoke', account.localId);
  }
});
