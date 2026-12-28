// Screens: each function returns the HTML for one part of the app.
import { errorsCard } from './monitor.js';
import { displayCard, enhance, undoBar } from './a11y.js';
import { translate } from './i18n.js';
import { BUILD, STAGING, VERSION, app, norm, rosterList, ui } from './state.js';
import { activeCount, canLink, champion, cutTarget, esc, fmtDate, nameOf, phase, roundDone, saveLabel, store, swissDone, tName, totalRounds, withT } from './storage.js';
import { syncChip, syncEnsure, viewSync } from './sync.js';
import { computeStats, cutRounds, key, standings, suggest } from './engine.js';
import { pickBtn, pickInfo } from './picker.js';
import { bigClock, clk, tick, tpAcc, tpOn, viewClock } from './timer.js';

// ---------- Views ----------
export function header(){
  const sub = app.S.name ? `<div class="tsub">${esc(app.S.name)}</div>` : '';
  return `<header><div><h1 data-a="titleTap">Yugioh Tournament Manager${STAGING ? ' <span class="dev stg">TEST VERSION</span>' : ''}${app.devMode ? ' <span class="dev">DEV</span>' : ''}</h1>${sub}</div><div class="hr">${syncChip()}${store.reconnect ? `<button class="btn sm pri" data-a="reconnect">Reconnect save file</button>` : (([c,l]) => `<span class="saved ${c}">${esc(l)}</span>`)(saveLabel())}<div class="badge">${phase()}</div></div></header>`;
}

export function tabs(){
  const t = [['tournaments','Tournaments'],['players','Players'],['rounds','Rounds'],['standings','Standings'],['cut','Top Cut'],['rules','Rules']];
  return '<nav>' + t.map(([k,l]) => `<button class="${ui.tab===k?'on':''}" data-a="tab" data-v="${k}">${l}</button>`).join('') + '</nav>';
}

export function savedCard(){
  const inT = new Set(app.S.players.map(p => norm(p.name)));
  const all = rosterList(), free = all.filter(r => !inT.has(norm(r.name)));
  const f = norm(ui.filter || '');
  const chips = free.map(r => `<span class="sv" data-name="${esc(norm(r.name))}" ${f && !norm(r.name).includes(f) ? 'hidden' : ''}><button class="btn sm" data-a="addSaved" data-n="${esc(r.name)}">＋ ${esc(r.name)}${r.n?` <small>×${r.n}</small>`:''}</button><button class="btn sm danger" data-a="forgetAsk" data-n="${esc(r.name)}" title="Remove from saved players">✕</button></span>`).join('');
  return `<div class="card"><h2>Saved players (${all.length})</h2>
    <p class="muted" style="margin-top:0">Everyone who played in any of your tournaments. Tap a name to add them. Typing in the name box above filters this list. <small>×N = tournaments played</small></p>
    <div class="svs">${chips || `<span class="muted">${all.length ? 'All saved players are already in this tournament.' : 'Players you add are saved here for next time.'}</span>`}</div>
    ${free.length > 1 ? `<div class="row" style="margin-top:10px"><button class="btn" data-a="addAllSaved">Add everyone shown</button></div>` : ''}
  </div>`;
}

