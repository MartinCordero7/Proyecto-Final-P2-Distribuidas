import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { bearer, emulatorAuth, login, testEmail, testPassword } from './fixtures';

test('ACID E2E registra y muestra solo cambios de estado al propietario', async ({ page, request }) => {
  const email = testEmail('historial');
  const password = testPassword();
  const account = await emulatorAuth(request, 'signUp', email, password);
  const unrelated = await emulatorAuth(request, 'signUp', testEmail('otra-cuenta'), testPassword());
  const headers = bearer(account.idToken);
  const created = await request.post('/api/tasks', { headers, data: { title: 'Plan de demostración ACID' } });
  expect(created.status()).toBe(201);
  const { data: task } = await created.json();
  const path = `/api/tasks/${task.id}`;
  const edit = `/panel/tareas/${task.id}/editar`;

  await login(page, email, password);
  await expect(page.getByRole('heading', { name: 'Mi panel' })).toBeVisible();
  await page.goto(edit);
  await page.getByRole('button', { name: 'Ver historial' }).click();
  const panel = page.getByRole('region', { name: 'Historial de estado' });
  await expect(panel).toContainText('Aún no hay cambios de estado');

  await page.getByRole('combobox', { name: /^Estado/ }).selectOption('in_progress');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cambios guardados.' })).toBeVisible();
  await page.goto(edit);
  await page.getByLabel('Título').fill('Plan revisado para la demostración');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cambios guardados.' })).toBeVisible();
  const preserved = await request.get(`${path}/history`, { headers });
  expect((await preserved.json()).data).toMatchObject([
    { previousStatus: 'pending', newStatus: 'in_progress', taskVersion: 2 },
  ]);

  await page.goto(edit);
  await page.getByRole('combobox', { name: /^Estado/ }).selectOption('completed');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cambios guardados.' })).toBeVisible();
  await page.goto(edit);
  await page.getByRole('button', { name: 'Ver historial' }).click();
  await expect(panel.getByRole('row')).toHaveCount(3);
  await expect(panel.getByRole('row').nth(1)).toContainText('Completada');
  await expect(panel.getByRole('row').nth(1).getByRole('cell').last()).toHaveText('4');
  await expect(panel.getByRole('row').nth(2).getByRole('cell').last()).toHaveText('2');
  if (process.env.SECURETASK_CAPTURE === '1') {
    await panel.screenshot({ path: join(process.env.SECURETASK_CAPTURE_DIR ?? '.local/evidence', 'acid-historial.png') });
  }

  expect((await request.get(`${path}/history`)).status()).toBe(401);
  const denied = await request.get(`${path}/history`, { headers: bearer(unrelated.idToken) });
  expect(denied.status()).toBe(404);
  expect(await denied.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
});

test('ACID E2E preserva el borrador ante HTTP 409 y permite cargar la versión actual', async ({ page, request }) => {
  const email = testEmail('conflicto');
  const password = testPassword();
  const account = await emulatorAuth(request, 'signUp', email, password);
  const headers = bearer(account.idToken);
  const created = await request.post('/api/tasks', { headers, data: { title: 'Versión inicial' } });
  expect(created.status()).toBe(201);
  const { data: task } = await created.json();
  const path = `/api/tasks/${task.id}`;

  await login(page, email, password);
  await expect(page.getByRole('heading', { name: 'Mi panel' })).toBeVisible();
  await page.goto(`/panel/tareas/${task.id}/editar`);
  const title = page.getByLabel('Título');
  await title.fill('Borrador local');
  const remote = await request.patch(path, {
    headers, data: { title: 'Edición confirmada en otra sesión', status: 'in_progress', version: task.version },
  });
  expect(remote.status()).toBe(200);

  const conflicted = page.waitForResponse(response => response.url().endsWith(path) && response.request().method() === 'PATCH');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  expect((await conflicted).status()).toBe(409);
  await expect(page.getByRole('alert')).toContainText('La tarea fue modificada por otra operación');
  await expect(title).toHaveValue('Borrador local');
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  await page.getByRole('button', { name: 'Descartar borrador y cargar versión actual' }).click();
  await expect(title).toHaveValue('Edición confirmada en otra sesión');
  await page.getByRole('combobox', { name: /^Estado/ }).selectOption('completed');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cambios guardados.' })).toBeVisible();
  const recovered = await request.get(path, { headers });
  expect((await recovered.json()).data).toMatchObject({
    title: 'Edición confirmada en otra sesión', status: 'completed', version: 3,
  });
});
