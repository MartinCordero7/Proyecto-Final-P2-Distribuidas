import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

if (existsSync('.env')) loadEnvFile();

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL: process.env.APP_ORIGIN ?? 'http://localhost:18084',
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
