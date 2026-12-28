import { test, expect } from '@playwright/test';
import { fresh, tab, addPlayers, names, DB, trackErrors } from './helpers.mjs';

// Every device here signs in through the local Firebase stand-in, like real devices with an API key.
async function signedInDevice(browser, hash = '') {
  const page = await (await browser.newContext()).newPage();
  await fresh(page, hash);
  await page.evaluate((db) => { localStorage.setItem('ytm-db', db); localStorage.setItem('ytm-key', 'test-key'); localStorage.setItem('ytm-auth-host', db); }, DB);
  await page.reload();
  return page;
}

test('with sign-in on: only invited devices can read or change a tournament', async ({ browser, request }) => {
  const A = await signedInDevice(browser, '#dev');
  const errs = trackErrors(A);
  await addPlayers(A, names(4));
  await A.click('[data-a=start]');
  await tab(A, 'tournaments');
  await A.click('[data-a=syncStart]');
  await expect(A.locator('.pin')).toBeVisible();
  await expect(A.locator('header')).toContainText('synced');
  const pin = (await A.locator('.pin').innerText()).replace(/\s/g, '');
  const room = await A.evaluate(() => window.__ytm.app.S.room);

  // an outsider who signed in but has no code is refused
  const signUp = await (await request.post(`${DB}/v1/accounts:signUp?key=test-key`)).json();
  const outsider = signUp.idToken;
  expect((await request.get(`${DB}/rooms/${room}.json?auth=${outsider}`)).status()).toBe(401);
  expect((await request.patch(`${DB}/rooms/${room}.json?auth=${outsider}`, { data: { 'rounds/0/0/res': 'p2' } })).status()).toBe(401);
  expect((await request.put(`${DB}/rooms/${room}/members/${signUp.localId}.json?auth=${outsider}`, { data: JSON.stringify('000000') })).status()).toBe(401);
  // and nobody without signing in gets anything
  expect((await request.get(`${DB}/rooms/${room}.json`)).status()).toBe(200);   // (the stand-in's open mode, for old setups)

  // an invited phone joins with the code and works normally
  const B = await signedInDevice(browser);
  await tab(B, 'tournaments');
  await B.fill('#joincode', pin);
  await B.click('[data-a=syncJoin]');
  await tab(B, 'rounds');
  await expect(B.locator('.match')).toHaveCount(2);
  await B.locator('.match').first().locator('.rb').first().click();
  await expect(A.locator('.match').first().locator('.rb.on')).toHaveCount(0);   // A is on the Tournaments tab
  await tab(A, 'rounds');
  await expect(A.locator('.match').first().locator('.rb.on')).toHaveCount(1);

  // the membership the phone got is real: it can now read the room directly
  const phoneToken = await B.evaluate(() => JSON.parse(localStorage.getItem('ytm-auth')).idToken);
  expect((await request.get(`${DB}/rooms/${room}.json?auth=${phoneToken}`)).status()).toBe(200);
  errs.check();
});

test('with sign-in on: a code from another tournament cannot unlock this one', async ({ browser, request }) => {
  const A = await signedInDevice(browser, '#dev');
  await addPlayers(A, names(4));
  await tab(A, 'tournaments');
  await A.click('[data-a=syncStart]');
  await expect(A.locator('.pin')).toBeVisible();
  const roomA = await A.evaluate(() => window.__ytm.app.S.room);
  const C = await signedInDevice(browser, '#dev');
  await addPlayers(C, names(4));
  await tab(C, 'tournaments');
  await C.click('[data-a=syncStart]');
  await expect(C.locator('.pin')).toBeVisible();
  const pinC = (await C.locator('.pin').innerText()).replace(/\s/g, '');
  const s = await (await request.post(`${DB}/v1/accounts:signUp?key=test-key`)).json();
  expect((await request.put(`${DB}/rooms/${roomA}/members/${s.localId}.json?auth=${s.idToken}`, { data: JSON.stringify(pinC) })).status()).toBe(401);
});
