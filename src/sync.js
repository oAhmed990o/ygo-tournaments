// Live sync between devices through a Firebase Realtime Database, and developer mode.
import qrcode from 'qrcode-generator';
import { app, now, rosterAdd, ui } from './state.js';
import { esc, hhmm, save, tName } from './storage.js';
import { render } from './views.js';

// ---------- Live sync: judge's phone <-> laptop, through a free Firebase Realtime Database ----------
// Each synced tournament has a room. Every change is sent to the room, and every device in the room
// gets it within about a second (Firebase "streaming": a connection that stays open and pushes updates).
export const HOSTED = 'https://oahmed990o.github.io/ygo-tournaments/';

export const CID = Math.random().toString(36).slice(2, 10);

export var sync = {room:null, es:null, state:'off', lastJSON:'', timer:null, pending:false, applying:false};

// The organizer's database, built in so any device can join with a short code. Can be changed in developer mode.
export const DEFAULT_DB = '';

// The database address is kept in its own place on each device, so opening files, restoring backups or
// switching tournaments never drops it. Only "Save" in developer mode (a deliberate change) replaces it.
export const savedDb = () => { try { return localStorage.getItem('ytm-db') || ''; } catch(e){ return ''; } };

export function setDbAddr(v){ app.DB.sync = {db:v}; try { localStorage.setItem('ytm-db', v); } catch(e){} }

export const syncDb = () => ((app.DB.sync && app.DB.sync.db) || savedDb() || DEFAULT_DB).replace(/\/+$/, '');

export const PIN_TTL = 30 * 60000;

export const roomUrl = (r, sub = '') => `${syncDb()}/rooms/${r}${sub}.json`;

export const inClaude = /claude|anthropic/.test(location.hostname);

export const content = t => { const c = {...t}; delete c.rev; delete c.by; delete c.updated; return JSON.stringify(c); };

export function syncEnsure(){   // keep a live connection to the room of the open tournament
  const want = syncDb() && app.S.room ? app.S.room : null;
  if (want === sync.room) return;
  if (sync.es){ sync.es.close(); sync.es = null; }
  sync.room = want; sync.lastJSON = want ? content(app.S) : ''; sync.state = want ? 'connecting' : 'off';
  if (!want) return;
  measureSkew(want);
  try {
    const es = sync.es = new EventSource(roomUrl(want));
    es.addEventListener('put', e => onRemote(e, want));
    es.addEventListener('patch', e => onRemote(e, want));
    es.onopen = () => { sync.state = 'live'; paintSync(); if (sync.pending) syncPush(true); };
    es.onerror = () => { sync.state = navigator.onLine === false ? 'offline' : 'connecting'; paintSync(); };
    es.addEventListener('cancel', () => { sync.state = 'denied'; paintSync(); });
  } catch(e){ sync.state = 'offline'; }
}

export async function measureSkew(room){   // ask the server for its time once, so clocks match across devices
  try { const t0 = Date.now(), r = await fetch(roomUrl(room, '/ping/' + CID), {method:'PUT', body:'{".sv":"timestamp"}'}), t1 = Date.now();
    const v = await r.json(); if (typeof v === 'number') app.skew = Math.round(v - (t0 + t1) / 2); } catch(e){}
}

export function onRemote(e, room){
  if (room !== sync.room) return;
  let m; try { m = JSON.parse(e.data); } catch(_){ return; }
  sync.state = 'live';
  if (!m || m.path !== '/') return;            // small writes inside the room (clock checks) are not tournament changes
  const t = m.data;
  if (!t || !t.id || !Array.isArray(t.players)){ syncPush(true); paintSync(); return; }   // empty room: send ours
  if (t.by === CID && t.rev === app.S.rev){ sync.lastJSON = content(app.S); paintSync(); return; } // our own change coming back
  if ((t.rev || 0) < (app.S.rev || 0)){ syncPush(true); return; }   // we have newer changes (made while offline)
  delete t.ping; t.room = room; t.players = t.players || []; t.rounds = t.rounds || []; t.warnings = t.warnings || {}; t.settings = t.settings || {};
  t.rounds = t.rounds.map(rd => rd || []);
  const before = app.S.rounds.length, oldId = app.S.id;
  if (t.id !== oldId) delete app.DB.tournaments[oldId];
  app.DB.tournaments[t.id] = t; app.DB.current = t.id; app.S = t;
  if (app.S.rounds.length !== before){ ui.round = Math.max(0, app.S.rounds.length - 1); ui.draft = null; }
  if (app.S.started && ui.tab === 'players' && !before) ui.tab = 'rounds';
  sync.lastJSON = content(app.S);
  sync.applying = true; save(); sync.applying = false; render();
}

