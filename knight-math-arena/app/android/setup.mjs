// Creates the Android project for Knight Math Arena with Capacitor (needs Node.js 24+).
// Run from this folder:  npm install  then  node setup.mjs
// Afterwards build the APK with:  cd android  then  gradlew assembleDebug   (needs the Android SDK and Java 21)
// The android/ folder this makes is generated, so it is not stored in git.
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const icons = join(here, '..', 'icons');
const run = (cmd) => execSync(cmd, { cwd: here, stdio: 'inherit' });

const version = process.env.APP_VERSION || JSON.parse(readFileSync(join(here, '..', 'desktop', 'package.json'), 'utf8')).version;
const versionCode = parseInt(process.env.APP_VERSION_CODE || '1', 10);

run('node ../prepare.mjs app www');
if (!existsSync(join(here, 'android'))) run('npx cap add android');
run('npx cap sync android');

// App icon and splash screen, made from the Knight icon in ../icons
mkdirSync(join(here, 'assets'), { recursive: true });
copyFileSync(join(icons, 'icon-1024.png'), join(here, 'assets', 'icon-only.png'));
copyFileSync(join(icons, 'android-icon-1024.png'), join(here, 'assets', 'icon-background.png'));
copyFileSync(join(icons, 'android-icon-foreground.png'), join(here, 'assets', 'icon-foreground.png'));
copyFileSync(join(icons, 'android-splash.png'), join(here, 'assets', 'splash.png'));
copyFileSync(join(icons, 'android-splash.png'), join(here, 'assets', 'splash-dark.png'));
run('npx @capacitor/assets generate --android');

// Version shown in Android settings; the build number must go up for updates to install.
const gradle = join(here, 'android', 'app', 'build.gradle');
let g = readFileSync(gradle, 'utf8');
g = g.replace(/versionCode \d+/, 'versionCode ' + versionCode).replace(/versionName "[^"]*"/, 'versionName "' + version + '"');
writeFileSync(gradle, g);
console.log('Android project ready (version ' + version + ', build ' + versionCode + ').');
