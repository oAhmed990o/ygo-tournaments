import { test, expect } from '@playwright/test';
import { fresh, tab, addPlayers, winAll } from './helpers.mjs';

// Latin text allowed inside Arabic screens: player names, game abbreviations and technical names.
const NAMES = ['Ahmed', 'Karim', 'Seif', 'Mahrous', 'Hazem', 'Fares', 'Zyad', 'Yusuf', 'Omar'];
const ALLOWED = /^(OMW%?|OOMW%?|ΣL²:?|L²|AABBBCCCDDD|Enter|QR|csv|\.csv|×N|[WLXB](\s[WLXB\-])*|[WLXB\-](\s[WLXB\-])*|v?\d[\w.\-]*|https?:\S+)$/;

async function untranslated(page) {
  return page.evaluate(({ names, allowed }) => {
    const re = new RegExp(allowed);
    const out = [];
    const w = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (n.parentElement.closest('pre, textarea, svg, [data-noi18n]')) continue;
      let t = n.nodeValue;
      for (const nm of names) t = t.split(nm).join(' ');
      const latin = t.match(/[A-Za-z][A-Za-z.%²:\-]*[A-Za-z%²]?/g) || [];
      for (const w0 of latin) { const word = w0.replace(/[.:\-]+$/, ''); if (word.length > 1 && !re.test(word)) out.push(n.nodeValue.trim()); }
    }
    return [...new Set(out)];
  }, { names: NAMES, allowed: ALLOWED.source });
}

test('Arabic: every screen is translated and laid out right-to-left', async ({ page }) => {
  await page.clock.install();
  await fresh(page);
  await page.evaluate(() => localStorage.setItem('ytm-lang', 'ar'));
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');
  const seen = [];
  const check = async (where) => { for (const t of await untranslated(page)) seen.push(`${where}: ${t}`); };
  await check('players (empty)');
  await addPlayers(page, NAMES);
  await check('players');
  for (const v of ['tournaments', 'rounds', 'standings', 'cut', 'rules']) { await tab(page, v); await check(v + ' (before start)'); }
  await tab(page, 'players');
  await page.click('[data-a=start]');
  await check('round 1');
  await page.click('[data-a=tStart]');
  await page.clock.runFor(60000);
  await page.locator('.match').nth(1).locator('.sq').click();
  await page.clock.runFor(30000);
  await check('round 1 running');
  await page.click('[data-a=dropAsk]'); await check('drop dialog'); await page.click('[data-a=close]');
  await page.click('[data-a=tSkip]'); await check('break');
  for (let r = 0; r < 4; r++) { await winAll(page); if (r < 3) await page.click('[data-a=next]'); }
  await check('last round');
  await tab(page, 'standings'); await check('standings');
  await tab(page, 'cut'); await page.click('[data-a=startCut]'); await check('top cut');
  for (let i = 0; i < 3; i++) { const o = page.locator('.bm:not(:has(.win)) .bp[data-v=p1]'); if (await o.count()) await o.first().click(); }
  await check('champion');
  await tab(page, 'tournaments'); await check('tournaments');
  await page.click('[data-a=backup]'); await check('backup dialog'); await page.click('[data-a=close]');
  expect(seen, 'English left in the Arabic screens').toEqual([]);
});

test('switching language in the Display card', async ({ page }) => {
  await fresh(page);
  await tab(page, 'tournaments');
  await page.locator('[data-a=setLang][data-v=ar]').click();
  await expect(page.locator('h1')).toContainText('مدير بطولات');
  expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');
  await page.reload();
  await expect(page.locator('nav')).toContainText('اللاعبون');
  await tab(page, 'tournaments');
  await page.locator('[data-a=setLang][data-v=en]').click();
  await expect(page.locator('h1')).toContainText('Yugioh Tournament Manager');
  expect(await page.evaluate(() => document.documentElement.dir)).toBe('ltr');
});
