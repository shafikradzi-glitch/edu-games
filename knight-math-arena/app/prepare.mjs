// Prepares Knight Math Arena for packaging as an app. Needs only Node.js (no packages).
//
//   node app/prepare.mjs web  <outDir>   -> installable web app (PWA) for GitHub Pages:
//                                           <outDir>/index.html            (download page)
//                                           <outDir>/knight-math-arena/    (the game + manifest + offline service worker)
//   node app/prepare.mjs app  <outDir>   -> plain copy of the game for the Windows and Android apps:
//                                           <outDir>/index.html
//
// The game itself is the single file KnightMathArena.html (rebuild it with build.ps1 after changing src/).
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const gameDir = join(here, '..');
const [target, outDir] = process.argv.slice(2);
if (!['web', 'app'].includes(target) || !outDir) {
  console.error('Usage: node app/prepare.mjs web|app <outDir>');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(join(here, 'desktop', 'package.json'), 'utf8'));
const version = process.env.APP_VERSION || pkg.version;
const game = readFileSync(join(gameDir, 'KnightMathArena.html'), 'utf8');

function insertBefore(html, marker, text, last) {
  const i = last ? html.lastIndexOf(marker) : html.indexOf(marker);
  if (i < 0) throw new Error('Could not find ' + marker + ' in KnightMathArena.html');
  return html.slice(0, i) + text + html.slice(i);
}

rmSync(outDir, { recursive: true, force: true });

if (target === 'app') {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'index.html'), game);
  console.log('App files ready in ' + outDir);
  process.exit(0);
}

// ---------- web (PWA) ----------
const site = outDir;
const www = join(site, 'knight-math-arena');
mkdirSync(join(www, 'icons'), { recursive: true });

const icons = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];
for (const f of icons) copyFileSync(join(here, 'icons', f), join(www, 'icons', f));
copyFileSync(join(here, 'icons', 'icon-192.png'), join(site, 'icon-192.png'));

const head = readFileSync(join(here, 'web', 'head.html'), 'utf8');
const body = readFileSync(join(here, 'web', 'install.html'), 'utf8');
let html = insertBefore(game, '</head>', head, false);
html = insertBefore(html, '</body>', body, true);
writeFileSync(join(www, 'index.html'), html);

copyFileSync(join(here, 'web', 'manifest.webmanifest'), join(www, 'manifest.webmanifest'));

// The cache name changes whenever any file changes, so players get updates automatically.
const hash = createHash('sha256');
hash.update(html);
for (const f of icons) hash.update(readFileSync(join(www, 'icons', f)));
hash.update(readFileSync(join(www, 'manifest.webmanifest')));
const cacheName = 'kma-' + version + '-' + hash.digest('hex').slice(0, 10);
const sw = readFileSync(join(here, 'web', 'sw.js'), 'utf8').replace('@@CACHE@@', cacheName);
writeFileSync(join(www, 'sw.js'), sw);

const landing = readFileSync(join(here, 'web', 'landing.html'), 'utf8').replaceAll('@@VERSION@@', version);
writeFileSync(join(site, 'index.html'), landing);
writeFileSync(join(site, '.nojekyll'), '');

console.log('Web app ready in ' + site + ' (cache ' + cacheName + ')');
