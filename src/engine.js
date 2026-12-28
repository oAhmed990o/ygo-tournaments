// Konami Tournament Policy rules: round counts, Swiss pairing, points, tie-breakers and top cut.
// Pure functions with no screen or storage code, so they can be tested on their own.

// ---------- Konami Tournament Policy v2.5 (Tier 1-2): Swiss rounds + top cut by player count ----------
export const SWISS_TABLE = [[8,3,0],[16,4,4],[32,5,4],[64,6,8],[128,7,8],[256,8,8],[512,9,8],[1024,10,8],[2048,11,8],[Infinity,12,0]];

export function suggest(n){ for (const [max,rounds,cut] of SWISS_TABLE) if (n <= max) return {rounds,cut}; }

export const key = (a,b) => a < b ? a+'-'+b : b+'-'+a;

export function shuffle(arr, rng = Math.random){
  const a = arr.slice();
  for (let i = a.length-1; i > 0; i--){ const j = Math.floor(rng()*(i+1)); [a[i],a[j]] = [a[j],a[i]]; }
  return a;
}

export const avg = xs => xs.length ? xs.reduce((s,x)=>s+x,0)/xs.length : 0;

// Per-player numbers needed for points + tie-breakers
export function computeStats(S){
  const st = {};
  for (const p of S.players) st[p.id] = {id:p.id, wins:0, losses:0, played:0, byes:0, opps:[], lossRounds:[], beat:new Set(), hist:S.rounds.map(()=> '-')};
  S.rounds.forEach((rd, ri) => rd.forEach(m => {
    if (m.p2 == null){ const a = st[m.p1]; a.wins++; a.played++; a.byes++; a.hist[ri] = 'B'; return; }
    if (m.res == null) return;                       // not reported yet
    const a = st[m.p1], b = st[m.p2];
    a.played++; b.played++; a.opps.push(m.p2); b.opps.push(m.p1);
    if (m.res === 'p1'){ a.wins++; b.losses++; a.beat.add(m.p2); a.hist[ri]='W'; b.hist[ri]='L'; b.lossRounds.push(ri+1); }
    else if (m.res === 'p2'){ b.wins++; a.losses++; b.beat.add(m.p1); b.hist[ri]='W'; a.hist[ri]='L'; a.lossRounds.push(ri+1); }
    else { a.losses++; b.losses++; a.hist[ri]='X'; b.hist[ri]='X'; a.lossRounds.push(ri+1); b.lossRounds.push(ri+1); } // double loss
  }));
  const floor = (S.settings && S.settings.floor) || 0;
  const mwp = id => st[id].played ? st[id].wins / st[id].played : 0;   // = (3*wins)/(3*rounds)
  const fm = id => Math.max(floor, mwp(id));
  for (const id in st){ st[id].pts = 3*st[id].wins; st[id].omw = avg(st[id].opps.map(fm)); }
  for (const id in st){
    const s = st[id];
    s.oomw = avg(s.opps.map(o => st[o].omw));
    s.omwR = Math.round(s.omw*1000 + 1e-9);          // percent to one decimal (726 = 72.6%)
    s.oomwR = Math.round(s.oomw*1000 + 1e-9);
    s.ddd = s.lossRounds.reduce((t,r)=>t+r*r, 0);    // sum of squares of rounds lost
  }
  return st;
}

// Ranking: points > OMW% > OOMW% > sum of squared loss rounds > head-to-head (2-way tie) > random
export function standings(S){
  const st = computeStats(S);
  const rows = S.players.map(p => ({...st[p.id], name:p.name, dropped:p.dropped, rand:p.rand}));
  const k = r => r.pts+'|'+r.omwR+'|'+r.oomwR+'|'+r.ddd;
  const size = {}; rows.forEach(r => size[k(r)] = (size[k(r)]||0)+1);
  rows.sort((a,b) => (b.pts-a.pts) || (b.omwR-a.omwR) || (b.oomwR-a.oomwR) || (b.ddd-a.ddd) || (() => {
    if (size[k(a)] === 2){ if (a.beat.has(b.id)) return -1; if (b.beat.has(a.id)) return 1; }
    return b.rand - a.rand;
  })());
  rows.forEach((r,i) => { r.rank = i+1; r.tied = size[k(r)] > 1; });
  return rows;
}

