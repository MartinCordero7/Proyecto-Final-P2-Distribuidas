import { expect, test } from '@playwright/test';
import { register, testEmail, testPassword } from './fixtures';

test('EXC-CP17 muestra indisponibilidad temporal sin perder el formulario ni reintentar', async ({ page }) => {
  await register(page, testEmail('excepciones'), testPassword());
  await page.getByRole('link', { name: 'Nueva tarea' }).click();
  await page.getByLabel('Título').fill('Borrador durante una interrupción');
  await page.getByLabel('Descripción').fill('Conservar este texto.');
  let requests = 0;
  await page.route('**/api/tasks', route => {
    if (route.request().method() !== 'POST') return route.continue();
    requests++;
    return route.fulfill({
      status: 503,
      json: { error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'El servicio no está disponible temporalmente.' } },
    });
  });
  await page.getByRole('button', { name: 'Crear tarea' }).click();
  await expect(page.getByRole('alert')).toHaveText('El servicio no está disponible temporalmente. Vuelve a intentarlo.');
  await expect(page.getByLabel('Título')).toHaveValue('Borrador durante una interrupción');
  await expect(page.getByLabel('Descripción')).toHaveValue('Conservar este texto.');
  expect(requests).toBe(1);
});
