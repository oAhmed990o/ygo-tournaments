// Replays every event in tests/fixtures/events through the rules engine and compares the standings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { standings } from '../../src/engine.js';

const dir = new URL('../fixtures/events/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));

function toTournament(ev) {
  const ids = new Map(ev.players.map((n, i) => [n, i + 1]));
  const id = (n) => { if (!ids.has(n)) throw new Error(`"${n}" is not in players`); return ids.get(n); };
  const dropped = new Set(ev.dropped || []);
  return {
    players: ev.players.map((n, i) => ({ id: i + 1, name: n, dropped: dropped.has(n), rand: 0 })),
    settings: { floor: 0, ...(ev.settings || {}) },
    rounds: ev.rounds.map((rd) => rd.map(([a, b, w]) => ({
      p1: id(a), p2: b == null ? null : id(b),
      res: b == null ? 'p1' : w === 'double loss' ? 'dl' : w === a ? 'p1' : w === b ? 'p2' : (() => { throw new Error(`winner "${w}" did not play ${a} vs ${b}`); })(),
    }))),
  };
}

for (const f of files) {
  const ev = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  test(`fixture: ${ev.name || f}`, () => {
    const rows = standings(toTournament(ev));
    assert.equal(rows.length, ev.expected.length, 'number of players in the standings');
    ev.expected.forEach((exp, i) => {
      const r = rows[i], where = `rank ${i + 1}`;
      assert.equal(r.name, exp.name, `${where}: player`);
      assert.equal(r.pts, exp.points, `${where} (${exp.name}): points`);
      if (exp.omw != null) assert.equal(r.omwR / 10, exp.omw, `${where} (${exp.name}): OMW%`);
      if (exp.oomw != null) assert.equal(r.oomwR / 10, exp.oomw, `${where} (${exp.name}): OOMW%`);
      if (exp.code != null) {
        const code = String(Math.min(r.pts, 99)).padStart(2, '0') + String(r.omwR).padStart(3, '0') + String(r.oomwR).padStart(3, '0') + String(Math.min(r.ddd, 999)).padStart(3, '0');
        assert.equal(code, exp.code, `${where} (${exp.name}): standing code`);
      }
    });
  });
}
