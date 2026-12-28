// Gives the unit tests the rules engine module, plus a repeatable random generator.
export * from '../../src/engine.js';

export function lcg(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}
