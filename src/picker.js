// The in-page player/option picker used instead of the browser’s dropdowns.
import { app, ui } from './state.js';
import { computeStats, maxCut, suggest } from './engine.js';
import { cutTarget, esc, totalRounds } from './storage.js';

// ----- in-page picker (replaces the browser's dropdown, which kept closing) -----
export function pickInfo(k){
  const [kind, id] = k.split(':');
  if (kind === 'd'){
    const d = ui.draft, active = app.S.players.filter(p => !p.dropped), used = new Set();
    d.pairs.forEach(p => p.forEach(x => x != null && used.add(x))); if (d.bye != null) used.add(d.bye);
    const cur = id === 'bye' ? d.bye : d.pairs[+id.split('-')[0]][+id.split('-')[1]];
    const st = app.S.rounds.length ? computeStats(app.S) : null;
    const pts = p => st ? st[p.id].pts : 0;
    const avail = active.filter(p => p.id === cur || !used.has(p.id)).sort((a,b) => pts(b) - pts(a) || a.name.localeCompare(b.name, undefined, {numeric:true, sensitivity:'base'}));   // most points first, then by name
    const opts = [[null, '— empty —'], ...avail.map(p => [p.id, p.name + (st ? ' · ' + pts(p) + ' pts' : '')])];
    return {title: id === 'bye' ? 'Who gets the bye?' : 'Choose a player', cur, opts};
  }
  const n = app.S.players.length, sg = suggest(Math.max(n,4)), maxR = Math.max(1, n-1);
  if (id === 'roundMin') return {title:'Round time', cur:app.S.settings.roundMin || 50, opts:[20,30,40,45,50,55,60].map(m => [m, 'Round '+m+' min'+(m===50?' (Konami)':'')])};
  if (id === 'breakMin') return {title:'Break after the round', cur:app.S.settings.breakMin ?? 10, opts:[0,5,10,15,20].map(m => [m, m ? 'Break '+m+' min' : 'No break'])};
  if (id === 'rounds') return {title:'Swiss rounds', cur:totalRounds(), opts:Array.from({length:maxR}, (_,i) => [i+1, (i+1)+' rounds'+((i+1)===Math.min(sg.rounds,maxR)?' (Konami)':'')])};
  if (id === 'cut') return {title:'Top cut', cur:cutTarget(), opts:[0,2,4,8,16].filter(c => c === 0 || c <= maxCut(Math.max(n,2))).map(c => [c, (c ? 'Top '+c : 'No top cut')+(c===sg.cut?' (Konami)':'')])};
  return {title:'Opponent win % floor', cur:app.S.settings.floor || 0, opts:[[0,'None (as in the policy text)'],[0.33,'33% minimum']]};
}

export function pickBtn(k, disabled){
  const {cur, opts} = pickInfo(k), hit = opts.find(o => o[0] === cur);
  const label = hit && cur != null ? hit[1] : (k.startsWith('d:') ? '— choose —' : '');
  return `<button type="button" class="pick" data-a="pick" data-k="${k}" ${disabled?'disabled':''}><span>${esc(label)}</span><span>▾</span></button>`;
}
