// Languages: English (the source) and Arabic, with right-to-left layout.
//
// The screens are written in English. After each redraw, translate() walks the visible text and the
// placeholder/title/label attributes and swaps every English string for its Arabic version from
// locales/ar.js: exact text first, then patterns for text with numbers or names inside.
// This keeps every screen in one place and lets a missing translation fall back to English.
import { words, patterns } from './locales/ar.js';

const KEY = 'ytm-lang';
export const LANGS = { en: 'English', ar: 'العربية' };
let current = (() => {
  try { const v = localStorage.getItem(KEY); if (v && LANGS[v]) return v; } catch {}
  return /^ar\b/i.test(navigator.language || '') ? 'ar' : 'en';
})();
export const lang = () => current;
export const isRTL = () => current === 'ar';
/** Locale for dates and times; digits stay 0–9 in both languages. */
export const locale = () => (current === 'ar' ? 'ar-EG-u-nu-latn' : undefined);

export function setLang(l) { current = LANGS[l] ? l : 'en'; try { localStorage.setItem(KEY, current); } catch {} applyLang(); }
export function applyLang() {
  document.documentElement.lang = current;
  document.documentElement.dir = isRTL() ? 'rtl' : 'ltr';
}

/** The text in the current language (English text stays as it is when no translation exists). */
export function tr(text) {
  if (current === 'en' || !text) return text;
  if (Object.prototype.hasOwnProperty.call(words, text)) return words[text];
  for (const [re, out] of patterns) {
    const m = text.match(re);
    if (!m) continue;
    if (typeof out === 'function') return out(m);
    return /** @type {string} */ (out).replace(/\{t\$(\d)\}/g, (_, i) => tr(m[i])).replace(/\$(\d)/g, (_, i) => m[i] ?? '');
  }
  return text;
}

const ATTRS = ['placeholder', 'title', 'aria-label'];
/** Translates all text and labels inside root (after a redraw). */
export function translate(root) {
  if (current === 'en' || !root) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && n.parentElement.closest('pre, textarea, script, style, [data-noi18n]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  while (w.nextNode()) nodes.push(w.currentNode);
  for (const n of nodes) {
    const raw = n.nodeValue, t = raw.trim();
    if (!t || !/[A-Za-z]/.test(t)) continue;
    const out = tr(t);
    if (out !== t) n.nodeValue = raw.replace(t, out);
  }
  root.querySelectorAll('[placeholder], [title], [aria-label]').forEach((el) => {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v || !/[A-Za-z]/.test(v)) continue;
      const k = '@' + v;
      if (Object.prototype.hasOwnProperty.call(words, k)) el.setAttribute(a, words[k]);
      else { const o = tr(v); if (o !== v) el.setAttribute(a, o); }
    }
  });
}

/** For the Display card. */
export function languageButtons() {
  return Object.entries(LANGS).map(([k, l]) => `<button class="btn ${current === k ? 'pri' : ''}" data-a="setLang" data-v="${k}" aria-pressed="${current === k}" data-noi18n>${l}</button>`).join('');
}
