// Field-level sync helpers. Pure functions, unit-tested in tests/unit/sync-diff.test.mjs.
//
// Firebase stores data as a tree of objects: arrays become objects keyed "0", "1", …, and empty
// objects, empty arrays and nulls are not stored at all. To compare our data with the server's
// we first bring both into that same "canonical" shape, then list only the paths that differ.
// Sending just those paths means two judges editing different tables never overwrite each other.

const isObj = (v) => v !== null && typeof v === 'object';

/** Brings a value into Firebase's shape: arrays -> index-keyed objects, no null/undefined/empty containers. */
export function canon(v) {
  if (Array.isArray(v)) v = Object.fromEntries(v.map((x, i) => [String(i), x]));
  if (!isObj(v)) return v === undefined ? null : v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    const c = canon(x);
    if (c === null || (isObj(c) && Object.keys(c).length === 0)) continue;
    out[k] = c;
  }
  return out;
}

/** Paths whose values differ between two canonical trees, as { "a/b/c": newValue or null }. */
export function diff(a, b, prefix = '', out = {}) {
  if (isObj(a) && isObj(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], prefix ? prefix + '/' + k : k, out);
    return out;
  }
  const same = isObj(a) || isObj(b) ? false : a === b || (a == null && b == null);
  if (!same) out[prefix] = b === undefined ? null : b;
  return out;
}

/** Turns index-keyed objects back into arrays (what our code expects), recursively. */
export function fromCanon(v) {
  if (!isObj(v)) return v;
  if (Array.isArray(v)) return v.map(fromCanon);
  const keys = Object.keys(v);
  if (keys.length && keys.every((k) => /^\d+$/.test(k))) {
    const arr = [];
    for (const k of keys) arr[Number(k)] = fromCanon(v[k]);
    return arr;
  }
  return Object.fromEntries(keys.map((k) => [k, fromCanon(v[k])]));
}

/** Writes path updates into a tree. canonical=true keeps index-keyed objects (for the stored copy of the server). */
export function applyOps(target, ops, canonical = false) {
  for (const [path, value] of Object.entries(ops)) {
    const parts = path.split('/').filter(Boolean);
    if (!parts.length) continue;
    let cur = target;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (!isObj(cur[p])) {
        if (value === null) { cur = null; break; }   // deleting inside something that is already gone
        cur[p] = !canonical && /^\d+$/.test(parts[i + 1]) ? [] : {};
      }
      cur = cur[p];
    }
    if (!cur) continue;
    const last = parts[parts.length - 1];
    if (value === null) {
      if (Array.isArray(cur) && Number(last) === cur.length - 1) cur.length = cur.length - 1;
      else delete cur[last];
    } else cur[last] = canonical ? canon(value) : fromCanon(value);
  }
  return target;
}

/** Fills in the parts Firebase leaves out (empty lists and objects) so the app can use a tournament from the server. */
export function normalizeTournament(t) {
  t.players = (t.players || []).filter(Boolean);
  t.rounds = (t.rounds || []).map((rd) => (rd || []).filter(Boolean));
  t.settings = t.settings || { rounds: null, cut: null, floor: 0 };
  t.warnings = t.warnings || {};
  t.started = !!t.started;
  t.cut = t.cut || null;
  if (t.cut) { t.cut.seeds = t.cut.seeds || []; t.cut.results = t.cut.results || {}; }
  if (t.timer) { t.timer.tp = t.timer.tp || {}; t.timer.done = t.timer.done || {}; }
  return t;
}
