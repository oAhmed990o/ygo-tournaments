// Error monitoring: when something breaks, keep a note on this device (shown in developer mode)
// and, when live sync is set up, send a short report to the database's "errors" list.
// Reports contain the error message, where in the code it happened, the app version and the browser,
// never tournament data or player names.
import { BUILD, app } from './state.js';
import { syncDb } from './sync.js';
import { fb, apiKey } from './fb.js';

const LOCAL = 'ytm-errors', KEEP = 20, MAX_SENT = 5;
let sent = 0;
const seen = new Set();

export function recentErrors() {
  try { return JSON.parse(localStorage.getItem(LOCAL) || '[]'); } catch { return []; }
}
export function clearErrors() { try { localStorage.removeItem(LOCAL); } catch {} }

export function report(err, kind = 'error') {
  const message = String((err && err.message) || err || 'Unknown error').slice(0, 400);
  const stack = String((err && err.stack) || '').split('\n').slice(0, 6).join('\n').slice(0, 1500);
  const entry = { message, stack, kind, version: BUILD, at: Date.now(), page: location.pathname.slice(0, 100), browser: navigator.userAgent.slice(0, 200) };
  try { const l = recentErrors(); l.unshift(entry); localStorage.setItem(LOCAL, JSON.stringify(l.slice(0, KEEP))); } catch {}
  const key = message + '|' + stack.split('\n')[1];
  if (seen.has(key) || sent >= MAX_SENT || !syncDb() || !apiKey()) return;   // once per error, a few per visit, only with sign-in
  seen.add(key); sent++;
  fb('POST', '/errors', { ...entry, at: { '.sv': 'timestamp' } }).catch(() => {});
}

export function startMonitoring() {
  addEventListener('error', (e) => report(e.error || e.message, 'error'));
  addEventListener('unhandledrejection', (e) => report(e.reason, 'promise'));
}

// for the developer card
export function errorsCard() {
  if (!app.devMode) return '';
  const l = recentErrors();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<div class="card"><h2>Recent errors on this device (${l.length})</h2>
    ${l.length ? `<ul class="errs">${l.map((e) => `<li><b>${esc(e.message)}</b><small>${new Date(e.at).toLocaleString()} · v${esc(e.version)} · ${esc(e.kind)}</small><pre>${esc(e.stack)}</pre></li>`).join('')}</ul>
    <div class="row"><button class="btn sm" data-a="clearErrors">Clear</button></div>` : '<p class="muted" style="margin:0">None. Errors are also sent to the database\u2019s <b>errors</b> list when live sync with sign-in is set up.</p>'}</div>`;
}