export function syncQueue(){   // called on every save: send the tournament if it changed here
  if (!sync.room || sync.applying || app.S.room !== sync.room) return;
  if (content(app.S) === sync.lastJSON) return;
  app.S.rev = now(); app.S.by = CID;
  clearTimeout(sync.timer); sync.timer = setTimeout(() => syncPush(), 120);
}

export async function syncPush(force){
  clearTimeout(sync.timer); sync.timer = null;
  const room = sync.room; if (!room || app.S.room !== room) return;
  const j = content(app.S); if (!force && j === sync.lastJSON) return;
  if (force && !app.S.rev){ app.S.rev = now(); app.S.by = CID; }
  try {
    const r = await fetch(roomUrl(room), {method:'PUT', body:JSON.stringify(app.S)});
    if (!r.ok) throw r.status;
    sync.lastJSON = j; sync.pending = false; if (sync.state !== 'live' && sync.es && sync.es.readyState === 1) sync.state = 'live';
  } catch(e){ sync.pending = true; sync.state = (e === 401 || e === 403) ? 'denied' : 'offline'; }
  paintSync();
}

export function syncChip(){
  if (!app.S.room) return '<span id="syncchip"></span>';
  const [c, l] = !syncDb() ? ['bad','Live sync: no database'] : ({live:[sync.pending?'':'ok', sync.pending ? '◉ LIVE · sending…' : '◉ LIVE · synced'], connecting:['','◉ LIVE · connecting…'], offline:['bad','◉ LIVE · offline, will catch up'], denied:['bad','◉ LIVE · blocked: check Firebase rules'], off:['','◉ LIVE']})[sync.state] || ['', '◉ LIVE'];
  return `<span id="syncchip" class="saved live ${c}" data-a="tab" data-v="tournaments" title="Live sync room ${esc(app.S.room)}">${l}</span>`;
}

export function paintSync(){ const el = document.getElementById('syncchip'); if (el) el.outerHTML = syncChip(); const c = document.getElementById('syncstate'); if (c) c.textContent = syncStateText(); }

export const syncStateText = () => ({live: sync.pending ? 'Connected · sending…' : 'Connected · everything is in sync', connecting:'Connecting…', offline:'No connection · changes are kept and sent when it comes back', denied:'The database refused access · check the rules (step 3)', off:'Not connected'})[sync.state] || '';

export const joinLink = () => ((/^https:$/.test(location.protocol) && !inClaude) ? location.origin + location.pathname : HOSTED) + '#join=' + app.S.room + '&db=' + encodeURIComponent(syncDb());

export function qrSvg(text){ try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag(5, 3); } catch(e){ return ''; } }

export const RULES = '{\n  "rules": {\n    ".read": false,\n    ".write": false,\n    "rooms": {\n      "$room": {\n        ".read": "$room.length >= 12",\n        ".write": "$room.length >= 12"\n      }\n    },\n    "codes": {\n      "$code": {\n        ".read": "$code.length == 6",\n        ".write": "$code.length == 6"\n      }\n    }\n  }\n}';

export function setDev(on){ app.devMode = on; try { localStorage.setItem('ytm-dev', on ? '1' : '0'); } catch(e){} toast(on ? 'Developer mode on' : 'Developer mode off'); }

export function toast(msg){ ui.toast = msg; clearTimeout(ui.toastT); ui.toastT = setTimeout(() => { ui.toast = ''; render(); }, 2500); }

