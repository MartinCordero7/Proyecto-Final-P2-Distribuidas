import { expect, test } from '@playwright/test';
import { bearer, emulatorAdmin, emulatorAuth, emulatorUrl, login, register, testEmail, testPassword } from './fixtures';

test('CP01 registro con correo y rol USER', async ({ page }) => {
  const email = testEmail('registro');
  await register(page, email, testPassword());
  await expect(page.getByRole('heading', { name: 'Mi panel' })).toBeVisible();
  await expect(page.locator('.account-header')).toContainText(email);
  await expect(page.locator('.account-header')).toContainText('USER');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mi panel' })).toBeVisible();
});

test('CP02 inicio de sesión con credenciales válidas', async ({ page, request }) => {
  const email = testEmail('sesion');
  const password = testPassword();
  await emulatorAuth(request, 'signUp', email, password);
  await login(page, email, password);
  await expect(page.getByRole('heading', { name: 'Mi panel' })).toBeVisible();
});

test('CP03 contraseña incorrecta', async ({ page, request }) => {
  const email = testEmail('incorrecta');
  await emulatorAuth(request, 'signUp', email, testPassword());
  await login(page, email, testPassword());
  await expect(page.getByRole('alert')).toHaveText('El correo o la contraseña no son correctos.');
  await expect(page).toHaveURL(/\/ingresar$/);
});

test('CP04 / AUTH-CP12 cierra la sesión local sin revocar un token emitido', async ({ page, request }) => {
  const email = testEmail('salida');
  const password = testPassword();
  await register(page, email, password);
  const { idToken } = await emulatorAuth(request, 'signInWithPassword', email, password);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/ingresar$/);
  await expect(page.getByText('Sesión cerrada correctamente.')).toBeVisible();
  await page.goto('/panel/tareas');
  await expect(page).toHaveURL(/\/ingresar$/);
  expect((await request.get('/api/tasks', { headers: bearer(idToken) })).status()).toBe(200);
});

test('CP05 acceso privado anónimo', async ({ page }) => {
  await page.goto('/panel/perfil');
  await expect(page).toHaveURL(/\/ingresar$/);
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
});

test('CP06, CP07 / AUTH-CP04 a CP06 rechaza sesión ausente, cabecera malformada y token inválido', async ({ request }) => {
  for (const headers of [{}, { Authorization: 'Bearer' }, bearer('token-invalido')]) {
    const response = await request.get('/api/tasks', { headers });
    expect(response.status()).toBe(401);
    expect(response.headers()['www-authenticate']).toBe('Bearer');
    expect(await response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
  }
});

test('AUTH-CP17 rechaza el token emitido de una cuenta sintética deshabilitada', async ({ request }) => {
  const { idToken, localId } = await emulatorAuth(request, 'signUp', testEmail('deshabilitada'), testPassword());
  const headers = bearer(idToken);
  expect((await request.get('/api/tasks', { headers })).status()).toBe(200);
  const admin = emulatorAdmin();
  await admin.updateUser(localId, { disabled: true });
  try {
    const response = await request.get('/api/tasks', { headers });
    expect(response.status()).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
  } finally {
    await admin.updateUser(localId, { disabled: false });
  }
});

test('recuperación solicitada mediante Firebase Emulator', async ({ page, request }) => {
  const email = testEmail('recuperacion');
  await emulatorAuth(request, 'signUp', email, testPassword());
  await page.goto('/recuperar');
  await expect(page.getByText('Emulador local')).toBeVisible();
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByRole('button', { name: 'Enviar enlace' }).click();
  await expect(page.getByRole('status')).toContainText('recibirás un correo');
  const response = await request.get(`${emulatorUrl}/emulator/v1/projects/demo-securetask/oobCodes`);
  expect(response.ok()).toBe(true);
  const { oobCodes } = await response.json();
  expect(oobCodes.some((code: { email: string; requestType: string }) =>
    code.email === email && code.requestType === 'PASSWORD_RESET')).toBe(true);
});
