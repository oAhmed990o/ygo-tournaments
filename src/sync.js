// Live sync between devices through a Firebase Realtime Database, and developer mode.
import qrcode from 'qrcode-generator';
import { app, now, rosterAdd, ui } from './state.js';
import { esc, hhmm, save, tName } from './storage.js';
import { render } from './views.js';
import { applyOps, canon, diff, fromCanon, normalizeTournament } from './sync-diff.js';
import { apiKey, fb, fbUrl, token, uid } from './fb.js';
import { tr, translate } from './i18n.js';

// ---------- Live sync: judge's phone <-> laptop, through a free Firebase Realtime Database ----------
// Each synced tournament has a room. Every change is sent to the room, and every device in the room
// gets it within about a second (Firebase "streaming": a connection that stays open and pushes updates).
export const HOSTED = 'https://oahmed990o.github.io/ygo-tournaments/';

export const CID = Math.random().toString(36).slice(2, 10);

export var sync = {room:null, es:null, state:'off', base:null, timer:null, pending:false, applying:false, hold:null, skewed:false};

// The organizer's database, built in so any device can join with a short code. Can be changed in developer mode.
export const DEFAULT_DB = 'https://ygo-tm-default-rtdb.europe-west1.firebasedatabase.app';

// The database address is kept in its own place on each device, so opening files, restoring backups or
// switching tournaments never drops it. Only "Save" in developer mode (a deliberate change) replaces it.
export const savedDb = () => { try { return localStorage.getItem('ytm-db') || ''; } catch(e){ return ''; } };

export function setDbAddr(v){ app.DB.sync = {...(app.DB.sync || {}), db:v}; try { localStorage.setItem('ytm-db', v); } catch(e){} }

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
// parts of a room that are not tournament data: change labels, clock checks, who may access it
const META = /^(_m|ping|members|owner)(\/|$)/;
const stripMeta = (o) => { if (o && typeof o === 'object'){ delete o._m; delete o.ping; delete o.members; delete o.owner; } return o; };

export function syncEnsure(){   // keep a live connection to the room of the open tournament
  const want = syncDb() && app.S.room ? app.S.room : null;
  if (want === sync.room || (want && sync.hold === want)) return;   // hold: the room is still being created
  if (sync.es){ sync.es.close(); sync.es = null; }
  sync.room = want; sync.base = want ? loadBase(want) : null; sync.skewed = false; sync.state = want ? 'connecting' : 'off';
  if (!want) return;
  openStream(want);
}
async function openStream(want){
  let url;
  try { url = await fbUrl(`/rooms/${want}`); } catch(e){ sync.state = 'offline'; paintSync(); setTimeout(() => { if (sync.room === want && !sync.es) openStream(want); }, 5000); return; }
  if (sync.room !== want) return;   // switched tournament meanwhile
  try {
    const es = sync.es = new EventSource(url);
    es.addEventListener('put', e => onRemote(e, want, 'put'));
    es.addEventListener('patch', e => onRemote(e, want, 'patch'));
    es.onopen = () => { sync.state = 'live'; paintSync(); };
    es.onerror = () => {
      sync.state = navigator.onLine === false ? 'offline' : 'connecting'; paintSync();
      // a refused or failed connection is not retried by the browser: try again shortly (with a fresh token)
      if (es.readyState === EventSource.CLOSED){ sync.es = null; setTimeout(() => { if (sync.room === want && !sync.es) openStream(want); }, 2000); }
    };
    es.addEventListener('cancel', () => { sync.state = 'denied'; paintSync(); });
    // the sign-in token lasts an hour; when it runs out, get a new one and reconnect
    es.addEventListener('auth_revoked', () => { es.close(); sync.es = null; token(true).then(() => { if (sync.room === want) openStream(want); }).catch(() => {}); });
  } catch(e){ sync.state = 'offline'; }
}

