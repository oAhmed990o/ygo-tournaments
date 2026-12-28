import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { fresh, addPlayers, tab } from './helpers.mjs';

const SW = 'dist/sw.js';

test('a newly published version shows "A new version is available" and Reload switches to it', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  const original = readFileSync(SW, 'utf8');
  try {
    writeFileSync(SW, original.replace(/const CACHE = '([^']+)'/, "const CACHE = '$1-new'"));
    await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); });
    await expect(page.locator('.toast.upd')).toContainText('new version');
    const reloaded = page.waitForEvent('load');
    await page.click('[data-a=applyUpdate]');
    await reloaded;
    await expect(page.locator('.toast.upd')).toHaveCount(0);
  } finally {
    writeFileSync(SW, original);
  }
});

test('the Rules tab shows the version', async ({ page }) => {
  await fresh(page);
  await tab(page, 'rules');
  await expect(page.locator('main')).toContainText(/Version \d+\.\d+\.\d+ \(\d+\.\d+\.\d+-/);
});

test('the test version in /next/ keeps its own data, separate from the live app', async ({ page }) => {
  mkdirSync('dist/next', { recursive: true });
  for (const f of ['index.html', 'sw.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png']) copyFileSync('dist/' + f, 'dist/next/' + f);
  try {
    await fresh(page);
    await addPlayers(page, ['Live player']);
    await page.goto('/next/');
    await expect(page.locator('h1')).toContainText('TEST VERSION');
    await tab(page, 'players');
    await expect(page.locator('.plist')).not.toContainText('Live player');
    await addPlayers(page, ['Test player']);
    await page.goto('/');
    await tab(page, 'players');
    await expect(page.locator('.plist')).toContainText('Live player');
    await expect(page.locator('.plist')).not.toContainText('Test player');
  } finally {
    rmSync('dist/next', { recursive: true, force: true });
  }
});
