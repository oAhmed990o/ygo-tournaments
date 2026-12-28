// One place that decides the version label: package.json version + the commit it was built from.
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

export const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
let sha = process.env.GITHUB_SHA ? process.env.GITHUB_SHA.slice(0, 7) : '';
if (!sha) { try { sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { sha = 'local'; } }
export const BUILD = `${pkg.version}-${sha}`;
export const CHANNEL = process.env.CHANNEL || 'live';   // 'next' for the test version
