import { test, expect } from '@playwright/test';
import { fresh, tab, addPlayers, names, winAll, trackErrors } from './helpers.mjs';

test('full Swiss event with 9 players: 4 rounds, standings, top 4, champion', async ({ page }) => {
  const errs = trackErrors(page);
  await fresh(page);
  await addPlayers(page, names(9));
  await expect(page.locator('.plist li')).toHaveCount(9);
  await page.click('[data-a=start]');
  for (let r = 1; r <= 4; r++) {
    await expect(page.locator('main')).toContainText(`Round ${r} of 4`);
    await expect(page.locator('.match.bye')).toHaveCount(1);
    await winAll(page);
    if (r < 4) await page.click('[data-a=next]');
  }
  await tab(page, 'standings');
  const rows = page.locator('table tr:has(td)');
  await expect(rows).toHaveCount(9);
  const pts = await rows.evaluateAll((trs) => trs.map((tr) => Number(tr.children[2].textContent.trim())));
  expect([...pts].sort((a, b) => b - a)).toEqual(pts);
  await tab(page, 'cut');
  await page.click('[data-a=startCut]');
  for (let i = 0; i < 3; i++) {   // semi-finals then final: the top seed of each match wins
    const open = page.locator('.bm:not(:has(.win)) .bp[data-v=p1]');
    if (await open.count()) await open.first().click();
  }
  await expect(page.locator('.champ')).toContainText('wins the tournament');
  errs.check();
});

test('saved players list: tap to add, filter, same spelling, remove', async ({ page }) => {
  await fresh(page);
  await addPlayers(page, ['Ahmed', 'Karim', 'Seif', 'Mo']);
  await tab(page, 'tournaments');
  await page.click('[data-a=newT]');
  await expect(page.locator('.sv')).toHaveCount(4);
  await page.click('[data-a=addSaved][data-n=Karim]');
  await expect(page.locator('.plist li')).toHaveCount(1);
  await page.locator('#pname').pressSequentially('se');
  await expect(page.locator('.sv:visible')).toHaveCount(1);
  await page.fill('#pname', 'ahmed'); await page.press('#pname', 'Enter');
  await expect(page.locator('.plist li span').last()).toHaveText('Ahmed');
  await page.click('[data-a=forgetAsk][data-n=Mo]'); await page.click('[data-a=forget]');
  await expect(page.locator('main')).toContainText('Saved players (3)');
});

test('everything survives a reload', async ({ page }) => {
  await fresh(page);
  await addPlayers(page, names(6));
  await page.click('[data-a=start]');
  await winAll(page);
  await page.reload();
  await tab(page, 'rounds');
  await expect(page.locator('.match .rb.on')).toHaveCount(3);
});
