// Unit tests for the Konami-style rules engine: round counts, pairings, points, tie-breakers, top cut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../../src/engine.js';
import { lcg } from '../support/load-engine.mjs';


const mk = (id) => ({ id, name: 'P' + id, dropped: false, rand: 0 });

test('rounds and top cut follow the Konami table (Tier 1-2)', () => {
  const cases = [[4, 3, 0], [8, 3, 0], [9, 4, 4], [16, 4, 4], [17, 5, 4], [32, 5, 4], [33, 6, 8], [64, 6, 8], [65, 7, 8], [128, 7, 8], [129, 8, 8], [256, 8, 8], [257, 9, 8], [513, 10, 8], [1025, 11, 8], [2049, 12, 0]];
  for (const [n, rounds, cut] of cases) {
    const s = E.suggest(n);
    assert.equal(s.rounds, rounds, `${n} players: rounds`);
    assert.equal(s.cut, cut, `${n} players: cut`);
  }
});

test('top cut seeding is 1v8, 4v5, 2v7, 3v6', () => {
  assert.deepEqual(E.seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual(E.seedOrder(4), [1, 4, 2, 3]);
});

function simulate(n, rounds, seed, withDrop) {
  const rng = lcg(seed);
  const S = { players: Array.from({ length: n }, (_, i) => ({ id: i + 1, name: 'P' + (i + 1), dropped: false, rand: rng() })), settings: { floor: 0 }, rounds: [] };
  const strength = S.players.map(() => rng());
  let warned = 0;
  for (let r = 0; r < rounds; r++) {
    if (withDrop && r === 2) S.players[0].dropped = true;
    const { matches, warning } = E.pairRound(S, rng);
    if (warning) warned++;
    const seen = new Set();
    for (const m of matches) {
      assert.ok(!seen.has(m.p1) && (m.p2 == null || !seen.has(m.p2)), `player paired twice (n=${n}, round ${r + 1})`);
      seen.add(m.p1); if (m.p2 != null) seen.add(m.p2);
      if (m.p2 != null) {
        const pa = strength[m.p1 - 1] / (strength[m.p1 - 1] + strength[m.p2 - 1]);
        m.res = rng() < 0.04 ? 'dl' : (rng() < pa ? 'p1' : 'p2');
      }
    }
    assert.equal(seen.size, S.players.filter((p) => !p.dropped).length, `everyone active is paired (n=${n}, round ${r + 1})`);
    S.rounds.push(matches);
  }
  return { S, warned };
}

test('simulated Swiss events: no double pairing, no unwarned rematch, no repeat bye, standings sorted', () => {
  let forced = 0;
  for (const n of [4, 5, 6, 7, 8, 9, 12, 15, 16, 17, 24, 31, 32, 33, 64]) {
    for (let seed = 1; seed <= 40; seed++) {
      const rounds = Math.min(E.suggest(n).rounds, n - 1);
      const { S, warned } = simulate(n, rounds, seed * 7 + n, seed % 3 === 0);
      forced += warned;
      const pairs = new Set(); const byes = []; let rematches = 0;
      S.rounds.forEach((rd) => rd.forEach((m) => {
        if (m.p2 == null) { byes.push(m.p1); return; }
        const k = Math.min(m.p1, m.p2) + '-' + Math.max(m.p1, m.p2);
        if (pairs.has(k)) rematches++; pairs.add(k);
      }));
      if (!warned) assert.equal(rematches, 0, `rematch without a warning (n=${n}, seed=${seed})`);
      assert.equal(new Set(byes).size, byes.length, `a player got two byes (n=${n}, seed=${seed})`);
      const st = E.standings(S);
      assert.equal(st.length, n);
      for (let i = 1; i < st.length; i++) assert.ok(st[i - 1].pts >= st[i].pts, 'standings sorted by points');
    }
  }
  assert.ok(forced < 20, 'forced rematches stay rare: ' + forced);
});

test('points, OMW% and sum of squared loss rounds on a hand-checked event', () => {
  const S = { players: [1, 2, 3, 4].map(mk), settings: { floor: 0 }, rounds: [
    [{ p1: 1, p2: 2, res: 'p1' }, { p1: 3, p2: 4, res: 'p1' }],
    [{ p1: 1, p2: 3, res: 'p1' }, { p1: 2, p2: 4, res: 'p1' }],
    [{ p1: 1, p2: 4, res: 'p2' }, { p1: 2, p2: 3, res: 'p1' }],
  ] };
  const st = E.computeStats(S);
  assert.deepEqual([1, 2, 3, 4].map((i) => st[i].pts), [6, 6, 3, 3]);
  // P1's opponents: P2 (2/3), P3 (1/3), P4 (1/3) -> 44.4%
  assert.equal(st[1].omwR, 444);
  // P1 lost round 3 -> 3² = 9 ; P2 lost round 1 -> 1² = 1
  assert.equal(st[1].ddd, 9);
  assert.equal(st[2].ddd, 1);
  // tied on points and OMW: the later loss ranks higher
  const order = E.standings(S).map((r) => r.id);
  assert.equal(order[0], 1);
  assert.equal(order[1], 2);
});

test('double loss gives both players 0 points and a loss', () => {
  const S = { players: [1, 2].map(mk), settings: { floor: 0 }, rounds: [[{ p1: 1, p2: 2, res: 'dl' }]] };
  const st = E.computeStats(S);
  assert.equal(st[1].pts, 0); assert.equal(st[2].pts, 0);
  assert.equal(st[1].losses, 1); assert.equal(st[2].losses, 1);
});

test('a bye counts as a win for the player but is left out of opponents\u2019 averages', () => {
  const S = { players: [1, 2, 3].map(mk), settings: { floor: 0 }, rounds: [
    [{ p1: 1, p2: 2, res: 'p1' }, { p1: 3, p2: null, res: 'p1' }],
  ] };
  const st = E.computeStats(S);
  assert.equal(st[3].pts, 3);
  assert.equal(st[3].wins, 1);
  assert.equal(st[3].opps.length, 0);
});

test('top cut bracket advances winners', () => {
  const C = { players: Array.from({ length: 8 }, (_, i) => mk(i + 1)), cut: { seeds: [1, 2, 3, 4, 5, 6, 7, 8], results: {} } };
  let rds = E.cutRounds(C);
  assert.equal(rds.length, 3);
  assert.equal(rds[0][0].p1, 1); assert.equal(rds[0][0].p2, 8);
  C.cut.results['0-0'] = 'p1'; C.cut.results['0-1'] = 'p2';
  rds = E.cutRounds(C);
  assert.equal(rds[1][0].p1, 1); assert.equal(rds[1][0].p2, 5);
});
