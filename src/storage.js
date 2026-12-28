// Saving: always in the browser, plus a real file when possible (Ubuntu launcher or a linked file).
import { syncQueue } from './sync.js';
import { locale } from './i18n.js';
import { LS, app, isBlank, mergeDB, ui, useDB } from './state.js';
import { render } from './views.js';
import { cutRounds, maxCut, suggest, winnerOf } from './engine.js';

// ---------- Saving: always in the browser, plus a real file when possible ----------
// store.mode: 'server' = the Ubuntu launcher's local server writes a JSON file on disk
//             'file'   = a file the user linked (Chrome / Edge on a computer)
//             'browser'= only the browser's storage (phones, Firefox, Safari)
export const store = {mode:'browser', file:null, fileName:'', reconnect:false, err:false, last:0, timer:null};

export function save(){
  if (typeof syncQueue === 'function') syncQueue();
  try { localStorage.setItem(LS, JSON.stringify(app.DB)); ui.saved = true; } catch(e){ ui.saved = false; }
  if (store.mode !== 'browser'){ clearTimeout(store.timer); store.timer = setTimeout(writeOut, 250); }
}

export async function writeOut(){
  clearTimeout(store.timer); store.timer = null;
  const body = JSON.stringify(app.DB, null, 1);
  try {
    if (store.mode === 'server'){ const r = await fetch('api/data', {method:'PUT', headers:{'Content-Type':'application/json'}, body}); if (!r.ok) throw 0; }
    else if (store.mode === 'file'){ const w = await store.file.createWritable(); await w.write(body); await w.close(); }
    else return;
    store.err = false; store.last = Date.now();
  } catch(e){ store.err = true; }
  render();
}

export function flushNow(){   // the window is closing: send what is pending right away
  if (!store.timer) return; clearTimeout(store.timer); store.timer = null;
  if (store.mode === 'server'){ try { navigator.sendBeacon('api/data', new Blob([JSON.stringify(app.DB)], {type:'application/json'})); } catch(e){} }
  else writeOut();
}

// remember the linked file between visits (IndexedDB can hold file handles)
export const idb = (mode, fn) => new Promise((ok, no) => { try { const r = indexedDB.open('ygo-tm', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => { const tx = r.result.transaction('kv', mode), q = fn(tx.objectStore('kv')); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => no(tx.error); }; r.onerror = () => no(r.error); } catch(e){ no(e); } });

export const topLevel = (() => { try { return window.self === window.top; } catch(e){ return false; } })();

export const canLink = () => topLevel && typeof window.showSaveFilePicker === 'function' && store.mode !== 'server';

export async function linkHandle(h, load){
  store.file = h; store.fileName = h.name; store.mode = 'file'; store.reconnect = false;
  if (load){ try { const txt = await (await h.getFile()).text(); if (txt.trim()) useDB(mergeDB(JSON.parse(txt), app.DB)); } catch(e){ store.err = true; } }
  try { await idb('readwrite', kv => kv.put(h, 'file')); } catch(e){}
  save(); await writeOut();
}

// When a new version is published, the new offline worker waits; we show a message and switch on "Reload".
function watchForUpdates(reg){
  const offer = (w) => { if (!w || !navigator.serviceWorker.controller) return; ui.update = w; render(); };
  if (reg.waiting) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing; if (!w) return;
    w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
  });
  let reloading = false;
  // only reload when the user chose "Reload" (not when the worker first installs on a first visit)
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (ui.updating && !reloading){ reloading = true; location.reload(); } });
  setInterval(() => reg.update().catch(() => {}), 30 * 60000);   // check for a new version every 30 minutes
}
export async function boot(){
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch(e){}
  if (/^https?:$/.test(location.protocol) && /^(127\.0\.0\.1|localhost)$/.test(location.hostname)){
    try {   // started by the Ubuntu launcher: the file on disk is the main copy
      const r = await fetch('api/data', {cache:'no-store'});
      if (r.ok){ const o = await r.json(); store.mode = 'server';
        useDB(isBlank(o) ? app.DB : (isBlank(app.DB) ? o : mergeDB(o, app.DB))); save(); await writeOut(); return; }
    } catch(e){}
  }
  if (canLink()){
    try { const h = await idb('readonly', kv => kv.get('file'));
      if (h){ store.file = h; store.fileName = h.name;
        if ((await h.queryPermission({mode:'readwrite'})) === 'granted') await linkHandle(h, true);
        else { store.reconnect = true; render(); } } } catch(e){}
  }
  if (/^https?:$/.test(location.protocol) && 'serviceWorker' in navigator && !/claude|anthropic/.test(location.hostname)){
    navigator.serviceWorker.register('sw.js').then(watchForUpdates).catch(() => {});
  }
}

export function download(name, text, type){
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export const stamp = () => new Date().toISOString().slice(0,10);

export const hhmm = ms => new Date(ms).toLocaleTimeString(locale(), {hour:'2-digit', minute:'2-digit'});

export function saveLabel(){
  if (store.mode === 'server') return store.err ? ['bad','● Could not write the save file'] : ['', '● Saved to file' + (store.last ? ' · ' + hhmm(store.last) : '')];
  if (store.mode === 'file') return store.err ? ['bad','● Could not write '+store.fileName] : ['', '● Auto-saving to ' + store.fileName + (store.last ? ' · ' + hhmm(store.last) : '')];
  return ui.saved ? ['', '● Saved in this browser'] : ['bad','● Not saved — use Save a copy'];
}

export const fmtDate = ms => new Date(ms).toLocaleString(locale(), {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});

export const tName = T => T.name || ('Tournament · ' + new Date(T.created).toLocaleDateString(locale(), {day:'numeric', month:'short', year:'numeric'}));

export const withT = (T, fn) => { const prev = app.S; app.S = T; try { return fn(); } finally { app.S = prev; } };

export const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const nameOf = id => { const p = app.S.players.find(p => p.id === id); return p ? esc(p.name) : '—'; };

export const activeCount = () => app.S.players.filter(p => !p.dropped).length;

export const totalRounds = () => Math.max(1, Math.min(app.S.settings.rounds ?? suggest(app.S.players.length).rounds, Math.max(1, app.S.players.length-1)));

export const cutTarget = () => Math.min(app.S.settings.cut ?? suggest(app.S.players.length).cut, maxCut(Math.max(2, activeCount())));

export const roundDone = rd => rd.every(m => m.res != null);

export const swissDone = () => app.S.started && app.S.rounds.length >= totalRounds() && roundDone(app.S.rounds[app.S.rounds.length-1]);

export const champion = () => { if (!app.S.cut) return null; const r = cutRounds(app.S); return winnerOf(r[r.length-1][0]); };

export function phase(){
  if (!app.S.started) return 'Registration';
  if (!app.S.rounds.length) return 'Setting up Round 1';
  if (champion() != null) return 'Finished';
  if (app.S.cut) return 'Top cut';
  if (swissDone()) return 'Swiss complete';
  return 'Swiss · Round ' + app.S.rounds.length + ' of ' + totalRounds();
}
