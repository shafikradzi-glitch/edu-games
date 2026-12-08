# Knight Math Arena

A small 3D maths game for children aged 10 to 12. A Knight fights a Skeleton Army across six themed stages by solving addition and subtraction problems.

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

## Stages

Each level has its own place, built from KayKit models, with its own sky, light and ground colours:

| Level | Stage | What is there |
| --- | --- | --- |
| 1 | Forest Gate | Trees, bushes, rocks and a training target |
| 2 | Village Square | Houses, a tavern, market, well and windmill |
| 3 | Old Bridge | A river with a bridge, a watermill and lily pads |
| 4 | Bone Yard | Ruined houses, broken fences and blue lanterns at dusk |
| 5 | Castle Ruins | Castle walls, a gate and towers |
| 6 | Skeleton King's Hall | A castle at night lit by flickering torches |

Props are placed away from the fighting path, so nothing stands between the Knight and the skeleton.

## Camera

The camera always keeps the Knight and the skeleton in view, from any angle:

- **Drag or swipe** on the scene to turn the camera around the fight and tilt it up or down.
- **Pinch or mouse wheel** to zoom in and out.
- **Arrow keys** turn and tilt, **+ / -** zoom, **C** resets the view.
- The buttons on the left turn the camera left or right, or reset it.

If a tree or wall gets between the camera and a fighter, it turns see-through until the view is clear again.

## Tests

Open the game with `#selftest` at the end of the address (for example `KnightMathArena.html#selftest`). It runs 89 checks: question generation for every level, scoring, levels, game over, winning, replay, pause, the on-screen layout, the camera controls, and the six stages. For each stage it checks that no prop stands on the fighting path and, from 648 camera angles, that both fighters stay on screen and any prop in the way turns see-through. Add `#selftest-no3d` to skip the 3D checks. The tab title shows `TESTS PASS` or `TESTS FAIL`.

## Changing the game

| File | What it holds |
| --- | --- |
| `src/logic.js` | Levels, question types, timers and scoring |
| `src/app.js` | Screens, controls, 3D scene, camera, animations and sound |
| `src/stages.js` | The six stage layouts and the camera framing maths |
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
