// After the build: give the offline worker a cache name unique to this release,
// so every published version replaces old cached copies without anyone bumping a number by hand.
import { readFileSync, writeFileSync } from 'node:fs';
import { BUILD, CHANNEL } from './version.mjs';

const f = new URL('../dist/sw.js', import.meta.url);
const src = readFileSync(f, 'utf8');
if (!src.includes("'ytm-__BUILD__'")) throw new Error('sw.js has no __BUILD__ placeholder');
writeFileSync(f, src.replace("'ytm-__BUILD__'", `'ytm-${CHANNEL}-${BUILD}'`));
console.log('offline cache name:', `ytm-${CHANNEL}-${BUILD}`);
