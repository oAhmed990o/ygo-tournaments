import { test, expect } from '@playwright/test';
import { fresh, tab, addPlayers, names, seconds, trackErrors } from './helpers.mjs';

const main = (page) => page.locator('.clock [data-tk=main]');

test('round clock: 50 minutes, pause, break afterwards, per-table pause becomes extra time', async ({ page }) => {
  const errs = trackErrors(page);
  await page.clock.install();
  await fresh(page);
  await addPlayers(page, names(8));
  // round and break length are chosen with the settings, before the start
  await page.click('[data-k="s:breakMin"]');
  await page.locator('.btn.opt').filter({ hasText: 'Break 5 min' }).click();
  await page.click('[data-a=start]');
  await expect(main(page)).toHaveText('50:00');
  await expect(page.locator('.clock [data-k^="s:"]')).toHaveCount(0);   // the clock can't change its length
  await tab(page, 'players');
  await expect(page.locator('[data-k="s:roundMin"]')).toBeDisabled();  // nor can the settings once started
  await tab(page, 'rounds');
  await expect(page.locator('.sq').first()).toBeDisabled();
  await page.click('[data-a=tStart]');
  await page.clock.runFor(61000);
  expect(Math.abs(seconds(await main(page).innerText()) - (50 * 60 - 61))).toBeLessThanOrEqual(1);
  // judge pause on table 2 for two minutes, while the round keeps running
  const t2 = page.locator('.match').nth(1);
  await t2.locator('.sq').click();
  await expect(t2.locator('.sq.on')).toHaveCount(1);
  await page.clock.runFor(120000);
  await t2.locator('.sq').click();
  expect(Math.abs(seconds(await t2.locator('[data-tk=x1]').innerText()) - 120)).toBeLessThanOrEqual(1);
  // pausing the whole round does not add table time
  await page.click('[data-a=tPause]');
  const held = await main(page).innerText();
  await page.clock.runFor(60000);
  await expect(main(page)).toHaveText(held);
  await page.click('[data-a=tResume]');
  // round ends -> break on the same clock, table 2 counts down its extra time
  await page.click('[data-a=tSkip]');
  await expect(page.locator('.clock .ph')).toContainText(/break/i);
  expect(Math.abs(seconds(await t2.locator('[data-tk=x1]').innerText()) - 120)).toBeLessThanOrEqual(2);
  await expect(page.locator('.sq').first()).toBeDisabled();
  await page.clock.runFor(125000);
  await expect(t2.locator('[data-tk=x1]')).toHaveText('TIME');
  await page.clock.runFor(5 * 60000);
  await expect(page.locator('.clock .ph')).toContainText(/break over/i);
  errs.check();
});

test('a reported result locks the table button and stops its pause', async ({ page }) => {
  await page.clock.install();
  await fresh(page);
  await addPlayers(page, names(4));
  await page.click('[data-a=start]');
  await page.click('[data-a=tStart]');
  const t1 = page.locator('.match').first();
  await t1.locator('.sq').click();
  await page.clock.runFor(30000);
  await t1.locator('.rb').first().click();
  await expect(t1.locator('.sq')).toBeDisabled();
  const a = await t1.locator('[data-tk=x0]').innerText();
  await page.clock.runFor(30000);
  await expect(t1.locator('[data-tk=x0]')).toHaveText(a);
});
