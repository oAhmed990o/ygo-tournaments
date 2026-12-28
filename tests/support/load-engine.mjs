// Loads the tournament rules engine out of the app file, so unit tests check exactly the code users run.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const APP_FILE = process.env.APP_FILE ? resolve(process.env.APP_FILE) : resolve(root, 'index.html');

export function loadEngine(file = APP_FILE) {
  const html = readFileSync(file, 'utf8');
  const parts = html.split('/*ENGINE_START*/');
  if (parts.length < 2) throw new Error('Engine markers not found in ' + file);
  const code = parts[1].split('/*ENGINE_END*/')[0];
  return new Function(code + '; return {SWISS_TABLE,suggest,shuffle,computeStats,standings,pairRound,seedOrder,cutRounds,maxCut,winnerOf};')();
}

// Small deterministic random generator so simulated tournaments are repeatable.
export function lcg(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}
