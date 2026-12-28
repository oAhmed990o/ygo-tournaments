// Browser tests. Locally you can point CHROME_PATH at an installed Chrome; on GitHub, Playwright's Chromium is used.
import { defineConfig } from '@playwright/test';

const APP_DIR = process.env.APP_DIR || 'dist';   // tests run against the built app
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:47920/',
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : {},
  },
  webServer: [
    { command: `node tests/support/static-server.mjs`, env: { APP_DIR, PORT: '47920' }, url: 'http://127.0.0.1:47920/', reuseExistingServer: !process.env.CI },
    { command: 'node tests/support/mock-firebase.mjs', env: { PORT: '47910' }, url: 'http://127.0.0.1:47910/__reset.json', reuseExistingServer: !process.env.CI },
  ],
});
