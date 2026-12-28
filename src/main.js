// Start-up: load saved data, open the right tournament, draw the screen, connect sync.
import './styles.css';
import { startMonitoring } from './monitor.js';
import { applyLang } from './i18n.js';
import { UNDOABLE, applyFx, keyboard, remember, snapshot } from './a11y.js';
import { app, loadDB, mergeDB, norm, rosterAdd, ui, undoRedo, useDB } from './state.js';
import { boot, flushNow, save } from './storage.js';
import { tick } from './timer.js';
import { cleanupOwned, joinFromHash, sync, syncDb, syncPush } from './sync.js';
import { VIEW, actions, addPlayer } from './actions.js';
import { render } from './views.js';

startMonitoring();
applyFx();
applyLang();
app.skew = 0;
app.DB = loadDB();
Object.values(app.DB.tournaments).forEach(undoRedo);
if (!Array.isArray(app.DB.roster)){ app.DB.roster = []; Object.values(app.DB.tournaments).forEach(t => t.players.forEach(p => rosterAdd(p.name))); }
app.S = app.DB.tournaments[app.DB.current] || Object.values(app.DB.tournaments)[0];
app.DB.current = app.S.id;
ui.tab = app.S.started ? 'rounds' : 'players';
ui.round = Math.max(0, app.S.rounds.length-1);
addEventListener('pagehide', flushNow);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow(); });
app.actx = null;
setInterval(tick, 250);
setInterval(() => { if (sync.pending) syncPush(); }, 4000);
addEventListener('online', () => { if (sync.pending) syncPush(); });
// Developer mode: Live sync setup is hidden from regular users.
// Turn it on or off by tapping the app title 5 times (or by opening the app with #dev at the end of the address).
try { if (app.DB.sync && app.DB.sync.db && !localStorage.getItem('ytm-db')) localStorage.setItem('ytm-db', app.DB.sync.db); } catch(e){}
app.devMode = (() => { try { return localStorage.getItem('ytm-dev') === '1'; } catch(e){ return false; } })();
if (/(^|[#&])dev($|&)/.test(location.hash.slice(1))){ app.devMode = true; try { localStorage.setItem('ytm-dev', '1'); } catch(e){} history.replaceState(null, '', location.pathname + location.search); }
app.taps = [];
document.addEventListener('click', e => {
  const t = /** @type {HTMLElement} */ (/** @type {Element} */ (e.target).closest('[data-a]')); if (!t || !actions[t.dataset.a]) return;
  run(t.dataset.a, t.dataset);
});
// Runs one action: keeps an undo copy for actions that remove or replace something, saves, redraws.
function run(n, data = {}){
  const before = UNDOABLE[n] ? snapshot() : null;
  const r = actions[n](data);
  if (!VIEW.has(n)) app.S.updated = Date.now();
  if (before) remember(UNDOABLE[n], before);
  save(); render();
  if (r && r.then) r.then(() => render());
}
document.addEventListener('ytm-redraw', () => render());
document.addEventListener('change', ev => {
  const e = { target: /** @type {HTMLInputElement} */ (ev.target), key: /** @type {KeyboardEvent} */ (ev).key };
  if (e.target.id === 'openFileInput'){
    const f = e.target.files[0]; if (!f) return;
    f.text().then(txt => { const o = JSON.parse(txt); if (!o || !o.tournaments) throw 0; useDB(mergeDB(app.DB, o)); ui.fileMsg = 'Opened ' + f.name + '. Its tournaments were added.'; ui.tab = 'tournaments'; save(); render(); })
      .catch(() => { ui.fileMsg = 'That file is not a tournament save.'; render(); });
    return;
  }
  if (e.target.id === 'tname'){ app.S.name = e.target.value.trim(); app.S.updated = Date.now(); save(); render(); return; }
  const k = e.target.dataset.s; if (!k) return;
  app.S.settings[k] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; app.S.updated = Date.now(); save(); render();
});
document.addEventListener('input', ev => {
  const e = { target: /** @type {HTMLInputElement} */ (ev.target), key: /** @type {KeyboardEvent} */ (ev).key };
  if (e.target.id !== 'pname') return;
  ui.filter = e.target.value; const f = norm(ui.filter);
  /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.sv')).forEach(el => { el.hidden = !!f && !el.dataset.name.includes(f); });
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && /** @type {HTMLElement} */ (e.target).id === 'pname') return addPlayer();
  keyboard(e, (n) => run(n));
});
save();
render();
boot().then(render).then(joinFromHash).then(() => cleanupOwned()).catch(() => {});

// A handle for the browser tests and for debugging in the console.
window.__ytm = { app, ui, save, render, syncDb, sync };
