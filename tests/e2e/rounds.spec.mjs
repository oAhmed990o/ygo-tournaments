import { test, expect } from '@playwright/test';
import { fresh, tab, addPlayers, winAll, trackErrors } from './helpers.mjs';

async function pickPlayer(page, key, name) {
  await page.click(`[data-k="${key}"]`);
  await page.locator('.btn.opt').filter({ hasText: new RegExp('^' + name + '( ·|$)') }).first().click();
}

test('test mode and re-pairing are developer-only', async ({ page }) => {
  await fresh(page);
  await addPlayers(page, ['A', 'B', 'C', 'D', 'E', 'F']);
  await expect(page.locator('[data-s=manual]')).toHaveCount(0);
  await page.click('[data-a=start]');
  await expect(page.locator('[data-a=repair]')).toHaveCount(0);
  await page.click('[data-a=dropAsk]');
  await page.locator('.btn.opt').first().click();
  await page.click('[data-a=close]');
  await expect(page.locator('[data-a=repair]')).toHaveCount(0);
});

test('test mode: every round paired by hand, picker sorted by points then name', async ({ page }) => {
  const errs = trackErrors(page);
  await fresh(page, '#dev');
  await addPlayers(page, ['Zed', 'amir', 'Bob', 'Carl']);
  await page.check('[data-s=manual]');
  await page.click('[data-a=start]');
  await page.click('[data-k="d:0-0"]');
  const opts = await page.locator('.btn.opt').allInnerTexts();
  expect(opts.slice(1)).toEqual(['amir', 'Bob', 'Carl', 'Zed']);
  await page.click('[data-a=close]');
  await pickPlayer(page, 'd:0-0', 'amir'); await pickPlayer(page, 'd:0-1', 'Bob');
  await pickPlayer(page, 'd:1-0', 'Carl'); await pickPlayer(page, 'd:1-1', 'Zed');
  await page.click('[data-a=draftOk]');
  await winAll(page);   // amir and Carl win
  await page.click('[data-a=next]');
  await page.click('[data-k="d:0-0"]');
  const r2 = await page.locator('.btn.opt').allInnerTexts();
  expect(r2.slice(1)).toEqual(['amir · 3 pts', 'Carl · 3 pts', 'Bob · 0 pts', 'Zed · 0 pts']);
  errs.check();
});

test('dropping mid-round forfeits the match; re-adding undoes it; dropped player stays in standings', async ({ page }) => {
  await fresh(page);
  await addPlayers(page, ['A', 'B', 'C', 'D', 'E', 'F']);
  await page.click('[data-a=start]');
  const first = page.locator('.match:not(.bye)').first();
  const p1 = (await first.locator('.pl').first().innerText()).replace(/\d+ pts/, '').trim();
  await page.click('[data-a=dropAsk]');
  await page.locator('.btn.opt').filter({ hasText: new RegExp('^' + p1 + ' ') }).click();
  await page.click('[data-a=close]');
  await expect(first).toContainText(`${p1} dropped: match forfeited`);
  await expect(first.locator('.rb.on')).toHaveCount(1);
  await page.click('[data-a=dropAsk]');
  await page.locator('.btn.opt').filter({ hasText: new RegExp('^' + p1 + ' ') }).click();
  await page.click('[data-a=close]');
  await expect(first.locator('.rb.on')).toHaveCount(0);
  await page.click('[data-a=dropAsk]');
  await page.locator('.btn.opt').filter({ hasText: new RegExp('^' + p1 + ' ') }).click();
  await page.click('[data-a=close]');
  await winAll(page);
  await page.click('[data-a=next]');
  await expect(page.locator('.match')).toHaveCount(3);   // 5 active: 2 tables + bye
  await tab(page, 'standings');
  await expect(page.locator('main')).toContainText('(dropped)');
});

test('editing a finished round keeps the results of unchanged tables', async ({ page }) => {
  await fresh(page, '#dev');
  await addPlayers(page, ['A', 'B', 'C', 'D', 'E', 'F']);
  await page.check('[data-s=manual]');
  await page.click('[data-a=start]');
  const order = ['A', 'B', 'C', 'D', 'E', 'F'];
  for (let i = 0; i < 3; i++) { await pickPlayer(page, `d:${i}-0`, order[i * 2]); await pickPlayer(page, `d:${i}-1`, order[i * 2 + 1]); }
  await page.click('[data-a=draftOk]');
  await winAll(page);
  await page.click('[data-a=dropAsk]');
  await page.locator('.btn.opt').filter({ hasText: /^F / }).click();
  await page.click('[data-a=close]');
  await page.click('[data-a=repair]');
  await page.click('[data-k="d:bye"]');
  await page.locator('.btn.opt').filter({ hasText: /^E( ·|$)/ }).first().click();
  await page.click('[data-a=draftOk]');
  await expect(page.locator('.match:not(.bye)')).toHaveCount(2);
  await expect(page.locator('.match:not(.bye) .rb.on')).toHaveCount(2);
  await expect(page.locator('.match.bye')).toContainText('E');
});