export function viewPlayers(){
  const n = app.S.players.length, sg = suggest(Math.max(n,4));
  const list = app.S.players.map(p => `<li class="${p.dropped?'dropped':''}"><span>${esc(p.name)}</span>` + (app.S.started
      ? `<button class="btn sm" data-a="drop" data-id="${p.id}">${p.dropped?'Re-add':'Drop'}</button>`
      : `<button class="btn sm danger" data-a="rm" data-id="${p.id}">Remove</button>`) + '</li>').join('');
  return `
  <div class="card"><h2>Players (${n})</h2>
    ${app.S.started ? '<p class="muted">Dropped players are skipped in future pairings but stay in the standings.</p><div class="row" style="margin-bottom:8px"><button class="btn" data-a="restartAsk">↻ Restart with the same players</button></div>' :
    `<div class="row"><input type="text" id="pname" placeholder="Player name, then Enter" maxlength="40" autocomplete="off" value="${esc(ui.filter||'')}"><button class="btn pri" data-a="add">Add</button></div>`}
    ${ui.err ? `<div class="err">${esc(ui.err)}</div>` : ''}
    <ul class="plist">${list || '<li class="muted">No players yet</li>'}</ul>
  </div>
  ${app.S.started ? '' : savedCard()}
  <div class="card"><h2>Settings</h2>
    <div class="set">
      <label>Tournament name<input type="text" id="tname" value="${esc(app.S.name)}" placeholder="optional" maxlength="40"></label>
      <label>Swiss rounds${pickBtn('s:rounds', app.S.started)}</label>
      <label>Top cut${pickBtn('s:cut', app.S.started)}</label>
      <label>Opponent win % floor${pickBtn('s:floor', app.S.started)}</label>
      <label>Round time${pickBtn('s:roundMin', app.S.started)}</label>
      <label>Break after each round${pickBtn('s:breakMin', app.S.started)}</label>
    </div>
    <p class="muted">${n>=4 ? `With ${n} players Konami uses ${sg.rounds} Swiss rounds and ${sg.cut?'a Top '+sg.cut:'no top cut'}.` : 'Konami\'s table starts at 4 players.'}</p>
    ${app.devMode ? `<label class="chk"><input type="checkbox" data-s="manual" ${app.S.settings.manual?'checked':''}> Test mode: choose every round's pairings by hand</label>
    <p class="muted" style="margin-top:-4px">Use it to replay a real event. You pick the pairings of every round yourself, so the same pairings give the same standings every time. Re-pairing and editing a round are part of test mode.</p>` : ''}
    ${app.S.started ? '' : `<button class="btn pri" data-a="start" ${n<4?'disabled':''}>${app.S.settings.manual?'Start tournament · set Round 1 pairings':'Start tournament · pair Round 1'}</button>`}
  </div>`;
}

export function matchRow(m, ri, mi, before){
  if (m.p2 == null) return `<div class="match bye"><span class="tno">—</span><b>${nameOf(m.p1)}</b><span class="muted">BYE · counts as a win (3 pts)</span></div>`;
  const b = (v,l) => `<button class="rb ${m.res===v?'on '+v:''}" data-a="setRes" data-r="${ri}" data-m="${mi}" data-v="${v}">${l}</button>`;
  const cur = ri === app.S.rounds.length-1;
  return `<div class="match ${cur?'tm':''}"><span class="tno">${mi+1}</span>
    <span class="pl ${m.res==='p1'?'win':''}">${nameOf(m.p1)} <small>${before[m.p1].pts} pts</small></span>
    <div class="rbs">${b('p1','◀ wins')}${b('dl','Double loss')}${b('p2','wins ▶')}</div>
    <span class="pl r ${m.res==='p2'?'win':''}"><small>${before[m.p2].pts} pts</small> ${nameOf(m.p2)}</span>${cur ? (() => { const t = clk(), on = tpOn(t, mi), acc = tpAcc(t, mi) > 0;
      const live = t.phase === 'idle' || t.phase === 'round';
      const why = m.res != null ? 'Match finished' : t.phase === 'idle' ? 'Start the round clock first' : !live ? 'Round time is over' : '';
      const btn = `<button class="sq ${on?'on':''}" data-a="tpToggle" data-v="${mi}" ${why ? `disabled title="${why}"` : `title="${on ? 'Resume this table' : 'Pause this table (judge call)'}"`}>${on ? '▶' : '❚❚'}</button>`;
      return `<span class="tt" title="${live ? 'Stopped time for this table' : 'Extra time for this table'}"><span class="tclk" data-tk="x${mi}"></span></span>${btn}`; })() : ''}${m.forfeit!=null?`<span class="muted" style="grid-column:1/-1;color:#4b5057">${nameOf(m.forfeit)} dropped: match forfeited</span>`:''}</div>`;
}

