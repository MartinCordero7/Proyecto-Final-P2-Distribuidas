import { defineConfig } from '@playwright/test';
import { inspectLab, labAuth, labOrigin, labProject } from './scripts/test-target.mjs';

if (process.env.APP_ORIGIN !== labOrigin || process.env.SECURETASK_TEST_AUTH_URL !== labAuth) {
  throw new Error('Playwright requiere las URLs explícitas del laboratorio. Consulta docs/pruebas.md.');
}
inspectLab(labProject);

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL: labOrigin,
    browserName: 'chromium',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
    viewport: { width: 1440, height: 960 },
    screenshot: 'off',
    trace: 'off',
    video: 'off',
  },
  workers: 1,
  reporter: 'list',
  forbidOnly: Boolean(process.env.CI),
});
