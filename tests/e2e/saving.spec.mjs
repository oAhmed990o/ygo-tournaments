import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fresh, tab, addPlayers, names, winAll } from './helpers.mjs';

test('save a copy, open it on a fresh device, standings spreadsheet', async ({ page, browser }, info) => {
  await fresh(page);
  await addPlayers(page, names(6));
  await page.click('[data-a=start]');
  await winAll(page);
  await tab(page, 'tournaments');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-a=saveCopy]')]);
  const file = info.outputPath('save.json');
  await dl.saveAs(file);
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  expect(Object.keys(saved.tournaments)).toHaveLength(1);
  await tab(page, 'standings');
  const [csv] = await Promise.all([page.waitForEvent('download'), page.click('[data-a=saveCSV]')]);
  const csvFile = info.outputPath('s.csv'); await csv.saveAs(csvFile);
  const lines = readFileSync(csvFile, 'utf8').replace(/^\ufeff/, '').trim().split('\n');
  expect(lines[0]).toMatch(/^Rank,Player,Points/);
  expect(lines).toHaveLength(7);

  const other = await (await browser.newContext()).newPage();
  await fresh(other);
  await other.evaluate(() => { window.showOpenFilePicker = undefined; });
  await tab(other, 'tournaments');
  await other.setInputFiles('#openFileInput', file);
  await expect(other.locator('main')).toContainText('Opened save.json');
  await expect(other.locator('.trow')).toHaveCount(2);
  const bad = info.outputPath('bad.json'); writeFileSync(bad, 'hello');
  await other.setInputFiles('#openFileInput', bad);
  await expect(other.locator('main')).toContainText('not a tournament save');
});

test('works offline after the first visit (installed app)', async ({ page, context }) => {
  await fresh(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await addPlayers(page, ['Zed']);
  await context.setOffline(true);
  await page.reload();
  await tab(page, 'players');
  await expect(page.locator('.plist')).toContainText('Zed');
  await context.setOffline(false);
});
