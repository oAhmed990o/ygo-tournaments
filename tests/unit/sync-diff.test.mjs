// Field-level sync: only changed paths are sent, and applying them rebuilds the same data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canon, diff, applyOps, fromCanon, normalizeTournament } from '../../src/sync-diff.js';

const T = () => ({
  id: 't1', name: 'Friday', players: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }, { id: 4, name: 'D' }],
  settings: { rounds: 3, cut: 0, floor: 0 }, started: true, warnings: {},
  rounds: [[{ p1: 1, p2: 2, res: null }, { p1: 3, p2: 4, res: null }]], cut: null,
  timer: { round: 0, phase: 'round', running: true, end: 1000, left: 0, roundEnd: 0, tp: {} },
});

test('canon matches what Firebase stores: arrays become index keys, empty parts disappear', () => {
  assert.deepEqual(canon({ a: [1, null, 3], b: {}, c: [], d: null, e: false, f: '' }), { a: { 0: 1, 2: 3 }, e: false, f: '' });
});

test('one reported result is one small change', () => {
  const a = T(), b = T(); b.rounds[0][1].res = 'p2';
  assert.deepEqual(diff(canon(a), canon(b)), { 'rounds/0/1/res': 'p2' });
});

test('two devices changing different tables both keep their change', () => {
  const server = canon(T());
  const phone = T(); phone.rounds[0][0].res = 'p1';
  const laptop = T(); laptop.timer.tp = { 1: { acc: 0, since: 500, held: false } };
  const opsPhone = diff(server, canon(phone)), opsLaptop = diff(server, canon(laptop));
  applyOps(server, opsPhone, true); applyOps(server, opsLaptop, true);
  const merged = normalizeTournament(fromCanon(server));
  assert.equal(merged.rounds[0][0].res, 'p1');
  assert.equal(merged.timer.tp[1].since, 500);
});

test('applying a diff to the old copy gives exactly the new copy', () => {
  const a = T(), b = T();
  b.players.push({ id: 5, name: 'E' }); b.rounds.push([{ p1: 1, p2: 3, res: 'dl' }, { p1: 5, p2: null, res: 'p1' }]);
  b.settings.cut = 4; b.cut = { seeds: [1, 2], results: { '0-0': 'p1' } }; delete b.timer;
  const ops = diff(canon(a), canon(b));
  const rebuilt = normalizeTournament(applyOps(normalizeTournament(fromCanon(canon(a))), ops));
  assert.deepEqual(canon(rebuilt), canon(b));
});

test('removing a player before the start shifts the list and shortens it', () => {
  const a = T(), b = T(); b.players.splice(1, 1);
  const rebuilt = applyOps(fromCanon(canon(a)), diff(canon(a), canon(b)));
  assert.deepEqual(rebuilt.players.map((p) => p.name), ['A', 'C', 'D']);
});

test('no change means nothing to send', () => {
  assert.deepEqual(diff(canon(T()), canon(T())), {});
});
