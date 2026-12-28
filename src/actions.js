// What every button does, plus the click/keyboard listeners and the full-page redraw.
import { app, fresh, newId, norm, now, rosterAdd, rosterList, ui, undoRedo, useDB } from './state.js';
import { setLang } from './i18n.js';
import { draftFrom, newDraft, playedMap, render, standingsCSV } from './views.js';
import { activeCount, canLink, cutTarget, download, flushNow, linkHandle, save, stamp, store, totalRounds } from './storage.js';
import { cutRounds, key, pairRound, standings } from './engine.js';
import { CID, RULES, pushFull, sync, syncEnsure, joinLink, joinRoom, newPin, roomUrl, setDbAddr, setDev } from './sync.js';
import { fb, setApiKey, token } from './fb.js';
import { clearErrors } from './monitor.js';
import { toggleFx, undo } from './a11y.js';
import { T_ROUND, advance, beep, clk, leftOf, tpFold } from './timer.js';

// ---------- Actions ----------
export function addPlayer(){
  const el = /** @type {HTMLInputElement} */ (document.getElementById('pname')); if (!el) return;
  let v = el.value.trim().replace(/\s+/g,' ');
  if (!v) return;
  v = app.DB.roster.find(r => norm(r) === norm(v)) || v;
  if (app.S.players.some(p => p.name.toLowerCase() === v.toLowerCase())){ ui.err = 'That name is already in the list.'; render(); return; }
  app.S.players.push({id:app.S.nextId++, name:v, dropped:false, rand:Math.random()}); rosterAdd(v); ui.filter = '';
  ui.err = ''; app.S.updated = Date.now(); save(); render(); document.getElementById('pname').focus();
}

export function pairNext(){
  const {matches, warning} = pairRound(app.S);
  app.S.rounds.push(matches);
  if (warning) app.S.warnings[app.S.rounds.length-1] = warning;
  ui.round = app.S.rounds.length-1;
}

