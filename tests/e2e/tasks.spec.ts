import { expect, test } from '@playwright/test';
import { bearer, emulatorAuth, register, testEmail, testPassword } from './fixtures';

test('CP08, CP09 y CP10 crear, editar, completar y eliminar desde el panel', async ({ page }) => {
  await register(page, testEmail('tareas'), testPassword());
  await page.getByRole('link', { name: 'Nueva tarea' }).click();
  await page.getByLabel('Título').fill('Preparar la defensa');
  await page.getByLabel('Descripción').fill('Ensayar los flujos de autenticación.');
  await page.getByLabel('Prioridad').selectOption('high');
  await page.getByRole('button', { name: 'Crear tarea' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Tarea creada.' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Preparar la defensa/ })).toContainText('Alta');

  await page.getByRole('link', { name: 'Editar tarea: Preparar la defensa' }).click();
  await page.getByLabel('Título').fill('Ensayar la defensa');
  await page.getByRole('combobox', { name: /^Estado/ }).selectOption('in_progress');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cambios guardados.' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Ensayar la defensa/ })).toContainText('En progreso');
  await page.getByRole('button', { name: 'Marcar como completada: Ensayar la defensa' }).click();
  await expect(page.getByRole('row', { name: /Ensayar la defensa/ })).toContainText('Completada');

  await page.getByRole('button', { name: 'Eliminar tarea: Ensayar la defensa' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('row', { name: /Ensayar la defensa/ })).toBeVisible();
  await page.getByRole('button', { name: 'Eliminar tarea: Ensayar la defensa' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar tarea' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Tarea eliminada.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Aún no tienes tareas' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Ensayar la defensa/ })).toHaveCount(0);
});

test('CP11 el propietario lo decide el backend y los demás reciben 404', async ({ request }) => {
  const owner = await emulatorAuth(request, 'signUp', testEmail('propietario'), testPassword());
  const other = await emulatorAuth(request, 'signUp', testEmail('otra-cuenta'), testPassword());
  const rejected = await request.post('/api/tasks', {
    headers: bearer(owner.idToken), data: { title: 'Tarea', ownerUid: other.localId },
  });
  expect(rejected.status()).toBe(400);

  const created = await request.post('/api/tasks', {
    headers: bearer(owner.idToken), data: { title: 'Tarea personal' },
  });
  expect(created.status()).toBe(201);
  const { data: task } = await created.json();
  expect(task.ownerUid).toBe(owner.localId);
  const path = `/api/tasks/${task.id}`;
  const headers = bearer(other.idToken);
  const listed = await request.get('/api/tasks', { headers });
  expect(await listed.json()).toEqual({ data: [] });
  const denied = [
    await request.get(path, { headers }),
    await request.patch(path, { headers, data: { title: 'Otro título', version: task.version } }),
    await request.delete(path, { headers }),
  ];
  for (const response of denied) {
    expect(response.status()).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  }
  const ownerRead = await request.get(path, { headers: bearer(owner.idToken) });
  expect((await ownerRead.json()).data.title).toBe('Tarea personal');
  expect((await request.delete(path, { headers: bearer(owner.idToken) })).status()).toBe(204);
});

test('SRP conserva Location, la validación del PATCH y el DELETE sin cuerpo', async ({ request }) => {
  const owner = await emulatorAuth(request, 'signUp', testEmail('contrato-tareas'), testPassword());
  const headers = bearer(owner.idToken);
  const created = await request.post('/api/tasks', {
    headers, data: { title: '  Preparar revisión  ', priority: 'high' },
  });
  expect(created.status()).toBe(201);
  const { data: task } = await created.json();
  expect(task).toMatchObject({
    ownerUid: owner.localId, title: 'Preparar revisión', description: '', priority: 'high', status: 'pending',
  });
  const path = `/api/tasks/${task.id}`;
  expect(created.headers().location).toBe(path);

  const malformedId = await request.patch('/api/tasks/id-invalido', { headers, data: { status: 'completed', version: task.version } });
  expect(malformedId.status()).toBe(400);
  expect(await malformedId.json()).toMatchObject({ error: { code: 'INVALID_INPUT' } });

  const emptyPatch = await request.patch(path, { headers, data: {} });
  expect(emptyPatch.status()).toBe(400);
  expect(await emptyPatch.json()).toMatchObject({ error: { code: 'INVALID_INPUT' } });

  const patched = await request.patch(path, { headers, data: { status: 'completed', version: task.version } });
  expect(patched.status()).toBe(200);
  const { data: updated } = await patched.json();
  expect(updated).toEqual({ ...task, status: 'completed', version: task.version + 1, updatedAt: expect.any(String) });
  const read = await request.get(path, { headers });
  expect(read.status()).toBe(200);
  expect(await read.json()).toEqual({ data: updated });

  const removed = await request.delete(path, { headers });
  expect(removed.status()).toBe(204);
  expect(await removed.text()).toBe('');
});