// ----- test mode: pick the pairings by hand -----
export const newDraft = () => ({pairs: Array.from({length: Math.floor(activeCount()/2)}, () => [null,null]), bye: null});

export const draftFrom = rd => ({pairs: rd.filter(m => m.p2 != null).map(m => [m.p1, m.p2]), bye: (rd.find(m => m.p2 == null) || {}).p1 ?? null});

export function playedMap(){ const m = new Map(); app.S.rounds.forEach((rd,ri) => rd.forEach(x => { if (x.p2 != null) m.set(key(x.p1,x.p2), ri+1); })); return m; }

export function viewDraft(){
  const active = app.S.players.filter(p => !p.dropped), ids = new Set(active.map(p => p.id));
  const d = ui.draft, tables = Math.floor(active.length/2);
  while (d.pairs.length < tables) d.pairs.push([null,null]);
  d.pairs.forEach(p => { if (!ids.has(p[0])) p[0] = null; if (!ids.has(p[1])) p[1] = null; });
  while (d.pairs.length > tables){   // drop the table that is the most broken (then the last one)
    let w = 0, wn = -1; d.pairs.forEach((p,i) => { const n = Number(p[0]==null) + Number(p[1]==null); if (n >= wn){ wn = n; w = i; } });
    d.pairs.splice(w, 1);
  }
  if (active.length % 2 === 0 || !ids.has(d.bye)) d.bye = null;
  const used = new Set(); d.pairs.forEach(p => p.forEach(x => x != null && used.add(x))); if (d.bye != null) used.add(d.bye);
  const played = playedMap();
  const rows = d.pairs.map((pr,i) => {
    const rem = pr[0] != null && pr[1] != null && played.get(key(pr[0],pr[1]));
    return `<div class="match draft"><span class="tno">${i+1}</span>${pickBtn('d:'+i+'-0')}<span class="muted">vs</span>${pickBtn('d:'+i+'-1')}</div>` +
      (rem ? `<div class="warn">${nameOf(pr[0])} and ${nameOf(pr[1])} already played each other in Round ${rem}.</div>` : '');
  }).join('');
  const bye = active.length % 2 ? `<div class="match draft"><span class="tno">—</span><b>BYE</b><span></span>${pickBtn('d:bye')}</div>` : '';
  const done = d.pairs.every(p => p[0] != null && p[1] != null) && (active.length % 2 === 0 || d.bye != null);
  const rn = app.S.rounds.length + 1;
  return `<div class="card"><h2>Round ${rn} of ${totalRounds()} · ${app.S.redo?'edit':'choose'} pairings</h2>
    <p class="muted" style="margin-top:0">Test mode is on. Pick the two players for each table${active.length % 2 ? ' and who gets the bye' : ''}.</p>
    ${rows}${bye}
    <div class="row" style="margin-top:12px"><button class="btn pri" data-a="draftOk" ${done?'':'disabled'}>Confirm pairings</button><button class="btn" data-a="draftAuto">Auto-fill</button><button class="btn" data-a="draftClear">Clear</button><button class="btn" data-a="dropAsk">Drop a player</button><button class="btn danger" data-a="draftCancel">${app.S.rounds.length || app.S.redo ? 'Cancel' : 'Back to players'}</button></div></div>`;
}

