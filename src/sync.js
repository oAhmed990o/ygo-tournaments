// Live sync between devices through a Firebase Realtime Database, and developer mode.
import qrcode from 'qrcode-generator';
import { app, now, rosterAdd, ui } from './state.js';
import { esc, hhmm, save, tName } from './storage.js';
import { render } from './views.js';
import { applyOps, canon, diff, fromCanon, normalizeTournament } from './sync-diff.js';

// ---------- Live sync: judge's phone <-> laptop, through a free Firebase Realtime Database ----------
// Each synced tournament has a room. Every change is sent to the room, and every device in the room
// gets it within about a second (Firebase "streaming": a connection that stays open and pushes updates).
export const HOSTED = 'https://oahmed990o.github.io/ygo-tournaments/';

export const CID = Math.random().toString(36).slice(2, 10);

export var sync = {room:null, es:null, state:'off', base:null, timer:null, pending:false, applying:false};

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

// What gets synced: the whole tournament except fields that belong to this device only.
const LOCAL_ONLY = ['room'];
export const syncable = (t) => { const c = { ...t }; LOCAL_ONLY.forEach((k) => delete c[k]); return canon(c); };
// sync.base is our copy of what the server has for this room (in Firebase's shape). Changes are
// diff(base, current); it is kept on the device so changes made offline survive a reload.
const baseKey = (room) => 'ytm-base-' + room;
function setBase(b){ sync.base = b; try { if (sync.room) localStorage.setItem(baseKey(sync.room), JSON.stringify(b)); } catch(e){} }
function loadBase(room){ try { const j = localStorage.getItem(baseKey(room)); return j ? JSON.parse(j) : null; } catch(e){ return null; } }
const stripMeta = (o) => { if (o && typeof o === 'object'){ delete o._m; delete o.ping; } return o; };

export function syncEnsure(){   // keep a live connection to the room of the open tournament
  const want = syncDb() && app.S.room ? app.S.room : null;
  if (want === sync.room) return;
  if (sync.es){ sync.es.close(); sync.es = null; }
  sync.room = want; sync.base = want ? loadBase(want) : null; sync.state = want ? 'connecting' : 'off';
  if (!want) return;
  measureSkew(want);
  try {
    const es = sync.es = new EventSource(roomUrl(want));
    es.addEventListener('put', e => onRemote(e, want, 'put'));
    es.addEventListener('patch', e => onRemote(e, want, 'patch'));
    es.onopen = () => { sync.state = 'live'; paintSync(); };
    es.onerror = () => { sync.state = navigator.onLine === false ? 'offline' : 'connecting'; paintSync(); };
    es.addEventListener('cancel', () => { sync.state = 'denied'; paintSync(); });
  } catch(e){ sync.state = 'offline'; }
}

export async function measureSkew(room){   // ask the server for its time once, so clocks match across devices
  try { const t0 = Date.now(), r = await fetch(roomUrl(room, '/ping/' + CID), {method:'PUT', body:'{".sv":"timestamp"}'}), t1 = Date.now();
    const v = await r.json(); if (typeof v === 'number') app.skew = Math.round(v - (t0 + t1) / 2); } catch(e){}
}

function replaceOpen(t){   // swap the open tournament for t, keeping the screen in a sensible place
  const before = app.S.rounds.length, oldId = app.S.id;
  if (t.id !== oldId) delete app.DB.tournaments[oldId];
  app.DB.tournaments[t.id] = t; app.DB.current = t.id; app.S = t;
  if (app.S.rounds.length !== before){ ui.round = Math.max(0, app.S.rounds.length - 1); ui.draft = null; }
  if (app.S.started && ui.tab === 'players' && !before) ui.tab = 'rounds';
  sync.applying = true; save(); sync.applying = false; render();
}

export function onRemote(e, room, kind){
  if (room !== sync.room) return;
  let m; try { m = JSON.parse(e.data); } catch(_){ return; }
  sync.state = 'live';
  if (!m || typeof m.path !== 'string') return;
  if (m.path === '/'){
    if (kind === 'put'){   // the full room: on connect, and after reconnecting
      const data = stripMeta(m.data);
      if (!data || !data.id){ pushFull(); paintSync(); return; }   // empty room: send ours
      const mine = sync.base ? diff(sync.base, syncable(app.S)) : {};   // changes made here that the server hasn't got yet
      const t = normalizeTournament(fromCanon(data)); t.room = room;
      applyOps(t, mine); normalizeTournament(t);
      setBase(canon(data));
      replaceOpen(t);
      if (Object.keys(mine).length) syncPush();
      paintSync(); return;
    }
    m.path = '';   // a patch at the top: its keys are paths
  }
  if (/^\/(ping|_m)(\/|$)/.test(m.path)) return;   // clock checks and change labels are not tournament data
  const pre = m.path.replace(/^\//, '');
  const ops = {};
  if (kind === 'patch') for (const [k, v] of Object.entries(m.data || {})) ops[pre ? pre + '/' + k : k] = v;
  else ops[pre] = m.data;
  const fromMe = ops['_m/by'] === CID || (ops._m && ops._m.by === CID);
  for (const k of Object.keys(ops)) if (/^(_m|ping)(\/|$)/.test(k)) delete ops[k];
  if (!sync.base) sync.base = {};
  applyOps(sync.base, ops, true); setBase(sync.base);
  if (fromMe || !Object.keys(ops).length) { paintSync(); return; }   // our own change coming back
  const t = app.S; applyOps(t, ops); normalizeTournament(t);
  replaceOpen(t);
}

export function syncQueue(){   // called on every save: send what changed here
  if (!sync.room || sync.applying || app.S.room !== sync.room) return;
  if (!sync.base){ sync.pending = true; return; }   // wait until we know what the server has
  if (!Object.keys(diff(sync.base, syncable(app.S))).length) return;
  clearTimeout(sync.timer); sync.timer = setTimeout(() => syncPush(), 120);
}

async function send(method, url, body){
  const r = await fetch(url, {method, body:JSON.stringify(body)});
  if (!r.ok) throw r.status;
}
async function pushFull(){   // a new room: send the whole tournament once
  const room = sync.room; if (!room) return;
  const full = syncable(app.S);
  try { await send('PUT', roomUrl(room), {...full, _m:{by:CID, at:{'.sv':'timestamp'}}}); setBase(full); sync.pending = false; }
  catch(e){ sync.pending = true; sync.state = (e === 401 || e === 403) ? 'denied' : 'offline'; }
  paintSync();
}
export async function syncPush(){
  clearTimeout(sync.timer); sync.timer = null;
  const room = sync.room; if (!room || app.S.room !== room) return;
  if (!sync.base) return pushFull();
  const ops = diff(sync.base, syncable(app.S));
  if (!Object.keys(ops).length){ sync.pending = false; paintSync(); return; }
  try {
    await send('PATCH', roomUrl(room), {...ops, '_m/by':CID, '_m/at':{'.sv':'timestamp'}});
    if (sync.room === room){ applyOps(sync.base, ops, true); setBase(sync.base); }
    sync.pending = false; if (sync.state !== 'live' && sync.es && sync.es.readyState === 1) sync.state = 'live';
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
    const r = await fetch(roomUrl(code)); if (!r.ok) throw r.status; const raw = await r.json(); const t = raw && fromCanon(raw);
    if (!t || !t.id || !Array.isArray(t.players)) { ui.syncMsg = 'No shared tournament with that code.'; ui.syncErr = true; return; }
    delete t._m; delete t.ping; normalizeTournament(t); t.room = code;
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
