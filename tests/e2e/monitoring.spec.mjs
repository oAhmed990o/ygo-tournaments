import { test, expect } from '@playwright/test';
import { fresh, tab, DB } from './helpers.mjs';

test('an error is kept on the device (shown in developer mode) and reported to the database', async ({ page, request }) => {
  await fresh(page, '#dev');
  await page.evaluate((db) => { localStorage.setItem('ytm-db', db); localStorage.setItem('ytm-key', 'test-key'); localStorage.setItem('ytm-auth-host', db); }, DB);
  await page.reload();
  const marker = 'Test failure ' + Date.now();
  await page.evaluate((m) => setTimeout(() => { throw new Error(m); }), marker);
  await tab(page, 'tournaments');
  await expect(page.locator('main')).toContainText(marker);
  await expect.poll(async () => JSON.stringify(await (await request.get(`${DB}/__all/errors.json`)).json())).toContain(marker);
  const stored = Object.values(await (await request.get(`${DB}/__all/errors.json`)).json()).find((e) => e.message === marker);
  expect(stored.version).toMatch(/^\d+\.\d+\.\d+-/);
  expect(JSON.stringify(stored)).not.toContain('Player');   // no tournament data
  await page.click('[data-a=clearErrors]');
  await expect(page.locator('main')).toContainText('Recent errors on this device (0)');
});
