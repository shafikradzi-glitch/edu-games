# Knight Math Arena apps

This folder turns the game (`../KnightMathArena.html`) into apps. You don't have to build anything yourself:
GitHub builds everything automatically (see `.github/workflows/knight-math-arena-app.yml`).

| What | Where players get it | Made by |
| --- | --- | --- |
| Web app (installable, works offline) | https://shafikradzi-glitch.github.io/edu-games/ | `prepare.mjs` + `web/` |
| Windows installer and portable `.exe` | [Latest release](https://github.com/shafikradzi-glitch/edu-games/releases/latest) | `desktop/` (Electron) |
| Android `.apk` | [Latest release](https://github.com/shafikradzi-glitch/edu-games/releases/latest) | `android/` (Capacitor) |

## How updates work

1. Change the game in `../src/` and rebuild `KnightMathArena.html` with `build.ps1` (see `../README.md`).
2. Commit the change to `main` (or merge a pull request).
3. GitHub builds the apps (about 10 minutes), updates the website, and publishes a new release named
   `Knight Math Arena 1.0.<build number>`. You can watch it under the repository's **Actions** tab.
   Players who installed the web app get the new version the next time they open it.

On a pull request the apps are built and tested but not published. To try them, open the run in the
**Actions** tab and download them under **Artifacts**.

## Folder contents

| Path | What it holds |
| --- | --- |
| `prepare.mjs` | Copies the game for the apps; for the web app it adds the manifest, offline service worker and Install button |
| `web/` | Web app files: download page (`landing.html`), `manifest.webmanifest`, `sw.js`, the install button (`install.html`) |
| `icons/` | App icons, made from the game's KayKit Knight model |
| `desktop/` | Windows app: `main.js` opens the game in a window (F11 = full screen) |
| `android/` | Android app: `setup.mjs` creates the Android project, then Gradle builds the APK |
| `test/selftest.cjs` | Checks the web app: game self-tests, installable, works offline |

## Building on your own computer (optional)

Needs [Node.js](https://nodejs.org) 24 or newer.

```powershell
# Windows app: makes release\KnightMathArena-Setup.exe and release\KnightMathArena-Portable.exe
cd knight-math-arena\app\desktop
npm install
node ..\prepare.mjs app www
npm start            # try it in a window
npm run dist         # build the .exe files
```

The Android app also needs [Android Studio](https://developer.android.com/studio):

```powershell
cd knight-math-arena\app\android
npm install
node setup.mjs
npx cap open android   # opens it in Android Studio; use Build > Build APK
```

## Notes

- The Windows app isn't code-signed (that needs a paid certificate), so Windows SmartScreen shows a warning the first time.
  Players click **More info**, then **Run anyway**.
- The Android APK is a "debug" build, which any Android phone can install. Each build gets a new signing key, so to
  update an installed copy, uninstall the old one first. A fixed release key can be added later if needed.
- iPhone and iPad players use the web app (Safari: **Share** > **Add to Home Screen**). An App Store version would
  need a paid Apple developer account.
