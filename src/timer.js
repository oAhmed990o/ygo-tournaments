// The round clock, the break after it, and per-table judge pauses.
import { app, now, ui } from './state.js';
import { tr } from './i18n.js';
import { pickBtn } from './picker.js';
import { esc, save } from './storage.js';
import { render } from './views.js';

// ----- round clock: main round time, then a break on the same clock, plus per-table extensions -----
// Times are stored as moments (Date.now() values), so the clock keeps going if the page is closed or reloaded.
export const T_ROUND = () => (app.S.settings.roundMin || 50) * 60000, T_BREAK = () => (app.S.settings.breakMin ?? 10) * 60000;

export function clk(){   // the clock of the newest round; a new round starts with a fresh, stopped clock
  const ri = app.S.rounds.length - 1;
  if (!app.S.timer || app.S.timer.round !== ri) app.S.timer = {round:ri, phase:'idle', running:false, end:0, left:T_ROUND(), roundEnd:0, tp:{}};
  const t = app.S.timer;
  if (!t.tp){ t.tp = {}; (t.xs || []).forEach(e => { if (e.mi != null) t.tp[e.mi] = {acc:e.min*60000, since:null, held:false}; }); delete t.xs; delete t.nx; delete t.ext; }   // older saves
  return t;
}

export const leftOf = t => t.running ? t.end - now() : t.left;

// an extension entry waits while the round runs, then starts counting down the moment round time runs out
// Per-table pause: while a table is paused (judge call), its stopped time adds up.
// After round time runs out, that table gets the stopped time back as its own countdown.
export const tpOf = (t, mi) => t.tp[mi];

export const tpAcc = (t, mi) => { const r = t.tp[mi]; return r ? r.acc + (r.since ? now() - r.since : 0) : 0; };

export const tpOn = (t, mi) => { const r = t.tp[mi]; return !!(r && (r.since || r.held)); };

export const tableLeft = (t, mi) => t.roundEnd + tpAcc(t, mi) - now();

export const tpFold = (t, at) => Object.values(t.tp).forEach(r => { if (r.since){ r.acc += at - r.since; r.since = null; r.held = true; } });

export const tableOpen = (t, mi) => { const m = (app.S.rounds[t.round] || [])[mi]; return m && m.res == null; };

export const fmtT = ms => { const neg = ms < 0, a = Math.ceil(Math.abs(ms)/1000); return (neg?'-':'') + String(Math.floor(a/60)).padStart(2,'0') + ':' + String(a%60).padStart(2,'0'); };

export const phaseName = t => ({idle:'Ready', round:'Round ' + (t.round+1), break:'Break', over:'Break over'})[t.phase];

export function beep(n = 3){
  try { app.actx = app.actx || new (window.AudioContext || window.webkitAudioContext)(); app.actx.resume && app.actx.resume();
    for (let i = 0; i < n; i++){ const o = app.actx.createOscillator(), g = app.actx.createGain(), at = app.actx.currentTime + i*0.32;
      o.type = 'square'; o.frequency.value = 880; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.18, at+0.02); g.gain.exponentialRampToValueAtTime(0.0001, at+0.22);
      o.connect(g).connect(app.actx.destination); o.start(at); o.stop(at+0.25); } } catch(e){}
  if (n) try { navigator.vibrate && navigator.vibrate([200,100,200]); } catch(e){}
}

export function advance(){   // move round -> break -> over when time runs out; returns true if something changed
  if (!app.S.started || !app.S.rounds.length) return false;
  const t = clk(); let changed = false;
  while (t.running && leftOf(t) <= 0){
    const at = t.end, fresh = now() - at < 5000;
    if (t.phase === 'round'){ t.roundEnd = at; tpFold(t, at); Object.values(t.tp).forEach(r => r.held = false); if (T_BREAK() > 0){ t.phase = 'break'; t.end = at + T_BREAK(); } else { t.phase = 'over'; t.running = false; t.left = 0; } }
    else { t.phase = 'over'; t.running = false; t.left = 0; }
    if (fresh) beep(t.phase === 'over' ? 2 : 3);
    changed = true;
  }
  if (t.phase !== 'idle' && t.phase !== 'round'){   // beep once when a table's extension runs out
    t.done = t.done || {};
    Object.keys(t.tp).forEach(mi => { if (tpAcc(t, mi) <= 0) return; const l = tableLeft(t, mi); if (l <= 0 && !t.done[mi]){ t.done[mi] = 1; if (tableOpen(t, mi) && l > -5000) beep(1); changed = true; } });
  }
  return changed;
}