export function viewSync(){
  const db = syncDb(), msg = ui.syncMsg ? `<p class="${ui.syncErr?'err':'muted'}" style="margin-bottom:0">${esc(ui.syncMsg)}</p>` : '';
  if (inClaude) return app.devMode ? `<div class="card"><h2>Live sync · phone ↔ laptop</h2><p class="muted" style="margin:0">Live sync works in the hosted app (${esc(HOSTED)}) and the installed Ubuntu/Windows app, not inside Claude.</p></div>` : '';
  const joinBox = `<div class="row" style="margin-top:10px"><input type="text" id="joincode" inputmode="numeric" autocomplete="off" placeholder="6-digit code" maxlength="80" style="flex:1;min-width:160px;font-size:20px;letter-spacing:3px"><button class="btn pri" data-a="syncJoin">Join</button></div>`;
  if (!app.S.room && !app.devMode) return db ? `<div class="card"><h2>Join a live tournament</h2>
    <p class="muted" style="margin-top:0">Type the 6-digit code shown on the organizer's screen.</p>${joinBox}${msg}</div>` : '';
  if (app.devMode && (!db || ui.syncSetup)) return `<div class="card"><h2>Live sync · phone ↔ laptop</h2>
    <p class="muted" style="margin-top:0">Lets a judge use the app on a phone while a laptop shows it on a projector: results, table pauses and the round clock appear on both within a second. It uses a free Firebase database that you create once (about 5 minutes, Google account needed):</p>
    <ol class="steps">
      <li>Open <b>console.firebase.google.com</b> → <b>Create a project</b> (any name, Google Analytics off).</li>
      <li>In the left menu: <b>Build → Realtime Database → Create database</b>. Location: <b>Belgium (europe-west1)</b>. Choose <b>Start in locked mode</b>.</li>
      <li>Open the <b>Rules</b> tab, replace everything with the rules below, and press <b>Publish</b>.<pre class="rules">${esc(RULES)}</pre><button class="btn sm" data-a="copyRules">Copy rules</button></li>
      <li>Open the <b>Data</b> tab, copy the address at the top (it starts with https:// and ends with firebasedatabase.app) and paste it here:</li>
    </ol>
    <div class="row"><input type="text" id="fbdb" placeholder="https://your-project-default-rtdb.europe-west1.firebasedatabase.app" value="${esc(db)}" style="flex:1;min-width:240px"><button class="btn pri" data-a="syncSetDb">Save</button>${db ? '<button class="btn" data-a="syncSetupOff">Cancel</button>' : ''}</div>
    ${ui.syncMsg ? `<p class="${ui.syncErr?'err':'muted'}" style="margin-bottom:0">${esc(ui.syncMsg)}</p>` : ''}
    <p class="muted" style="margin-bottom:0">Set this up on <b>one</b> device. Other devices get it automatically when they join with the QR code.</p></div>`;
  if (!app.S.room) return `<div class="card"><h2>Live sync · phone ↔ laptop</h2>
    <p class="muted" style="margin-top:0">Share <b>${esc(tName(app.S))}</b> live with other devices, or join a tournament another device is sharing.</p>
    <div class="row"><button class="btn pri" data-a="syncStart">Share this tournament live</button></div>
    ${joinBox}${msg}<p class="muted" style="margin-bottom:0;font-size:12px">Database: ${esc(db.replace(/^https?:\/\//,''))}${app.devMode ? ' · <a href="#" data-a="syncSetupOn">change</a>' : ''}</p></div>`;
  const live = app.S.pin && now() - (app.S.pinAt || 0) < PIN_TTL;
  const pinTxt = live ? app.S.pin.slice(0,3) + ' ' + app.S.pin.slice(3) : null;
  return `<div class="card"><h2>Live sync · phone ↔ laptop</h2>
    <div class="syncbox"><div class="qr">${qrSvg(joinLink())}</div><div>
      <p style="margin-top:0"><b>${esc(tName(app.S))}</b> is shared live. <span class="muted" id="syncstate">${syncStateText()}</span></p>
      ${live ? `<p class="muted" style="margin-bottom:4px">On the other device, open the app, go to <b>Tournaments</b> and type this code (or scan the QR code with the camera):</p>
        <div class="pin">${pinTxt}</div><p class="muted" style="margin-top:4px;font-size:12px">Works until ${hhmm((app.S.pinAt||0) + PIN_TTL)} · devices that already joined stay connected</p>`
        : `<p class="muted">The join code has expired. Devices that already joined stay connected. Make a new code to add another device, or scan the QR code.</p>`}
      <div class="row"><button class="btn ${live?'':'pri'}" data-a="pinNew">${live ? 'New code' : 'Make a join code'}</button><button class="btn" data-a="copyLink">Copy join link</button><button class="btn danger" data-a="syncStop">Stop sharing on this device</button></div>
      ${msg}</div></div></div>`;
}

