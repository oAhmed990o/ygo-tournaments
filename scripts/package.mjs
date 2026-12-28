// Builds the three downloads from dist/: Ubuntu (with the local save-file server), Windows, and a web folder.
// Usage: npm run build && node scripts/package.mjs   ->  release/*.zip
import { mkdirSync, rmSync, cpSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { pkg } from './version.mjs';

const OUT = 'release', NAME = 'yugioh-tournament-manager', V = pkg.version;
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
const app = readdirSync('dist').filter((f) => !f.startsWith('next'));
function pack(kind, withAppDir, extras) {
  const root = `${OUT}/${kind}/${NAME}`;
  const appDir = withAppDir ? `${root}/app` : root;
  mkdirSync(appDir, { recursive: true });
  for (const f of app) cpSync(`dist/${f}`, `${appDir}/${f}`, { recursive: true });
  if (extras) cpSync(extras, root, { recursive: true });
  execSync(`cd ${OUT}/${kind} && zip -qr ../${NAME}-${kind}-${V}.zip ${NAME}`);
  rmSync(`${OUT}/${kind}`, { recursive: true, force: true });
  console.log('made', `${OUT}/${NAME}-${kind}-${V}.zip`);
}
pack('ubuntu', true, 'packaging/ubuntu');
pack('windows', true, 'packaging/windows');
pack('web', false, null);
