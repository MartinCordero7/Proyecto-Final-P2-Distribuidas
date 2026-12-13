import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { changeRole, emulatorAuth, login, register, testEmail, testPassword } from './fixtures';

const folder = process.env.SECURETASK_CAPTURE_DIR ?? '.local/evidence';

test.use({ viewport: { width: 1920, height: 1080 } });

async function capture(page: Page, name: string) {
  await page.screenshot({ path: `${folder}/${name}.png`, animations: 'disabled', fullPage: true });
}

test('genera evidencias de la ejecución con Auth Emulator', async ({ page, request }) => {
  test.skip(process.env.SECURETASK_CAPTURE !== '1', 'Define SECURETASK_CAPTURE=1 para guardar las evidencias.');
  test.setTimeout(60_000);
  await mkdir(folder, { recursive: true });
  const userEmail = testEmail('demo-usuario');
  const userPassword = testPassword();
  const adminEmail = testEmail('demo-admin');
  const adminPassword = testPassword();
  const admin = await emulatorAuth(request, 'signUp', adminEmail, adminPassword);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Tus tareas.*Tu espacio/ })).toBeVisible();
  await page.getByRole('link', { name: 'Iniciar sesión', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
  await expect(page.getByText('Emulador local')).toBeVisible();
  await capture(page, '01-inicio-sesion');
  await page.goto('/registro');
  await expect(page.getByRole('button', { name: 'Crear cuenta' })).toBeVisible();
  await capture(page, '02-registro');

  await register(page, userEmail, userPassword);
  await expect(page.getByRole('heading', { name: 'Mi panel' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Aún no tienes tareas' })).toBeVisible();
  await capture(page, '03-dashboard-usuario');

  await page.getByRole('link', { name: 'Nueva tarea' }).click();
  await page.getByLabel('Título').fill('Preparar demostración de SecureTask');
  await page.getByLabel('Descripción').fill('Revisar la sesión, los roles y la gestión de tareas.');
  await page.getByLabel('Estado').selectOption('in_progress');
  await page.getByLabel('Prioridad').selectOption('high');
  await capture(page, '04-creacion-tarea');
  await page.getByRole('button', { name: 'Crear tarea' }).click();
  await expect(page.getByText('Preparar demostración de SecureTask')).toBeVisible();
  await capture(page, '05-gestion-tareas');

  await page.getByRole('link', { name: 'Mi perfil' }).click();
  await expect(page.locator('.profile')).toContainText(userEmail);
  await capture(page, '06-perfil-usuario');

  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Acceso denegado' })).toBeVisible();
  await capture(page, '09-acceso-denegado');
  await page.getByRole('link', { name: 'Volver a mi panel' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByText('Sesión cerrada correctamente.')).toBeVisible();
  await capture(page, '10-cierre-sesion');

  await changeRole('grant', admin.localId);
  try {
    await login(page, adminEmail, adminPassword);
    await page.getByRole('link', { name: 'Resumen del sistema' }).click();
    await expect(page.getByText('Usuarios registrados', { exact: true })).toBeVisible();
    await capture(page, '07-dashboard-administrador');
    await page.getByRole('link', { name: 'Ver usuarios' }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await capture(page, '08-gestion-usuarios');
  } finally {
    await changeRole('revoke', admin.localId);
  }

  const uiPort = process.env.FIREBASE_UI_PORT ?? '4001';
  await page.goto(`http://localhost:${uiPort}/auth`);
  await expect(page.getByText('Authentication', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/@example\.test/).first()).toBeVisible();
  await capture(page, '12-firebase-authentication');
});
