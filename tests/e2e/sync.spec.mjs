import { test, expect } from '@playwright/test';
import { fresh, tab, addPlayers, names, DB, trackErrors } from './helpers.mjs';

// The database and sign-in key are built into the app, so the organizer only turns on developer mode.
async function setupLaptop(page) {
  await fresh(page, '#dev');
  await tab(page, 'tournaments');
  await expect(page.locator('[data-a=syncStart]')).toBeVisible();
}

test('live sync: share with a 6-digit code, results, table pauses and the clock reach the other device', async ({ browser }) => {
  const A = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errA = trackErrors(A);
  await setupLaptop(A);
  await addPlayers(A, names(4));
  await tab(A, 'tournaments');
  await A.click('[data-a=syncStart]');
  await expect(A.locator('.pin')).toBeVisible();
  const pin = (await A.locator('.pin').innerText()).replace(/\s/g, '');
  expect(pin).toMatch(/^\d{6}$/);
  await expect(A.locator('header')).toContainText('synced');

  const phoneCtx = await browser.newContext({ viewport: { width: 400, height: 800 }, isMobile: true });
  const B = await phoneCtx.newPage();
  const errB = trackErrors(B);
  await fresh(B);
  await B.evaluate((db) => { localStorage.setItem('ytm-db', db); }, DB);
  await B.reload();
  await tab(B, 'tournaments');
  await expect(B.locator('main .card h2').first()).toHaveText('Join a live tournament');
  await expect(B.locator('main')).not.toContainText('Share this tournament');
  await B.fill('#joincode', '000 001');
  await B.click('[data-a=syncJoin]');
  await expect(B.locator('main')).toContainText('No tournament with that code');
  await B.fill('#joincode', pin.slice(0, 3) + ' ' + pin.slice(3));
  await B.click('[data-a=syncJoin]');
  await expect(B.locator('.plist li')).toHaveCount(4);
  await expect(B.locator('header')).toContainText('synced');

  await tab(A, 'players'); await A.click('[data-a=start]');
  await tab(B, 'rounds');
  await expect(B.locator('.match')).toHaveCount(2);
  await B.locator('.match').first().locator('.rb').first().click();
  await expect(A.locator('.match').first().locator('.rb.on')).toHaveCount(1);
  await A.click('[data-a=tStart]');
  await expect(B.locator('[data-a=tPause]')).toBeVisible();
  await B.locator('.match').nth(1).locator('.sq').click();
  await expect(A.locator('.match').nth(1).locator('.sq.on')).toHaveCount(1);
  await B.click('[data-a=tPause]');
  await expect(A.locator('[data-a=tResume]')).toBeVisible();

  // phone loses signal: its change is sent when it comes back
  await phoneCtx.setOffline(true);
  await B.locator('.match').nth(1).locator('.rb').nth(2).click();
  await phoneCtx.setOffline(false);
  await expect(A.locator('.match').nth(1).locator('.rb.on')).toHaveCount(1, { timeout: 15000 });
  errA.check(); errB.check();
});

test('live sync: two devices changing different tables at once both keep their change', async ({ browser }) => {
  const A = await (await browser.newContext()).newPage();
  await setupLaptop(A);
  await addPlayers(A, names(8));
  await A.click('[data-a=start]');
  await tab(A, 'tournaments');
  await A.click('[data-a=syncStart]');
  await expect(A.locator('.pin')).toBeVisible();
  const pin = (await A.locator('.pin').innerText()).replace(/\s/g, '');
  const B = await (await browser.newContext()).newPage();
  await fresh(B);
  await B.evaluate((db) => localStorage.setItem('ytm-db', db), DB);
  await B.reload(); await tab(B, 'tournaments');
  await B.fill('#joincode', pin); await B.click('[data-a=syncJoin]');
  await expect(B.locator('header')).toContainText('synced');
  await tab(A, 'rounds'); await tab(B, 'rounds');
  // click at the same time on different tables
  await Promise.all([
    A.locator('.match').nth(0).locator('.rb').first().click(),
    B.locator('.match').nth(3).locator('.rb').first().click(),
  ]);
  for (const P of [A, B]) {
    await expect(P.locator('.match').nth(0).locator('.rb.on')).toHaveCount(1);
    await expect(P.locator('.match').nth(3).locator('.rb.on')).toHaveCount(1);
  }
  // a reload keeps everything, and nothing is sent twice
  await B.reload(); await tab(B, 'rounds');
  await expect(B.locator('.match .rb.on')).toHaveCount(2);
});

test('developer mode: hidden by default, 5 taps on the title toggles it, the database address stays saved', async ({ page }) => {
  await fresh(page);
  await tab(page, 'tournaments');
  await expect(page.locator('main')).not.toContainText('Live sync');
  for (let i = 0; i < 5; i++) await page.click('h1');
  await expect(page.locator('h1 .dev')).toBeVisible();
  await expect(page.locator('main')).toContainText('Live sync');
  await page.click('[data-a=syncSetupOn]');   // change the database on purpose
  await page.fill('#fbdb', DB); await page.click('[data-a=syncSetDb]');
  await expect(page.locator('[data-a=syncStart]')).toBeVisible();
  await page.evaluate(() => { const { app, save } = window.__ytm; app.DB = { version: 2, current: Object.keys(app.DB.tournaments)[0], tournaments: app.DB.tournaments }; save(); });
  await page.reload();
  expect(await page.evaluate(() => window.__ytm.syncDb())).toBe(DB);
  for (let i = 0; i < 5; i++) await page.click('h1');
  await expect(page.locator('h1 .dev')).toHaveCount(0);
});

test('a brand-new phone uses the built-in database and shows the Join box with no setup', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => localStorage.removeItem('ytm-db'));
  await page.reload();
  expect(await page.evaluate(() => window.__ytm.syncDb())).toMatch(/^https:\/\/ygo-tm-default-rtdb\.europe-west1\.firebasedatabase\.app$/);
  await tab(page, 'tournaments');
  await expect(page.locator('main .card h2').first()).toHaveText('Join a live tournament');
});