export async function newPin(){   // a short code that points to this tournament's room for 30 minutes
  const room = app.S.room; if (!room) return;
  for (let i = 0; i < 6; i++){
    const a = new Uint32Array(1); crypto.getRandomValues(a); const pin = String(a[0] % 1000000).padStart(6, '0');
    try {
      const old = await (await fetch(`${syncDb()}/codes/${pin}.json`)).json();
      if (old && old.room !== room && now() - (old.at || 0) < PIN_TTL) continue;   // taken by another tournament right now
      const r = await fetch(`${syncDb()}/codes/${pin}.json`, {method:'PUT', body:JSON.stringify({room, at:{'.sv':'timestamp'}})});
      if (!r.ok) throw r.status;
      const v = await r.json(); app.S.pin = pin; app.S.pinAt = typeof v.at === 'number' ? v.at : now(); ui.syncMsg = ''; ui.syncErr = false; save(); return;
    } catch(e){ ui.syncMsg = e === 401 || e === 403 ? 'The database refused the join code. Add the "codes" part to the Firebase rules (developer mode shows them).' : 'Could not make a join code. Check the internet connection.'; ui.syncErr = true; return; }
  }
}

export async function joinRoom(code, db){
  code = (code || '').trim();
  const digits = code.replace(/\D/g, '');
  if (digits.length === 6 && code.replace(/[\s-]/g, '').length === 6){   // short code: look up which room it points to
    if (!syncDb()){ ui.syncMsg = 'Live sync is not set up in this copy of the app.'; ui.syncErr = true; return; }
    try {
      const v = await (await fetch(`${syncDb()}/codes/${digits}.json`)).json();
      if (!v || !v.room){ ui.syncMsg = 'No tournament with that code. Check the numbers.'; ui.syncErr = true; return; }
      if (Date.now() + app.skew - (v.at || 0) > PIN_TTL){ ui.syncMsg = 'That code has expired. Ask for a new one (the “New code” button).'; ui.syncErr = true; return; }
      code = v.room;
    } catch(e){ ui.syncMsg = 'Could not reach the database. Check the internet connection.'; ui.syncErr = true; return; }
  } const m = code.match(/join=([a-z0-9]+)/i); if (m) code = m[1];
  const dm = (db || '').match(/^(https:\/\/[a-z0-9.-]+\.(firebasedatabase\.app|firebaseio\.com)|http:\/\/(127\.0\.0\.1|localhost):\d+)$/i); if (dm && !(app.DB.sync && app.DB.sync.db) && !savedDb()) setDbAddr(dm[0]);
  if (!/^[a-z0-9]{12,}$/i.test(code)){ ui.syncMsg = 'That is not a join code.'; ui.syncErr = true; return; }
  if (!syncDb()){ ui.syncMsg = 'Set up the database first, or open the join link from the other device.'; ui.syncErr = true; return; }
  try {
    const r = await fetch(roomUrl(code)); if (!r.ok) throw r.status; const t = await r.json();
    if (!t || !t.id || !Array.isArray(t.players)) { ui.syncMsg = 'No shared tournament with that code.'; ui.syncErr = true; return; }
    delete t.ping; t.room = code; t.rounds = (t.rounds || []).map(rd => rd || []); t.warnings = t.warnings || {}; t.settings = t.settings || {};
    Object.values(app.DB.tournaments).forEach(x => { if (x.room === code && x.id !== t.id) delete app.DB.tournaments[x.id]; });
    app.DB.tournaments[t.id] = t; app.DB.current = t.id; app.S = t; ui.draft = null;
    t.players.forEach(p => rosterAdd(p.name));
    ui.round = Math.max(0, app.S.rounds.length - 1); ui.tab = app.S.started ? 'rounds' : 'players';
    ui.syncMsg = ''; ui.syncErr = false; sync.applying = true; save(); sync.applying = false;
  } catch(e){ ui.syncMsg = 'Could not reach the database. Check the internet connection.'; ui.syncErr = true; }
}

export function joinFromHash(){
  const h = location.hash; if (!/join=/.test(h)) return null;
  const q = new URLSearchParams(h.slice(1)); history.replaceState(null, '', location.pathname + location.search);
  return joinRoom(q.get('join'), q.get('db')).then(render);
}