export async function measureSkew(room){   // ask the server for its time once, so clocks match across devices
  try { const t0 = Date.now(), v = await fb('PUT', `/rooms/${room}/ping/${CID}`, {'.sv':'timestamp'}), t1 = Date.now();
    if (typeof v === 'number') app.skew = Math.round(v - (t0 + t1) / 2); } catch(e){}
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
      if (!sync.skewed){ sync.skewed = true; measureSkew(room); }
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
  if (META.test(m.path.replace(/^\//, ''))) return;   // clock checks, change labels and members are not tournament data
  const pre = m.path.replace(/^\//, '');
  const ops = {};
  if (kind === 'patch') for (const [k, v] of Object.entries(m.data || {})) ops[pre ? pre + '/' + k : k] = v;
  else ops[pre] = m.data;
  const fromMe = ops['_m/by'] === CID || (ops._m && ops._m.by === CID);
  for (const k of Object.keys(ops)) if (META.test(k)) delete ops[k];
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

export async function pushFull(room = sync.room){   // a new room: send the whole tournament once, with this device as its owner
  if (!room) return;
  const full = syncable(app.S);
  try {
    await token();
    const me = uid();
    await fb('PUT', `/rooms/${room}`, {...full, _m:{by:CID, at:{'.sv':'timestamp'}}, ...(me ? {owner:me, members:{[me]:true}} : {})});
    if (sync.room === room) setBase(full); else { try { localStorage.setItem(baseKey(room), JSON.stringify(full)); } catch(e){} }
    sync.pending = false; rememberOwned(room);
    if (!sync.skewed){ sync.skewed = true; measureSkew(room); }
  }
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
    await fb('PATCH', `/rooms/${room}`, {...ops, '_m/by':CID, '_m/at':{'.sv':'timestamp'}});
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

export function paintSync(){
  const el = document.getElementById('syncchip'); if (el){ el.outerHTML = syncChip(); translate(document.getElementById('syncchip')); }
  const c = document.getElementById('syncstate'); if (c) c.textContent = tr(syncStateText());
}

export const syncStateText = () => ({live: sync.pending ? 'Connected · sending…' : 'Connected · everything is in sync', connecting:'Connecting…', offline:'No connection · changes are kept and sent when it comes back', denied:'The database refused access · check the rules (step 3)', off:'Not connected'})[sync.state] || '';

export const joinLink = () => ((/^https:$/.test(location.protocol) && !inClaude) ? location.origin + location.pathname : HOSTED) + '#join=' + app.S.room + (app.S.pin && now() - (app.S.pinAt || 0) < PIN_TTL ? '&code=' + app.S.pin : '') + '&db=' + encodeURIComponent(syncDb());

export function qrSvg(text){ try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag(5, 3); } catch(e){ return ''; } }

// The database rules to publish in Firebase (same as firebase/database.rules.json in the repository).
export const RULES = "{\n  \"rules\": {\n    \".read\": false,\n    \".write\": false,\n    \"rooms\": {\n      \"$room\": {\n        \".read\": \"auth != null && data.child('members').child(auth.uid).exists()\",\n        \".write\": \"auth != null && $room.length >= 12 && (data.child('members').child(auth.uid).exists() || (!data.exists() && newData.child('owner').val() === auth.uid && newData.child('members').child(auth.uid).val() === true))\",\n        \"members\": {\n          \"$uid\": {\n            \".write\": \"auth != null && auth.uid === $uid && newData.isString() && root.child('codes').child(newData.val()).child('room').val() === $room && root.child('codes').child(newData.val()).child('at').val() > now - 1800000\"\n          }\n        },\n        \"name\": {\n          \".validate\": \"newData.isString() && newData.val().length <= 100\"\n        },\n        \"players\": {\n          \"$i\": {\n            \".validate\": \"newData.hasChildren(['id', 'name']) && newData.child('name').isString() && newData.child('name').val().length <= 60\"\n          }\n        },\n        \"rounds\": {\n          \"$r\": {\n            \"$t\": {\n              \"res\": {\n                \".validate\": \"newData.val() === 'p1' || newData.val() === 'p2' || newData.val() === 'dl'\"\n              }\n            }\n          }\n        }\n      }\n    },\n    \"codes\": {\n      \"$code\": {\n        \".read\": \"auth != null && $code.length === 6\",\n        \".write\": \"auth != null && $code.length === 6 && (!data.exists() || data.child('by').val() === auth.uid || data.child('at').val() < now - 1800000)\",\n        \".validate\": \"newData.child('by').val() === auth.uid && newData.child('room').isString() && root.child('rooms').child(newData.child('room').val()).child('members').child(auth.uid).exists()\"\n      }\n    },\n    \"errors\": {\n      \"$id\": {\n        \".write\": \"auth != null && !data.exists()\",\n        \".validate\": \"newData.hasChildren(['message', 'version', 'at']) && newData.child('message').isString() && newData.child('message').val().length <= 400 && newData.child('stack').val().length <= 1500 && newData.child('at').val() <= now\"\n      }\n    }\n  }\n}";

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
      <li>In the left menu: <b>Build → Authentication → Get started → Sign-in method → Anonymous → Enable → Save</b>. Devices then sign in by themselves, with no account.</li>
      <li>Open the Realtime Database <b>Rules</b> tab, replace everything with the rules below, and press <b>Publish</b>. Only devices that joined with a code can then read or change a tournament.<pre class="rules">${esc(RULES)}</pre><button class="btn sm" data-a="copyRules">Copy rules</button></li>
      <li>Open the <b>Data</b> tab and copy the address at the top (it ends with firebasedatabase.app). Then open <b>Project settings</b> (gear icon) → <b>General</b> and copy the <b>Web API key</b>. Paste both here:</li>
    </ol>
    <div class="row"><input type="text" id="fbdb" placeholder="https://your-project-default-rtdb.europe-west1.firebasedatabase.app" value="${esc(db)}" style="flex:1;min-width:240px"></div>
    <div class="row" style="margin-top:6px"><input type="text" id="fbkey" placeholder="Web API key (starts with AIza…)" value="${esc(apiKey())}" style="flex:1;min-width:240px"><button class="btn pri" data-a="syncSetDb">Save</button>${db ? '<button class="btn" data-a="syncSetupOff">Cancel</button>' : ''}</div>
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
  const oldPin = app.S.pin;
  for (let i = 0; i < 6; i++){
    const a = new Uint32Array(1); crypto.getRandomValues(a); const pin = String(a[0] % 1000000).padStart(6, '0');
    try {
      await token();
      const old = await fb('GET', `/codes/${pin}`);
      if (old && old.room !== room && now() - (old.at || 0) < PIN_TTL) continue;   // taken by another tournament right now
      const me = uid();
      const v = await fb('PUT', `/codes/${pin}`, {room, at:{'.sv':'timestamp'}, ...(me ? {by:me} : {})});
      if (oldPin && oldPin !== pin) fb('DELETE', `/codes/${oldPin}`).catch(() => {});   // tidy up the previous code
      app.S.pin = pin; app.S.pinAt = typeof v.at === 'number' ? v.at : now(); ui.syncMsg = ''; ui.syncErr = false; save(); return;
    } catch(e){ ui.syncMsg = e === 401 || e === 403 ? 'The database refused the join code. Update the Firebase rules (developer mode shows them).' : e === 'signin' ? 'Could not sign in to Firebase. Check the Web API key and that Anonymous sign-in is turned on.' : 'Could not make a join code. Check the internet connection.'; ui.syncErr = true; return; }
  }
}

// Rooms this device created, so it can delete them from the database after a while.
const OWNED = 'ytm-owned', KEEP_DAYS = 30;
function rememberOwned(room){ try { const l = JSON.parse(localStorage.getItem(OWNED) || '[]').filter(x => x.room !== room); l.push({room, at:Date.now()}); localStorage.setItem(OWNED, JSON.stringify(l)); } catch(e){} }
export async function cleanupOwned(){
  if (!syncDb()) return;
  let l; try { l = JSON.parse(localStorage.getItem(OWNED) || '[]'); } catch(e){ return; }
  const open = new Set(Object.values(app.DB.tournaments).map(t => t.room).filter(Boolean));
  const keep = [];
  for (const x of l){
    if (Date.now() - x.at < KEEP_DAYS * 86400000 || open.has(x.room)) { keep.push(x); continue; }
    try { await fb('DELETE', `/rooms/${x.room}`); } catch(e){ if (e === 'net') keep.push(x); }
  }
  try { localStorage.setItem(OWNED, JSON.stringify(keep)); } catch(e){}
}

export async function joinRoom(code, db, pin){
  code = (code || '').trim();
  const digits = code.replace(/\D/g, '');
  const dm = (db || '').match(/^(https:\/\/[a-z0-9.-]+\.(firebasedatabase\.app|firebaseio\.com)|http:\/\/(127\.0\.0\.1|localhost):\d+)$/i);
  if (dm && !(app.DB.sync && app.DB.sync.db) && !savedDb()) setDbAddr(dm[0]);
  if (!syncDb()){ ui.syncMsg = 'Live sync is not set up in this copy of the app.'; ui.syncErr = true; return; }
  const fail = (e) => { ui.syncMsg = e === 401 || e === 403 ? 'The database refused to let this device in. Ask for a new join code.' : e === 'signin' ? 'Could not sign in to the sync service. Try again in a moment.' : 'Could not reach the database. Check the internet connection.'; ui.syncErr = true; };
  if (digits.length === 6 && code.replace(/[\s-]/g, '').length === 6){   // short code: look up which room it points to
    try {
      await token();
      const v = await fb('GET', `/codes/${digits}`);
      if (!v || !v.room){ ui.syncMsg = 'No tournament with that code. Check the numbers.'; ui.syncErr = true; return; }
      if (Date.now() + app.skew - (v.at || 0) > PIN_TTL){ ui.syncMsg = 'That code has expired. Ask for a new one (the “New code” button).'; ui.syncErr = true; return; }
      code = v.room; pin = digits;
    } catch(e){ return fail(e); }
  }
  const m = code.match(/join=([a-z0-9]+)/i); if (m) code = m[1];
  if (!/^[a-z0-9]{12,}$/i.test(code)){ ui.syncMsg = 'That is not a join code.'; ui.syncErr = true; return; }
  try {
    await token();
    const me = uid();
    if (me && pin) await fb('PUT', `/rooms/${code}/members/${me}`, pin);   // the code is this device's proof that it was invited
    const raw = await fb('GET', `/rooms/${code}`); const t = raw && fromCanon(stripMeta(raw));
    if (!t || !t.id || !Array.isArray(t.players)) { ui.syncMsg = 'No shared tournament with that code.'; ui.syncErr = true; return; }
    normalizeTournament(t); t.room = code;
    Object.values(app.DB.tournaments).forEach(x => { if (x.room === code && x.id !== t.id) delete app.DB.tournaments[x.id]; });
    app.DB.tournaments[t.id] = t; app.DB.current = t.id; app.S = t; ui.draft = null;
    t.players.forEach(p => rosterAdd(p.name));
    ui.round = Math.max(0, app.S.rounds.length - 1); ui.tab = app.S.started ? 'rounds' : 'players';
    ui.syncMsg = ''; ui.syncErr = false; sync.applying = true; save(); sync.applying = false;
  } catch(e){ fail(e); }
}

export function joinFromHash(){
  const h = location.hash; if (!/join=/.test(h)) return null;
  const q = new URLSearchParams(h.slice(1)); history.replaceState(null, '', location.pathname + location.search);
  return joinRoom(q.get('join'), q.get('db'), q.get('code')).then(render);
}