export function clockText(t){
  const l = leftOf(t);
  if (t.phase === 'idle') return {txt:fmtT(t.left), cls:'idle'};
  if (t.phase === 'over') return {txt:'00:00', cls:'idle'};
  const cls = (t.phase === 'round' ? (l <= 60000 ? 'late' : l <= 300000 ? 'warn' : '') : '') + (t.running ? '' : ' blink');
  return {txt:fmtT(Math.max(l, 0)), cls};
}

export function extList(t, big){   // tables that have stopped time
  const mis = Object.keys(t.tp).map(Number).filter(mi => (tpAcc(t, mi) > 0 || tpOn(t, mi)) && (!big || tableOpen(t, mi))).sort((a,b) => a-b);
  if (!mis.length) return big ? '' : '<div class="ext"><small class="muted">Use “Pause table” on a table to stop its time during a judge call. The stopped time plays for that table after the round.</small></div>';
  return `<div class="ext">${big ? '' : '<b class="xh">Extra time</b>'}${mis.map(mi => `<span class="xt ${tableOpen(t, mi)?'':'fin'}">Table ${mi+1}${tpOn(t, mi) ? ' · paused' : ''} <span class="tclk" data-tk="x${mi}"></span>${big ? '' : `<button class="btn xs danger" data-a="tpClear" data-v="${mi}" title="Remove extra time">✕</button>`}</span>`).join('')}</div>`;
}

export function viewClock(){
  const t = clk(), {txt, cls} = clockText(t), ph = t.phase;
  let btns = '';
  if (ph === 'idle') btns = `<button class="btn pri" data-a="tStart">▶ Start round</button>${pickBtn('s:roundMin')}${pickBtn('s:breakMin')}`;
  else if (ph === 'over') btns = `<button class="btn" data-a="tReset">Reset clock</button>`;
  else btns = `${t.running ? `<button class="btn" data-a="tPause">❚❚ Pause</button>` : `<button class="btn pri" data-a="tResume">▶ Resume</button>`}<button class="btn sm" data-a="tSkip">${ph === 'round' ? 'End round → break' : 'End break'}</button><button class="btn sm danger" data-a="tReset">Reset</button>`;
  const sub = ph === 'round' && !t.running ? 'paused' : ph === 'break' ? 'next round soon' : ph === 'over' ? 'pair the next round' : ph === 'round' ? 'time left' : (app.S.settings.roundMin||50) + ' min · break ' + (app.S.settings.breakMin ?? 10) + ' min';
  return `<div class="clock"><div class="ph"><b>${phaseName(t)}</b>${sub}</div><span class="tclk ${cls}" data-tk="main">${txt}</span>
    <div class="row">${btns}<button class="btn sm" data-a="tBig" title="Full screen clock">⛶ Big</button></div>${extList(t)}</div>`;
}

export function bigClock(){
  if (!ui.big || !app.S.started || !app.S.rounds.length) return '';
  const t = clk(), {txt, cls} = clockText(t);
  return `<div class="big" data-a="tBigOff"><div class="ph">${esc(app.S.name || 'Yugioh Tournament Manager')} · ${phaseName(t)}</div><span class="tclk ${cls}" data-tk="main">${txt}</span>${extList(t, true)}<small class="muted">tap anywhere to close</small></div>`;
}

export function tick(){
  if (!app.S.started || !app.S.rounds.length) return;
  if (advance()){ save(); render(); return; }
  const t = clk(), els = /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-tk]'));
  els.forEach(el => {
    const k = el.dataset.tk;
    if (k === 'main'){ const {txt, cls} = clockText(t); el.textContent = txt; el.className = 'tclk ' + cls; }
    else { const mi = +k.slice(1), wait = t.phase === 'idle' || t.phase === 'round';
      if (!tableOpen(t, mi)){ const a = tpAcc(t, mi); el.textContent = a > 0 ? '+' + fmtT(a) : '—'; el.className = 'tclk idle'; return; }
      if (wait){ el.textContent = '+' + fmtT(tpAcc(t, mi)); el.className = 'tclk' + (tpOn(t, mi) ? ' run blink' : ' idle'); return; }
      if (tpAcc(t, mi) <= 0){ el.textContent = tr('TIME'); el.className = 'tclk idle'; return; }
      const l = tableLeft(t, mi), late = l <= 0;
      el.textContent = late ? tr('TIME') : fmtT(l); el.className = 'tclk' + (late ? ' late blink' : l <= 60000 ? ' late' : ''); }
  });
}