export function viewRounds(){
  if (!app.S.started) return '<div class="card muted">Add players and start the tournament first.</div>';
  if (!ui.draft && !app.S.rounds.length) ui.draft = newDraft();
  if (ui.draft) return viewDraft();
  const ri = Math.min(ui.round, app.S.rounds.length-1), rd = app.S.rounds[ri];
  const before = computeStats({...app.S, rounds:app.S.rounds.slice(0, ri)});
  const chips = app.S.rounds.map((_,i) => `<button class="chip ${i===ri?'on':''}" data-a="round" data-v="${i}">Round ${i+1}</button>`).join('');
  const last = ri === app.S.rounds.length-1, done = roundDone(rd), anyRes = rd.some(m => m.p2 != null && m.res != null);
  let action = '';
  if (last && done && app.S.rounds.length < totalRounds()) action = `<button class="btn pri" data-a="next">${app.S.settings.manual?'Set':'Pair'} Round ${app.S.rounds.length+1}${app.S.settings.manual?' pairings':''}</button>`;
  else if (last && done && swissDone()) action = `<button class="btn pri" data-a="tab" data-v="standings">Swiss finished → standings</button>`;
  else if (last && !done) action = `<span class="muted">${rd.filter(m=>m.res==null).length} match(es) still need a result</span>`;
  const repair = last && app.S.settings.manual ? `<button class="btn" data-a="repair">${anyRes ? 'Edit this round’s pairings' : 'Re-pair this round'}</button>` : '';
  return `<div class="chips">${chips}</div>
  ${app.S.warnings[ri] ? `<div class="warn">${esc(app.S.warnings[ri])}</div>` : ''}
  <div class="card"><h2>Round ${ri+1} of ${totalRounds()}</h2>
    <div class="${last ? 'rlay' : ''}"><div>
    ${rd.map((m,mi) => matchRow(m, ri, mi, before)).join('')}
    <div class="row" style="margin-top:12px">${action}${repair}<button class="btn" data-a="dropAsk">Drop a player</button></div>
    <p class="muted" style="margin-bottom:0">A match with no winner after time is called is a <b>double loss</b> (both players get 0 points).</p>
    </div>${last ? `<aside class="rside">${viewClock()}</aside>` : ''}</div>
  </div>`;
}

export const codeOf = r => String(Math.min(r.pts,99)).padStart(2,'0') + String(Math.min(r.omwR,999)).padStart(3,'0') + String(Math.min(r.oomwR,999)).padStart(3,'0') + String(Math.min(r.ddd,999)).padStart(3,'0');

