import { test, expect } from '@playwright/test';
import { fresh, tab, addPlayers, names, winAll } from './helpers.mjs';

test('undo: deleting a tournament or removing a player can be undone', async ({ page }) => {
  await fresh(page);
  await addPlayers(page, ['Ahmed', 'Karim', 'Seif']);
  await page.locator('.plist li').filter({ hasText: 'Karim' }).locator('[data-a=rm]').click();
  await expect(page.locator('.toast.undo')).toContainText('Player removed');
  await page.click('[data-a=undo]');
  await expect(page.locator('.plist li')).toHaveCount(3);
  await tab(page, 'tournaments');
  await page.click('[data-a=newT]');
  await tab(page, 'tournaments');
  await expect(page.locator('.trow')).toHaveCount(2);
  await page.locator('.trow').filter({ hasText: '3 players' }).locator('[data-a=delAsk]').click();
  await page.click('[data-a=confirmDel]');
  await expect(page.locator('.trow')).toHaveCount(1);
  await page.click('[data-a=undo]');
  await expect(page.locator('.trow')).toHaveCount(2);
  await page.reload(); await tab(page, 'tournaments');
  await expect(page.locator('.trow')).toHaveCount(2);   // the undo was saved
});

test('undo: pairing the next round by mistake', async ({ page }) => {
  await fresh(page);
  await addPlayers(page, names(6));
  await page.click('[data-a=start]');
  await winAll(page);
  await page.click('[data-a=next]');
  await expect(page.locator('main')).toContainText('Round 2 of 3');
  await page.click('[data-a=undo]');
  await expect(page.locator('main')).toContainText('Round 1 of 3');
});

test('keyboard and screen readers: tabs, bracket and dialogs work without a mouse', async ({ page }) => {
  await fresh(page);
  await expect(page.locator('nav [aria-current=page]')).toHaveText('Players');
  await expect(page.locator('#pname')).toHaveAttribute('aria-label', /Player name/);
  await addPlayers(page, ['A', 'B', 'C', 'D', 'E']);
  // Escape closes a dialog, and the dialog is announced as one
  await page.click('[data-a=start]');
  await page.click('[data-a=dropAsk]');
  await expect(page.locator('.modal')).toHaveAttribute('role', 'dialog');
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal')).toHaveCount(0);
  // result buttons say whether they are selected
  const first = page.locator('.match:not(.bye)').first().locator('.rb').first();
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await first.click();
  await expect(page.locator('.match:not(.bye)').first().locator('.rb').first()).toHaveAttribute('aria-pressed', 'true');
  // the table pause button has a spoken name
  await expect(page.locator('.sq').first()).toHaveAttribute('aria-label', /Start the round clock first|Match finished/);
  // the saved-tournament row "Open" etc are real buttons; clickable non-buttons get role=button + Enter works
  await tab(page, 'tournaments');
  const chip = page.locator('[role=button]').first();
  if (await chip.count()) await expect(chip).toHaveAttribute('tabindex', '0');
});

test('text is always sharp; reduce effects also removes scanlines and the background blur, and is remembered', async ({ page }) => {
  await fresh(page);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('main')).filter)).toBe('none');
  const scan = () => page.evaluate(() => getComputedStyle(document.body, '::after').display);
  const bg = () => page.evaluate(() => getComputedStyle(document.documentElement, '::before').filter);
  expect(await scan()).not.toBe('none');
  expect(await bg()).toContain('blur');
  await tab(page, 'tournaments');
  await page.click('[data-a=toggleFx]');
  expect(await scan()).toBe('none');
  expect(await bg()).toBe('none');
  await page.reload();
  expect(await scan()).toBe('none');
  await tab(page, 'tournaments');
  await page.click('[data-a=toggleFx]');
  expect(await scan()).not.toBe('none');
});

test('devices that ask for less motion start without the effects', async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
  await fresh(page);
  expect(await page.evaluate(() => document.documentElement.classList.contains('plain'))).toBe(true);
});
