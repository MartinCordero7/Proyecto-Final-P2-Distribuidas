import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { changeAdminRole } from '../../backend/src/admin-role';

export const emulatorUrl = process.env.SECURETASK_TEST_AUTH_URL ??
  `http://localhost:${process.env.FIREBASE_AUTH_PORT ?? '9199'}`;
export const testPassword = () => randomBytes(18).toString('base64url') + 'aA9!';
export const testEmail = (label: string) => `${label}-${randomBytes(4).toString('hex')}@example.test`;

export async function emulatorAuth(api: APIRequestContext, action: 'signUp' | 'signInWithPassword', email: string, password: string) {
  const result = await api.post(`${emulatorUrl}/identitytoolkit.googleapis.com/v1/accounts:${action}?key=demo-securetask-key`, {
    data: { email, password, returnSecureToken: true },
  });
  expect(result.status()).toBe(200);
  return await result.json() as { idToken: string; localId: string };
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export function emulatorAdmin() {
  const emulator = new URL(emulatorUrl);
  if (emulator.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(emulator.hostname)) {
    throw new Error('Las pruebas de rol requieren Firebase Auth Emulator local.');
  }
  process.env.FIREBASE_AUTH_EMULATOR_HOST = emulator.host;
  const name = 'securetask-e2e';
  const app = getApps().find((instance) => instance.name === name) ??
    initializeApp({ projectId: 'demo-securetask' }, name);
  return getAuth(app);
}

export async function changeRole(action: 'grant' | 'revoke', uid: string) {
  expect(await changeAdminRole(emulatorAdmin(), action, `uid:${uid}`)).toBe(action === 'grant' ? 'granted' : 'revoked');
}

export async function login(page: Page, email: string, password: string) {
  await page.goto('/ingresar');
  await expect(page.getByText('Emulador local')).toBeVisible();
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
}

export async function register(page: Page, email: string, password: string) {
  await page.goto('/registro');
  await expect(page.getByText('Emulador local')).toBeVisible();
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByLabel('Confirmar contraseña').fill(password);
  await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
}