export function standingsCSV(){
  const q = v => /[",\n]/.test(v) ? '"' + String(v).replace(/"/g,'""') + '"' : v;
  const lines = [['Rank','Player','Points','Wins','Losses','OMW%','OOMW%','Sum of squared loss rounds','Konami code','Dropped'].join(',')];
  standings(app.S).forEach(r => lines.push([r.rank, q(r.name), r.pts, r.wins, r.losses, (r.omwR/10).toFixed(1), (r.oomwR/10).toFixed(1), r.ddd, codeOf(r), r.dropped ? 'yes' : ''].join(',')));
  return lines.join('\n');
}

export function viewStandings(){
  if (!app.S.started) return '<div class="card muted">Standings appear once the tournament starts.</div>';
  const rows = standings(app.S), cut = app.S.cut ? app.S.cut.seeds.length : cutTarget();
  const head = '<tr><th>#</th><th>Player</th><th>Pts</th><th>W-L</th><th>Rounds</th><th>OMW%</th><th>OOMW%</th><th>ΣL²</th><th>Code</th></tr>';
  const body = rows.map(r => {
    const code = codeOf(r);
    return `<tr class="${r.rank===cut&&cut?'cutline':''} ${r.dropped?'drop':''}"><td>${r.rank}${r.tied?'<small>*</small>':''}</td><td>${esc(r.name)}${r.dropped?' <small>(dropped)</small>':''}</td><td><b>${r.pts}</b></td><td>${r.wins}-${r.losses}</td><td class="mono">${r.hist.join(' ')}</td><td>${(r.omwR/10).toFixed(1)}</td><td>${(r.oomwR/10).toFixed(1)}</td><td>${r.ddd}</td><td class="mono muted">${code}</td></tr>`;
  }).join('');
  return `<div class="card"><h2>Standings${swissDone()?' (final Swiss)':''}</h2><div class="row" style="margin-bottom:10px"><button class="btn sm" data-a="saveCSV">Save standings (spreadsheet .csv)</button></div><div class="tw"><table>${head}${body}</table></div>
  <p class="muted" style="margin-bottom:0">Order: points → OMW% → OOMW% → ΣL² (higher is better) → head-to-head (2-way ties) → random. <b>*</b> = tied on all numbers. W=win, L=loss, X=double loss, B=bye. “Code” is Konami's AABBBCCCDDD standing number. The gold line is the top-cut line.</p></div>`;
}

export function roundName(r, total){ const left = total - r; return left===1?'Final':left===2?'Semifinals':left===3?'Quarterfinals':'Round of '+Math.pow(2,left); }

export function viewCut(){
  const target = cutTarget();
  if (!app.S.started) return '<div class="card muted">Start the tournament first.</div>';
  if (!target && !app.S.cut) return '<div class="card muted">No top cut is set for this event. The Swiss standings decide the winner.</div>';
  if (!swissDone() && !app.S.cut) return '<div class="card muted">Finish all Swiss rounds first.</div>';
  if (!app.S.cut){
    const seeds = standings(app.S).filter(r => !r.dropped).slice(0, target);
    return `<div class="card"><h2>Top ${seeds.length} seeding</h2><ol>${seeds.map(r => `<li>${esc(r.name)} <small>${r.pts} pts</small></li>`).join('')}</ol>
      <button class="btn pri" data-a="startCut">Start Top ${seeds.length} · single elimination</button></div>`;
  }
  const rounds = cutRounds(app.S), champ = champion();
  const seedNo = id => app.S.cut.seeds.indexOf(id)+1;
  const cols = rounds.map((rd, r) => `<div class="bcol"><h3>${roundName(r, rounds.length)}</h3>` + rd.map((m,i) => {
    const side = (v, id) => id == null ? `<div class="bp empty"><span>TBD</span></div>` :
      `<div class="bp ${m.res===v?'win':m.res?'lose':''}" data-a="cutRes" data-r="${r}" data-i="${i}" data-v="${v}"><span>${esc(app.S.players.find(p=>p.id===id).name)}</span><small>#${seedNo(id)}</small></div>`;
    return `<div class="bm">${side('p1',m.p1)}${side('p2',m.p2)}</div>`;
  }).join('') + '</div>').join('');
  return `<div class="card"><h2>Top ${app.S.cut.seeds.length}</h2>
    ${champ!=null ? `<div class="champ">🏆 ${nameOf(champ)} wins the tournament!</div><div class="row" style="justify-content:center;margin-bottom:8px"><button class="btn" data-a="restartAsk">↻ Run it again with the same players</button></div>` : '<p class="muted">Tap the winner of each match. Matches are best of 3 and can’t end in a double loss.</p>'}
    <div class="bracket">${cols}</div></div>`;
}

export function updateBar(){
  return ui.update ? `<div class="toast upd">A new version is available. <button class="btn sm pri" data-a="applyUpdate">Reload</button> <button class="btn sm" data-a="laterUpdate">Later</button></div>` : '';
}
export function viewRules(){
  return `<div class="card rules"><h2>What this app does</h2><p class="muted" style="margin-top:0">Version ${VERSION} <small data-noi18n>(${BUILD})</small> · <a href="https://github.com/oAhmed990o/ygo-tournaments/blob/main/CHANGELOG.md" target="_blank" rel="noopener">what changed</a></p>
  <h3>From Konami’s Tournament Policy v2.5 (official text)</h3>
  <ul>
   <li>Win = 3 points, loss = 0. Draws no longer exist: a match nobody wins by time is a <b>double loss</b>.</li>
   <li>Swiss rounds and top cut by player count (Tier 1–2 table): 4–8 → 3 rounds; 9–16 → 4 + Top 4; 17–32 → 5 + Top 4; 33–64 → 6 + Top 8; 65–128 → 7 + Top 8.</li>
   <li>Standing number AABBBCCCDDD: points, opponents’ match-win % (one decimal), opponents’ opponents’ match-win % (one decimal), sum of the squares of the rounds you lost.</li>
   <li>Equal numbers: head-to-head result if you played each other, otherwise a random decision (or a playoff match).</li>
   <li>Top cut is single elimination; the final isn’t timed.</li>
  </ul>
  <h3>My assumptions (Konami doesn’t publish these)</h3>
  <ul>
   <li><b>Pairing:</b> Round 1 random. After that, same-points players are paired at random, no rematches, an odd one out is paired down to the next group.</li>
   <li><b>Bye:</b> goes to the lowest-points player who hasn’t had one yet; it counts as a win.</li>
   <li><b>Percentages:</b> a bye counts as a win in that player’s own record, and OOMW is the average of your opponents’ OMW. No 33% floor by default (switchable).</li>
   <li><b>ΣL²:</b> a higher number ranks higher, because the standing number is sorted high to low.</li>
   <li><b>Seeding:</b> 1v8, 4v5, 2v7, 3v6 (standard).</li>
  </ul></div>`;
}

export function viewTournaments(){
  const topJoin = !app.devMode && !app.S.room;   // regular users: the Join box goes first
  const list = Object.values(app.DB.tournaments).sort((a,b) => b.updated - a.updated);
  const rows = list.map(T => {
    const ph = withT(T, phase), ch = withT(T, () => { const c = champion(); return c != null ? nameOf(c) : null; });
    const cur = T.id === app.S.id;
    return `<div class="trow ${cur?'cur':''}"><div><b>${esc(tName(T))}${cur?' <small>(open)</small>':''}</b><small>${T.players.length} players · ${ph}${ch?' · 🏆 '+ch:''} · edited ${fmtDate(T.updated)}</small></div>
      <div class="row">${cur?'':`<button class="btn sm" data-a="openT" data-id="${T.id}">Open</button>`}<button class="btn sm danger" data-a="delAsk" data-id="${T.id}">Delete</button></div></div>`;
  }).join('');
  return (topJoin ? viewSync() : '') + `<div class="card"><h2>Saved tournaments (${list.length})</h2>
    <p class="muted" style="margin-top:0">Every change is saved automatically, even with no internet.</p>
    ${rows}
    <div class="row" style="margin-top:12px"><button class="btn pri" data-a="newT">＋ New tournament</button></div></div>
  <div class="card"><h2>Save files</h2>
    <p class="muted" style="margin-top:0">${store.mode === 'server' ? 'Everything is written to a file on this computer after every change. The launcher also keeps daily copies.'
      : store.mode === 'file' ? `Everything is written to <b>${esc(store.fileName)}</b> after every change.`
      : canLink() ? 'Right now everything is kept in this browser only. Pick a file and the app will write to it after every change.'
      : 'Everything is kept in this browser. Use “Save a copy” now and then, and to send tournaments to a friend.'}</p>
    <div class="row">
      ${canLink() ? `<button class="btn pri" data-a="linkFile">${store.mode === 'file' ? 'Auto-save to another file' : 'Auto-save to a file'}</button>` : ''}
      <button class="btn" data-a="openFile">Open a save file</button>
      <button class="btn" data-a="saveCopy">Save a copy</button>
      <button class="btn" data-a="backup">Copy as text</button><button class="btn" data-a="restore">Paste text</button>
    </div>
    ${ui.fileMsg ? `<p class="muted" style="margin-bottom:0">${esc(ui.fileMsg)}</p>` : ''}
    <input type="file" id="openFileInput" accept=".json,application/json,text/plain" hidden>
  </div>` + (topJoin ? '' : viewSync()) + displayCard() + errorsCard();
}

export function modal(){
  if (!ui.modal) return '';
  let inner = '';
  if (ui.modal === 'del'){ const T = app.DB.tournaments[ui.modalId]; inner = `<h2>Delete this tournament?</h2><p>${esc(T ? tName(T) : '')}</p><p class="muted">Its players, rounds and results will be erased from this device.</p><div class="row"><button class="btn danger" data-a="confirmDel">Delete</button><button class="btn" data-a="close">Cancel</button></div>`; }
  if (ui.modal === 'pick'){
    const {title, cur, opts} = pickInfo(ui.pickKey);
    inner = `<h2>${esc(title)}</h2><div class="plist1">${opts.map(([v,l]) => `<button type="button" class="btn opt ${v===cur?'on':''}" data-a="pickSet" data-v="${v==null?'':v}">${esc(l)}</button>`).join('')}</div><div class="row" style="margin-top:10px"><button class="btn" data-a="close">Cancel</button></div>`;
  }
  if (ui.modal === 'drop'){
    const st = app.S.rounds.length ? computeStats(app.S) : null, pts = p => st ? st[p.id].pts : 0;
    const list = [...app.S.players].sort((a,b) => pts(b)-pts(a) || a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'}));
    inner = `<h2>Drop a player</h2><p class="muted" style="margin-top:0">A dropped player is skipped from the next pairing on and stays in the standings. If their current match has no result yet, they forfeit it and their opponent gets the win.</p><div class="plist1">${list.map(p => `<button type="button" class="btn opt ${p.dropped?'on':''}" data-a="drop" data-id="${p.id}">${esc(p.name)}${st?' · '+pts(p)+' pts':''} — ${p.dropped?'dropped · tap to re-add':'tap to drop'}</button>`).join('')}</div><div class="row" style="margin-top:10px"><button class="btn pri" data-a="close">Done</button></div>`;
  }
  if (ui.modal === 'forget') inner = `<h2>Remove saved player?</h2><p>${esc(ui.modalId)}</p><p class="muted">They disappear from the saved list only. Tournaments they played in are not changed, and typing the name again saves it again.</p><div class="row"><button class="btn danger" data-a="forget">Remove</button><button class="btn" data-a="close">Cancel</button></div>`;
  if (ui.modal === 'restart') inner = `<h2>Restart with the same players</h2><p>${app.S.players.length} players will be kept. Every dropped player comes back, and the settings stay the same.</p><div class="row" style="flex-direction:column;align-items:stretch"><button class="btn pri" data-a="restartCopy">Start a new tournament (keep this one saved)</button><button class="btn danger" data-a="restartReset">Reset this tournament (erase its rounds and results)</button><button class="btn" data-a="close">Cancel</button></div>`;
  if (ui.modal === 'backup') inner = `<h2>Backup</h2><p class="muted">Copy this text somewhere safe (notes, chat). Use Restore to load it back.</p><textarea id="bk" readonly>${esc(ui.backup)}</textarea><div class="row" style="margin-top:8px"><button class="btn pri" data-a="copyBackup">Copy</button><button class="btn" data-a="close">Close</button></div>`;
  if (ui.modal === 'restore') inner = `<h2>Restore from backup</h2><p class="muted">Tournaments in the backup are added; ones with the same id are replaced.</p><textarea id="rs" placeholder="Paste backup text here"></textarea>${ui.err?`<div class="err">${esc(ui.err)}</div>`:''}<div class="row" style="margin-top:8px"><button class="btn pri" data-a="doRestore">Load</button><button class="btn" data-a="close">Cancel</button></div>`;
  return `<div class="modal"><div class="box">${inner}</div></div>`;
}

export function render(){
  const views = {tournaments:viewTournaments, players:viewPlayers, rounds:viewRounds, standings:viewStandings, cut:viewCut, rules:viewRules};
  document.getElementById('app').innerHTML = header() + tabs() + `<main class="${ui.tab==='rounds'?'wide':''}">` + views[ui.tab]() + '</main>' + modal() + bigClock() + updateBar() + undoBar() + (ui.toast ? `<div class="toast">${esc(ui.toast)}</div>` : '');
  tick(); syncEnsure();
  enhance(document.getElementById('app'));
  translate(document.getElementById('app'));
}