// ---------- Swiss pairing ----------
export function pairRound(S, rng = Math.random){
  const st = computeStats(S);
  const active = S.players.filter(p => !p.dropped).map(p => p.id);
  const played = new Set(), hadBye = new Set();
  S.rounds.forEach(rd => rd.forEach(m => { if (m.p2 == null) hadBye.add(m.p1); else played.add(key(m.p1,m.p2)); }));
  const pts = id => st[id].pts;
  const ordered = ids => {                           // group by points (high→low), random inside a group
    const g = new Map();
    ids.forEach(id => { if (!g.has(pts(id))) g.set(pts(id), []); g.get(pts(id)).push(id); });
    return [...g.keys()].sort((a,b)=>b-a).flatMap(k => shuffle(g.get(k), rng));
  };
  const solve = (list, allowRematch) => {            // backtracking: nearest-score opponent, never a rematch
    let steps = 0;
    const rec = l => {
      if (!l.length) return [];
      if (++steps > 200000) return null;
      const a = l[0];
      for (let i = 1; i < l.length; i++){
        const b = l[i];
        if (!allowRematch && played.has(key(a,b))) continue;
        const r = rec(l.filter((_,j) => j !== 0 && j !== i));
        if (r) return [[a,b], ...r];
      }
      return null;
    };
    return rec(list);
  };
  let byeId = null, pairs = null, warning = '';
  if (active.length % 2 === 1){
    // BYE: lowest points, nobody gets a 2nd bye before everyone has had one, random among equals
    const noBye = active.filter(id => !hadBye.has(id));
    const pool = noBye.length ? noBye : active;
    const lowFirst = [...new Set(pool.map(pts))].sort((a,b)=>a-b).flatMap(p => shuffle(pool.filter(id => pts(id) === p), rng));
    for (const c of lowFirst){
      const r = solve(ordered(active.filter(id => id !== c)), false);
      if (r){ byeId = c; pairs = r; break; }
    }
    if (!pairs){
      byeId = lowFirst[0];
      pairs = solve(ordered(active.filter(id => id !== byeId)), true);
      warning = 'No pairing without a rematch exists this round, so a rematch was allowed.';
    }
  } else {
    const list = ordered(active);
    pairs = solve(list, false);
    if (!pairs){ pairs = solve(list, true); warning = 'No pairing without a rematch exists this round, so a rematch was allowed.'; }
  }
  const matches = pairs.sort((x,y) => (pts(y[0])+pts(y[1])) - (pts(x[0])+pts(x[1]))).map(([a,b]) => ({p1:a, p2:b, res:null}));
  if (byeId != null) matches.push({p1:byeId, p2:null, res:'p1'});
  return {matches, warning};
}

// ---------- Top cut (single elimination, seeds 1v8, 4v5, 2v7, 3v6 ...) ----------
export function seedOrder(n){ let o = [1,2]; while (o.length < n){ const m = o.length*2; o = o.flatMap(s => [s, m+1-s]); } return o; }

export const winnerOf = m => m.res === 'p1' ? m.p1 : m.res === 'p2' ? m.p2 : null;

export function cutRounds(S){
  const c = S.cut; if (!c) return [];
  const n = c.seeds.length, order = seedOrder(n);
  let cur = [];
  for (let i = 0; i < n; i += 2) cur.push({p1:c.seeds[order[i]-1], p2:c.seeds[order[i+1]-1]});
  const rounds = [];
  for (let r = 0; ; r++){
    const ms = cur.map((m,i) => ({...m, res:c.results[r+'-'+i] || null}));
    rounds.push(ms);
    if (ms.length === 1) break;
    cur = [];
    for (let i = 0; i < ms.length; i += 2) cur.push({p1:winnerOf(ms[i]), p2:winnerOf(ms[i+1])});
  }
  return rounds;
}

export function maxCut(activeCount){ let p = 1; while (p*2 <= activeCount) p *= 2; return p; }
