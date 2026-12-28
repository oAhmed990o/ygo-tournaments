import { expect } from '@playwright/test';

export const DB = 'http://127.0.0.1:47910';

// Every test device talks to the local Firebase stand-in, never to the real database built into the app.
export async function fresh(page, hash = '') {
  await page.goto('/' + hash);
  await page.evaluate((db) => { localStorage.clear(); indexedDB.deleteDatabase('ytm-tm'); localStorage.setItem('ytm-db', db); localStorage.setItem('ytm-auth-host', db); }, DB);
  await page.goto('/' + hash);
}
export async function tab(page, name) { await page.click(`[data-a=tab][data-v=${name}]`); }
export async function addPlayers(page, names) {
  await tab(page, 'players');
  for (const n of names) { await page.fill('#pname', n); await page.press('#pname', 'Enter'); }
}
export const names = (n) => Array.from({ length: n }, (_, i) => 'Player ' + String(i + 1).padStart(2, '0'));
// Report every unfinished match of the current round as a win for the first player.
export async function winAll(page) {
  const rows = page.locator('.match:not(.bye)');
  const n = await rows.count();
  for (let i = 0; i < n; i++) {
    const r = rows.nth(i);
    if (await r.locator('.rb.on').count() === 0) await r.locator('.rb').first().click();
  }
}
export function trackErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return { check: () => expect(errors, 'no page errors').toEqual([]) };
}
export const seconds = (t) => { const [m, s] = t.replace('+', '').replace('-', '').split(':').map(Number); return m * 60 + s; };