export const actions = {
  tab: d => { ui.tab = d.v; ui.err = ''; },
  add: addPlayer,
  rm: d => { app.S.players = app.S.players.filter(p => p.id !== +d.id); },
  drop: d => {
    const p = app.S.players.find(p => p.id === +d.id); p.dropped = !p.dropped;
    // dropping in the middle of a round forfeits that match: the opponent wins
    const rd = app.S.rounds[app.S.rounds.length-1]; if (!rd) return;
    const m = rd.find(m => m.p2 != null && (m.p1 === p.id || m.p2 === p.id));
    if (!m) return;
    if (p.dropped && m.res == null){ m.res = m.p1 === p.id ? 'p2' : 'p1'; m.forfeit = p.id; }
    else if (!p.dropped && m.forfeit === p.id){ m.res = null; delete m.forfeit; }
  },
  start: () => {
    if (app.S.players.length < 4) return;
    app.S.settings.rounds = totalRounds(); app.S.settings.cut = cutTarget();
    app.S.started = true; app.S.rounds = []; app.S.warnings = {}; ui.draft = null; if (!app.S.settings.manual) pairNext(); ui.tab = 'rounds';
  },
  round: d => { ui.round = +d.v; },
  setRes: d => { const m = app.S.rounds[+d.r][+d.m]; m.res = m.res === d.v ? null : d.v;
    const t = app.S.timer, r = t && t.round === +d.r && t.tp && t.tp[+d.m];   // a finished match stops its table pause
    if (m.res != null && r && (r.since || r.held)){ if (r.since) r.acc += now() - r.since; r.since = null; r.held = false; } },
  next: () => { if (activeCount() < 2){ return; } if (app.S.settings.manual) ui.draft = newDraft(); else pairNext(); },
  repair: () => {
    if (!app.S.settings.manual) return;   // re-pairing is a test-mode tool
    const idx = app.S.rounds.length-1, rd = app.S.rounds.pop();
    if (app.S.settings.manual){ app.S.redo = rd; app.S.redoWarn = app.S.warnings[idx]; delete app.S.warnings[idx]; ui.draft = draftFrom(rd); }
    else { delete app.S.warnings[idx]; pairNext(); }
  },
  restartAsk: () => { ui.modal = 'restart'; },
  dropAsk: () => { ui.modal = 'drop'; },
  clearErrors: () => { clearErrors(); },
  toggleFx: () => { toggleFx(); },
  setLang: d => { setLang(d.v); },
  undo: () => {   // put back the data from before the last removing action
    const s = undo(); if (!s) return;
    useDB(s.DB); ui.tab = s.tab; ui.round = s.round; ui.modal = null;
  },
  applyUpdate: () => { const w = ui.update; ui.update = null; ui.updating = true; flushNow(); if (w) w.postMessage('SKIP_WAITING'); },
  laterUpdate: () => { ui.update = null; },
  titleTap: () => { const t = Date.now(); app.taps = app.taps.filter(x => t - x < 3000); app.taps.push(t); if (app.taps.length >= 5){ app.taps = []; setDev(!app.devMode); } },
  syncSetupOn: () => { ui.syncSetup = true; ui.syncMsg = ''; },
  syncSetupOff: () => { ui.syncSetup = false; ui.syncMsg = ''; },
  syncSetDb: () => {
    const v = (/** @type {HTMLInputElement} */ (document.getElementById('fbdb')).value || '').trim().replace(/\/+$/, '');
    const k = (/** @type {HTMLInputElement} */ (document.getElementById('fbkey')).value || '').trim();
    if (!/^https:\/\/[a-z0-9.-]+\.(firebasedatabase\.app|firebaseio\.com)$/i.test(v) && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(v)){ ui.syncMsg = 'Paste the database address: it starts with https:// and ends with firebasedatabase.app'; ui.syncErr = true; return; }
    if (k && !/^[\w-]{10,}$/.test(k)){ ui.syncMsg = 'That Web API key looks wrong. Copy it again from Project settings → General.'; ui.syncErr = true; return; }
    setDbAddr(v); setApiKey(k); ui.syncMsg = 'Checking the database…'; ui.syncErr = false;
    return token().then(() => fb('GET', '/codes/000000'))
      .then(() => { ui.syncSetup = false; ui.syncMsg = k ? 'Database ready, with sign-in.' : 'Database ready.'; save(); })
      .catch(e => { ui.syncMsg = e === 'signin' ? 'Could not sign in. Check the Web API key and that Anonymous sign-in is enabled (step 3).' : e === 401 || e === 403 ? 'The database refused access. Check that you published the rules (step 4).' : 'Could not reach that database. Check the address and your internet.'; ui.syncErr = true; });
  },
  copyRules: () => { try { navigator.clipboard.writeText(RULES); ui.syncMsg = 'Rules copied.'; ui.syncErr = false; } catch(e){} },
  pinNew: () => newPin(),
  syncStart: () => {   // create the room first, then connect to it, then make a join code
    const r = new Uint8Array(12); crypto.getRandomValues(r);
    const room = app.S.room = Array.from(r, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
    ui.syncMsg = ''; sync.hold = room;
    return pushFull(room).finally(() => { sync.hold = null; syncEnsure(); }).then(newPin);
  },
  syncStop: () => { delete app.S.room; delete app.S.pin; delete app.S.pinAt; ui.syncMsg = 'This device stopped sharing. Other devices keep their copy.'; ui.syncErr = false; },
  syncJoin: () => joinRoom(/** @type {HTMLInputElement} */ (document.getElementById('joincode')).value),
  copyLink: () => { try { navigator.clipboard.writeText(joinLink()); ui.syncMsg = 'Join link copied. Send it on WhatsApp, for example.'; ui.syncErr = false; } catch(e){} },
  tpToggle: d => { const t = clk(), mi = +d.v; if (t.phase !== 'round') return;
    const r = t.tp[mi] = t.tp[mi] || {acc:0, since:null, held:false};
    if (r.since || r.held){ if (r.since) r.acc += now() - r.since; r.since = null; r.held = false; }
    else if (t.running) r.since = now(); else r.held = true; },
  tpClear: d => { const t = clk(); delete t.tp[+d.v]; if (t.done) delete t.done[+d.v]; },
  tStart: () => { const t = clk(); beep(0); t.phase = 'round'; t.running = true; t.end = now() + T_ROUND(); t.done = {}; t.tp = {}; },
  tPause: () => { const t = clk(); t.left = leftOf(t); t.running = false; tpFold(t, now()); },
  tResume: () => { const t = clk(); beep(0); t.end = now() + t.left; t.running = true; Object.values(t.tp).forEach(r => { if (r.held){ r.held = false; r.since = now(); } }); },
  tAdj: d => { const t = clk(), ms = +d.v * 1000; if (t.running) t.end += ms; else t.left = Math.max(0, t.left + ms); },
  tSkip: () => { const t = clk(); if (!t.running){ t.end = now() + t.left; t.running = true; } t.end = now(); advance(); },
  tReset: () => { const t = clk(); Object.assign(t, {phase:'idle', running:false, end:0, left:T_ROUND(), roundEnd:0, done:{}, tp:{}}); },
  tBig: () => { ui.big = true; try { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); } catch(e){} },
  tBigOff: () => { ui.big = false; try { document.fullscreenElement && document.exitFullscreen(); } catch(e){} },
  linkFile: () => window.showSaveFilePicker({suggestedName:'yugioh-tournaments.json', types:[{description:'Tournament save', accept:{'application/json':['.json']}}]})
      .then(h => linkHandle(h, false)).then(() => { ui.fileMsg = 'Linked. Every change is now written to ' + store.fileName + '.'; }).catch(() => {}),
  reconnect: () => store.file.requestPermission({mode:'readwrite'}).then(p => p === 'granted' ? linkHandle(store.file, true) : null).catch(() => {}),
  openFile: () => {
    if (canLink() && typeof window.showOpenFilePicker === 'function')   // Chrome / Edge: open it and keep saving into it
      return window.showOpenFilePicker({types:[{description:'Tournament save', accept:{'application/json':['.json']}}]})
        .then(([h]) => linkHandle(h, true)).then(() => { ui.fileMsg = 'Opened ' + store.fileName + '. Its tournaments were added, and changes are saved back into it.'; ui.tab = 'tournaments'; }).catch(() => {});
    document.getElementById('openFileInput').click();
  },
  saveCopy: () => { download('yugioh-tournaments-' + stamp() + '.json', JSON.stringify(app.DB, null, 1), 'application/json'); ui.fileMsg = 'A copy was downloaded. If nothing appeared, use “Copy as text”.'; },
  saveCSV: () => download((app.S.name || 'standings').replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-') + '-' + stamp() + '.csv', '\ufeff' + standingsCSV(), 'text/csv'),
  addSaved: d => { if (!app.S.started && !app.S.players.some(p => norm(p.name) === norm(d.n))) app.S.players.push({id:app.S.nextId++, name:d.n, dropped:false, rand:Math.random()}); ui.err = ''; },
  addAllSaved: () => {
    if (app.S.started) return; const f = norm(ui.filter || ''), inT = new Set(app.S.players.map(p => norm(p.name)));
    rosterList().forEach(r => { if (!inT.has(norm(r.name)) && (!f || norm(r.name).includes(f))) app.S.players.push({id:app.S.nextId++, name:r.name, dropped:false, rand:Math.random()}); });
    ui.filter = ''; ui.err = '';
  },
  forgetAsk: d => { ui.modal = 'forget'; ui.modalId = d.n; },
  forget: () => { app.DB.roster = app.DB.roster.filter(r => norm(r) !== norm(ui.modalId)); ui.modal = null; ui.modalId = null; },
  restartCopy: () => {
    const t = fresh();
    t.name = app.S.name ? app.S.name + ' (again)' : '';
    t.players = app.S.players.map(p => ({id:p.id, name:p.name, dropped:false, rand:Math.random()}));
    t.nextId = app.S.nextId; t.settings = {...app.S.settings};
    app.DB.tournaments[t.id] = t; app.DB.current = t.id; app.S = t;
    ui.modal = null; ui.draft = null; ui.round = 0; ui.tab = 'players';
  },
  restartReset: () => {
    app.S.rounds = []; app.S.cut = null; app.S.started = false; app.S.warnings = {};
    app.S.players.forEach(p => { p.dropped = false; p.rand = Math.random(); });
    ui.modal = null; ui.draft = null; ui.round = 0; ui.tab = 'players';
  },
  pick: d => { ui.modal = 'pick'; ui.pickKey = d.k; },
  pickSet: d => {
    const [kind, id] = ui.pickKey.split(':'), v = d.v === '' ? null : +d.v;
    if (kind === 'd'){ if (id === 'bye') ui.draft.bye = v; else { const [i,sd] = id.split('-').map(Number); ui.draft.pairs[i][sd] = v; } }
    else { app.S.settings[id] = v ?? 0; if (id === 'roundMin' && app.S.timer && app.S.timer.phase === 'idle') app.S.timer.left = T_ROUND(); }
    ui.modal = null; ui.pickKey = null;
  },
  draftAuto: () => { const {matches} = pairRound(app.S); ui.draft = draftFrom(matches); },
  draftClear: () => { ui.draft = newDraft(); },
  draftCancel: () => {
    ui.draft = null;
    if (app.S.redo){ undoRedo(app.S); ui.round = app.S.rounds.length-1; return; }
    if (!app.S.rounds.length){ app.S.started = false; ui.tab = 'players'; }
  },
  draftOk: () => {
    const d = ui.draft; if (!d) return;
    const played = playedMap(), idx = app.S.rounds.length;
    const ms = d.pairs.map(([a,b]) => ({p1:a, p2:b, res:null}));
    if (d.bye != null) ms.push({p1:d.bye, p2:null, res:'p1'});
    if (d.pairs.some(([a,b]) => played.has(key(a,b)))) app.S.warnings[idx] = 'These manual pairings include a rematch.';
    if (app.S.redo){   // editing a finished round: keep the results of tables that did not change
      const flip = {p1:'p2', p2:'p1', dl:'dl'};
      ms.forEach(m => { if (m.p2 == null) return;
        const o = app.S.redo.find(x => x.p2 != null && x.forfeit == null && x.res != null && ((x.p1===m.p1&&x.p2===m.p2) || (x.p1===m.p2&&x.p2===m.p1)));
        if (o) m.res = o.p1 === m.p1 ? o.res : flip[o.res]; });
      delete app.S.redo; delete app.S.redoWarn;
    }
    app.S.rounds.push(ms); ui.round = idx; ui.draft = null;
  },
  startCut: () => {
    const n = cutTarget();
    app.S.cut = {seeds: standings(app.S).filter(r => !r.dropped).slice(0, n).map(r => r.id), results:{}};
  },
  cutRes: d => {
    const r = +d.r, i = +d.i, k = r+'-'+i, rounds = cutRounds(app.S), m = rounds[r][i];
    if (m.p1 == null || m.p2 == null) return;
    const had = app.S.cut.results[k];
    for (const x in app.S.cut.results) if (+x.split('-')[0] > r) delete app.S.cut.results[x];   // later rounds depend on this one
    if (had === d.v) delete app.S.cut.results[k]; else app.S.cut.results[k] = d.v;
  },
  backup: () => { ui.backup = JSON.stringify({app:'yugioh-tournament-manager', version:2, tournaments:app.DB.tournaments, roster:app.DB.roster}); ui.modal = 'backup'; },
  restore: () => { ui.modal = 'restore'; ui.err = ''; },
  close: () => { ui.modal = null; ui.modalId = null; ui.err = ''; },
  copyBackup: () => { const t = /** @type {HTMLTextAreaElement} */ (document.getElementById('bk')); t.select(); try { navigator.clipboard.writeText(t.value); } catch(e){} },
  newT: () => { ui.draft = null; const t = fresh(); app.DB.tournaments[t.id] = t; app.DB.current = t.id; app.S = t; ui.tab = 'players'; ui.round = 0; ui.err = ''; },
  openT: d => { ui.draft = null; app.S = app.DB.tournaments[d.id]; app.DB.current = app.S.id; ui.round = Math.max(0, app.S.rounds.length-1); ui.tab = app.S.started ? 'rounds' : 'players'; ui.err = ''; },
  delAsk: d => { ui.modal = 'del'; ui.modalId = d.id; },
  confirmDel: () => {
    delete app.DB.tournaments[ui.modalId]; ui.modal = null; ui.modalId = null;
    if (!app.DB.tournaments[app.DB.current]){
      const t = Object.values(app.DB.tournaments).sort((a,b) => b.updated - a.updated)[0] || fresh();
      app.DB.tournaments[t.id] = t; app.DB.current = t.id;
    }
    ui.draft = null; app.S = app.DB.tournaments[app.DB.current]; ui.round = Math.max(0, app.S.rounds.length-1); ui.tab = 'tournaments';
  },
  doRestore: () => {
    try {
      const o = JSON.parse(/** @type {HTMLTextAreaElement} */ (document.getElementById('rs')).value);
      const list = o && o.tournaments && typeof o.tournaments === 'object' ? Object.values(o.tournaments) : [o];
      list.forEach(t => { if (!t || !Array.isArray(t.players) || !Array.isArray(t.rounds)) throw new Error('bad'); });
      list.forEach(t => {
        undoRedo(t); t.id = t.id || newId(); t.name = t.name || ''; t.created = t.created || Date.now(); t.updated = t.updated || Date.now();
        t.settings = t.settings || {rounds:null, cut:null, floor:0}; t.warnings = t.warnings || {};
        t.nextId = t.nextId || (Math.max(0, ...t.players.map(p => p.id)) + 1);
        app.DB.tournaments[t.id] = t; t.players.forEach(p => rosterAdd(p.name));
      });
      if (Array.isArray(o.roster)) o.roster.forEach(n => typeof n === 'string' && n.trim() && rosterAdd(n));
      app.S = app.DB.tournaments[app.DB.current]; ui.modal = null; ui.err = ''; ui.tab = 'tournaments';
    } catch(e){ ui.err = 'That doesn’t look like a valid backup.'; }
  }
};

export const VIEW = new Set(['restartAsk','dropAsk','toggleFx','setLang','applyUpdate','laterUpdate','titleTap','syncSetupOn','syncSetupOff','copyRules','copyLink','tBig','tBigOff','linkFile','reconnect','openFile','saveCopy','saveCSV','forgetAsk','forget','restartCopy','pick','tab','round','close','backup','restore','copyBackup','openT','delAsk','confirmDel','newT','doRestore']);
