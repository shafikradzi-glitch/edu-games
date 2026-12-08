# Knight Math Arena

A small 3D maths game for children aged 10 to 12. A Knight defends the forest arena from a Skeleton Army by solving addition and subtraction problems.

## Play or install

- **Play in the browser or install it as an app (phones, tablets, computers):** https://shafikradzi-glitch.github.io/edu-games/
  - Android or Chrome/Edge on a computer: tap **Install game** on the title screen.
  - iPhone or iPad: open the page in Safari, tap **Share**, then **Add to Home Screen**.
  - After the first visit it works offline.
- **Download the app file** from the [latest release](https://github.com/shafikradzi-glitch/edu-games/releases/latest):
  - `KnightMathArena-Setup.exe`: Windows installer (adds a desktop shortcut).
  - `KnightMathArena-Portable.exe`: Windows, runs without installing (good for school PCs and USB sticks).
  - `KnightMathArena.apk`: Android. Open it on the phone and allow installing unknown apps when asked.
  - `KnightMathArena.html`: one self-contained file that runs in any modern browser, offline.

Windows may say "Windows protected your PC" because the app isn't signed: click **More info**, then **Run anyway**.
How the apps are built is explained in [`app/README.md`](app/README.md).

## How it plays

- A skeleton walks toward the Knight carrying a maths problem. Tap the right answer (or press 1 to 4) before it arrives.
- A right answer makes the Knight strike. Faster answers and answers in a row earn bonus points.
- A wrong answer or running out of time costs one of 5 hearts, and a tip shows how to work the sum out.
- There are 6 levels: sums up to 20, two-digit numbers, carrying and borrowing, missing numbers, three-digit numbers, then a mixed level with two-step sums. Each new level gives back 1 heart.
- The game has a Normal or Relaxed timer, pause, sound on/off, a best score and a Play again button.

## Tests

Open the game with `#selftest` at the end of the address (for example `KnightMathArena.html#selftest`). It runs 63 checks: question generation for every level, scoring, levels, game over, winning, replay, pause and the on-screen layout. The tab title shows `TESTS PASS` or `TESTS FAIL`.

## Changing the game

| File | What it holds |
| --- | --- |
| `src/logic.js` | Levels, question types, timers and scoring |
| `src/app.js` | Screens, controls, 3D scene, animations and sound |
| `src/style.css` | Layout, including the phone and landscape layouts |
| `src/index.html` | Page structure and text |
| `src/selftest.js` | The built-in tests |
| `assets/` | KayKit models and animations used in the game |
| `vendor/` | three.js r147 (MIT licence) |
| `app/` | Web app, Windows app and Android app packaging ([details](app/README.md)) |

After editing, rebuild the single HTML file on Windows:

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

## Credits

- 3D models and animations: [KayKit](https://kaylousberg.com) by Kay Lousberg, CC0 licence (see `assets/KayKit_License.txt`).
- 3D library: [three.js](https://threejs.org), MIT licence (see `vendor/LICENSE`).
- The companion Godot 4.0 combat arena project uses the same models.
