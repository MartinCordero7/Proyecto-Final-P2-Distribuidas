import { expect, test } from '@playwright/test';
import { bearer, changeRole, emulatorAuth, login, testEmail, testPassword } from './fixtures';

test('CP12 y CP14 USER sin acceso administrativo ni cambio de rol desde el cliente', async ({ page, request }) => {
  const email = testEmail('sin-permisos');
  const password = testPassword();
  const account = await emulatorAuth(request, 'signUp', email, password);
  const headers = { ...bearer(account.idToken), 'X-Role': 'ADMIN' };
  expect((await request.get('/api/admin/users', { headers })).status()).toBe(403);
  expect((await request.get('/api/admin/tasks', { headers })).status()).toBe(403);
  expect((await request.get('/api/admin/stats?role=ADMIN', { headers })).status()).toBe(403);
  expect((await request.post('/api/tasks', { headers, data: { title: 'Tarea', role: 'ADMIN' } })).status()).toBe(400);
  const profile = await request.get('/api/auth/me', { headers });
  expect((await profile.json()).data.role).toBe('USER');

  await login(page, email, password);
  await expect(page.getByRole('heading', { name: 'Mi panel' })).toBeVisible();
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Acceso denegado' })).toBeVisible();
});

test('CP13 ADMIN puede consultar el panel y pierde el acceso al retirar el rol', async ({ page, request }) => {
  const email = testEmail('admin');
  const password = testPassword();
  const account = await emulatorAuth(request, 'signUp', email, password);
  await changeRole('grant', account.localId);
  try {
    await login(page, email, password);
    await page.getByRole('link', { name: 'Resumen del sistema' }).click();
    await expect(page.getByRole('heading', { name: 'Panel administrativo' })).toBeVisible();
    await expect(page.getByText('Usuarios registrados', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Usuarios', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Usuarios registrados' })).toBeVisible();
    await expect(page.getByRole('table')).toBeVisible();
    await page.getByRole('link', { name: 'Tareas del sistema', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Tareas del sistema' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Listado general de tareas' })).toBeVisible();
    const { idToken } = await emulatorAuth(request, 'signInWithPassword', email, password);
    const headers = bearer(idToken);
    expect((await request.get('/api/admin/tasks', { headers })).status()).toBe(200);
    const invalidPage = await request.get('/api/admin/tasks?page=0', { headers });
    expect(invalidPage.status()).toBe(400);
    expect(await invalidPage.json()).toMatchObject({ error: { code: 'INVALID_INPUT' } });
    const lastPage = await request.get('/api/admin/tasks?page=100000', { headers });
    expect(lastPage.status()).toBe(200);
    expect(await lastPage.json()).toEqual({ data: { items: [], hasNext: false } });
    expect((await request.get('/api/admin/users', { headers })).status()).toBe(200);
    await changeRole('revoke', account.localId);
    const retired = await request.get('/api/admin/stats', { headers });
    expect([401, 403]).toContain(retired.status());
    const fresh = await emulatorAuth(request, 'signInWithPassword', email, password);
    const freshAccess = await request.get('/api/admin/stats', { headers: bearer(fresh.idToken) });
    expect(freshAccess.status()).toBe(403);
    console.info('AUTH-CP13 acceso previo HTTP 200; token anterior HTTP ' + retired.status() +
      '; nueva sesión sin claim ADMIN HTTP ' + freshAccess.status() + '.');
  } finally {
    await changeRole('revoke', account.localId);
  }
});
