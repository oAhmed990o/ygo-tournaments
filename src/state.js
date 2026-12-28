// The data the app works on: all saved tournaments (app.DB), the open one (app.S) and screen state (ui).

/** @type {{DB: SaveData, S: Tournament, skew: number, actx: AudioContext | null, devMode: boolean, taps: number[]}} */
export const app = /** @type {any} */ ({});   // values that are replaced while the app runs (open tournament, all data, …)
// ---------- App state (many saved tournaments, all kept on this device) ----------
// The test version (in /next/) keeps its own data, so trying things there never touches real tournaments.
export const STAGING = /\/next\//.test(location.pathname);
export const LS = 'duel-tournament-v2' + (STAGING ? '-next' : ''), LS_OLD = 'duel-tournament-v1';
// Version shown in the app; replaced at build time (falls back when run without a build, e.g. in tests of the source).
export const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
export const BUILD = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 'dev';

export const ui = {tab:'players', round:0, modal:null, modalId:null, err:'', backup:'', saved:true};

// clock time agreed with the sync server, so every device shows the same round clock
export const now = () => Date.now() + app.skew;

export const newId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2,6);

export const fresh = () => ({id:newId(), name:'', created:Date.now(), updated:Date.now(), players:[], settings:{rounds:null, cut:null, floor:0}, started:false, rounds:[], cut:null, nextId:1, warnings:{}});

export function loadDB(){
  try {
    const j = localStorage.getItem(LS);
    if (j){ const o = JSON.parse(j); if (o && o.tournaments && Object.keys(o.tournaments).length) return o; }
  } catch(e){}
  try {                                              // bring over the single tournament saved by the older version
    const j = localStorage.getItem(LS_OLD);
    if (j){ const t = JSON.parse(j); if (t && Array.isArray(t.players)){ t.id = newId(); t.name = t.name || ''; t.created = t.updated = Date.now(); t.warnings = t.warnings || {}; return {version:2, current:t.id, tournaments:{[t.id]:t}}; } }
  } catch(e){}
  const t = fresh(); return {version:2, current:t.id, tournaments:{[t.id]:t}};
}

export const undoRedo = t => { if (t.redo){ const i = t.rounds.length; t.rounds.push(t.redo); if (t.redoWarn) t.warnings[i] = t.redoWarn; delete t.redo; delete t.redoWarn; } };

export function mergeDB(a, b){   // union of two saves; for the same tournament the most recently edited copy wins
  const out = {version:2, current:a.current || b.current, tournaments:{...(a.tournaments||{})}, roster:[...(a.roster||[])]};
  if (a.sync || b.sync) out.sync = a.sync || b.sync;
  Object.values(b.tournaments||{}).forEach(t => { const o = out.tournaments[t.id]; if (!o || (t.updated||0) > (o.updated||0)) out.tournaments[t.id] = t; });
  (b.roster||[]).forEach(n => { if (!out.roster.some(r => r.toLowerCase() === n.toLowerCase())) out.roster.push(n); });
  if (!a.roster && !b.roster) delete out.roster;
  if (!out.tournaments[out.current]) out.current = Object.keys(out.tournaments)[0];
  return out;
}

export const isBlank = o => !o || !o.tournaments || Object.values(o.tournaments).every(t => !t.players.length);

// ----- saved players: every name ever entered, reusable in new tournaments -----
export const norm = n => n.trim().replace(/\s+/g,' ').toLowerCase();

export function rosterAdd(name){ app.DB.roster = app.DB.roster || []; if (!app.DB.roster.some(r => norm(r) === norm(name))) app.DB.roster.push(name.trim().replace(/\s+/g,' ')); }

export function rosterList(){   // most-played first, then by name
  const cnt = {}; Object.values(app.DB.tournaments).forEach(t => t.players.forEach(p => { const k = norm(p.name); cnt[k] = (cnt[k]||0) + 1; }));
  return app.DB.roster.map(n => ({name:n, n:cnt[norm(n)]||0})).sort((a,b) => b.n-a.n || a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'}));
}

export function useDB(o){   // switch to a save that came from a file
  if (!o || !o.tournaments || !Object.keys(o.tournaments).length){ const t = fresh(); o = {version:2, current:t.id, tournaments:{[t.id]:t}, roster:o && o.roster}; }
  const keepSync = app.DB && app.DB.sync; app.DB = o; if (!app.DB.sync && keepSync) app.DB.sync = keepSync;
  Object.values(app.DB.tournaments).forEach(undoRedo);
  if (!Array.isArray(app.DB.roster)){ app.DB.roster = []; Object.values(app.DB.tournaments).forEach(t => t.players.forEach(p => rosterAdd(p.name))); }
  const keepTab = ui.tab; app.S = app.DB.tournaments[app.DB.current] || Object.values(app.DB.tournaments)[0]; app.DB.current = app.S.id;
  ui.draft = null; ui.round = Math.max(0, app.S.rounds.length-1); ui.tab = keepTab;
}
