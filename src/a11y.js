// Accessibility: keyboard use, screen-reader labels, the "reduce effects" setting, and undo.
import { app, ui } from './state.js';
import { languageButtons } from './i18n.js';

// ---------- Reduce effects ----------
// The retro look (blurred background, grain, scanlines, blinking) can be switched off. Devices that ask for less motion
// or more contrast start with it off.
const FX = 'ytm-fx';
const prefersPlain = () => !!(window.matchMedia && (matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(prefers-contrast: more)').matches));
export const plainMode = () => { try { const v = localStorage.getItem(FX); return v ? v === 'plain' : prefersPlain(); } catch { return prefersPlain(); } };
export function applyFx() { document.documentElement.classList.toggle('plain', plainMode()); }
export function toggleFx() { try { localStorage.setItem(FX, plainMode() ? 'retro' : 'plain'); } catch {} applyFx(); }
export function displayCard() {
  const plain = plainMode();
  return `<div class="card"><h2>Display</h2>
    <p class="muted" style="margin-top:0">The retro screen look (grain, scanlines, blinking, blurred background) can be turned off for easier reading.</p>
    <button class="btn" data-a="toggleFx" aria-pressed="${plain}">${plain ? 'Turn retro effects back on' : 'Reduce effects (plain, sharper screen)'}</button>
    <p class="muted" style="margin-bottom:6px">Language</p><div class="row">${languageButtons()}</div></div>`;
}

// ---------- After every redraw: roles, labels and focus ----------
let lastModal = null;
export function enhance(root) {
  // clickable things that are not real buttons become reachable with Tab and usable with Enter/Space
  root.querySelectorAll('[data-a]:not(button):not(a):not(input):not(h1)').forEach((el) => { el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0'); });
  root.querySelectorAll('nav [data-a=tab]').forEach((b) => { if (b.classList.contains('on')) b.setAttribute('aria-current', 'page'); });
  root.querySelectorAll('.rb, .sq, .btn.opt, .bp').forEach((b) => b.setAttribute('aria-pressed', String(b.classList.contains('on') || b.classList.contains('win'))));
  root.querySelectorAll('[title]:not([aria-label])').forEach((el) => { if (!el.textContent.trim() || el.classList.contains('sq')) el.setAttribute('aria-label', el.getAttribute('title')); });
  root.querySelectorAll('input:not([aria-label]), textarea:not([aria-label])').forEach((el) => { const p = el.getAttribute('placeholder'); if (p) el.setAttribute('aria-label', p); });
  root.querySelectorAll('.toast').forEach((t) => { t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); });
  const m = root.querySelector('.modal');
  if (m) {
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    const h = m.querySelector('h2'); if (h) { h.id = 'mtitle'; m.setAttribute('aria-labelledby', 'mtitle'); }
    if (lastModal !== ui.modal) { const f = m.querySelector('button, input, textarea, [tabindex]'); if (f) /** @type {HTMLElement} */ (f).focus(); }
  }
  lastModal = ui.modal || null;
}

// Enter and Space press role="button" elements; Escape closes a dialog or the big clock.
export function keyboard(e, act) {
  const t = /** @type {HTMLElement} */ (e.target);
  if ((e.key === 'Enter' || e.key === ' ') && t.getAttribute && t.getAttribute('role') === 'button') { e.preventDefault(); t.click(); return; }
  if (e.key === 'Escape') { if (ui.modal) act('close'); else if (ui.big) act('tBigOff'); }
}

// ---------- Undo ----------
// Actions that remove or replace something can be undone for a few seconds.
export const UNDOABLE = {
  rm: 'Player removed', drop: 'Drop changed', confirmDel: 'Tournament deleted', forget: 'Saved player removed',
  next: 'Next round paired', repair: 'Round re-paired', draftClear: 'Pairings cleared', startCut: 'Top cut started',
  tReset: 'Round clock reset', restartReset: 'Tournament restarted', syncStop: 'Stopped sharing',
};
const stack = [];
export function snapshot() { return JSON.stringify({ DB: app.DB, tab: ui.tab, round: ui.round }); }
export function remember(label, before) {
  if (before === snapshot()) return;   // nothing changed
  stack.push({ label, before }); if (stack.length > 10) stack.shift();
  ui.undo = label; clearTimeout(ui.undoT); ui.undoT = setTimeout(() => { ui.undo = null; document.dispatchEvent(new Event('ytm-redraw')); }, 8000);
}
export function undo() {
  const last = stack.pop(); if (!last) return null;
  ui.undo = null;
  return JSON.parse(last.before);
}
export const undoBar = () => (ui.undo ? `<div class="toast undo">${ui.undo}. <button class="btn sm pri" data-a="undo">Undo</button></div>` : '');
