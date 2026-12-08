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

- Before the first game the child **picks a hero**: the Knight (sword and shield), the Mage (magic wand), the Barbarian (giant axe), the Ranger (bow and arrows) or the Rogue (twin daggers). Each hero shows a 3D portrait and tries out its attack on a training target. The hero can be changed any time with the **Hero** button on the map.
- Each hero attacks in its own way: the Mage casts a glowing magic bolt from the tip of the wand to the enemy, the Ranger shoots arrows, the Barbarian's axe hits with a ground shockwave, and the Knight and Rogue strike with coloured slashes. Answer streaks make the attacks bigger.
- The first time, a short **training fight** against a practice dummy shows how to answer, what happens after a mistake, and how the timer works. It can be replayed from the title screen.
- A skeleton walks toward the Knight carrying a maths problem. Tap the right answer (or press 1 to 4) before it arrives.
- A right answer makes the Knight strike. Faster answers and answers in a row earn bonus points.
- A wrong answer or running out of time costs one of 5 hearts. The feedback card shows the answer the child picked and why it was tempting, then a tip and one similar practice question (no heart lost).
- There are 6 stages: sums up to 20, two-digit numbers, carrying and borrowing, missing numbers, three-digit numbers, then a mixed stage with two-step sums.
- Each stage ends with a **boss**: a Skeleton Captain with an axe and shield who takes several right answers to beat. Stage 6 ends with the **Skeleton King** himself, with a gold crown and purple cloak, who asks two-step and missing-number questions.
- The game has a Normal or Relaxed timer, pause, sound on/off and a Play again button.

## Map, stars and armoury

- The **stage map** is a 3D island model of the kingdom, built from the same KayKit models as the stages: six areas (forest, village, river with a bridge, graveyard, castle ruins and the King's castle) joined by one road that ends at a throne. The 3D Knight stands at the stage he last fought. When a stage is cleared he walks along the road to the next area, the road behind him turns gold, and the next stage opens. After the King he walks on to the throne. On small screens the stage names shrink to stars (or just the numbered markers) so nothing overlaps.
- Any open stage can be replayed at any time, so there is no restart from Level 1.
- Each stage earns up to **3 stars for accuracy**, not speed: no mistakes gives 3 stars, up to 2 mistakes gives 2, otherwise 1.
- The **armoury** holds 11 pieces of knight gear (capes, shields and weapons). Each one is earned by playing (beating a boss, collecting stars or a flawless stage), never bought or random. Each piece is shown as a 3D picture drawn from the game models (capes are shown on the Knight). The gear is worn by the Knight; capes also show on the other heroes who wear one, and the armoury says how to earn each locked piece.
- Progress is saved on the device.

## Stages

Each stage has its own place, built from KayKit models, with its own sky, light and ground colours:

| # | Stage | What is there |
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

Open the game with `#selftest` at the end of the address (for example `KnightMathArena.html#selftest`). It runs 204 checks: question generation and tips for every level, mistake reasons and similar practice questions, stage and boss rules, stars, saved progress and gear unlocks, the hero choice and each hero's attack and effects, the training fight, the 3D kingdom map and the Knight's walk between areas, the armoury screen and its 3D item pictures, the mistake-and-practice flow, playing through all six stages, pause, the on-screen layout, the camera controls (including framing the bigger bosses), the six stages, and that the Knight never hides the skeleton when he strikes. For each stage it checks that no prop stands on the fighting path and, from 648 camera angles, that both fighters stay on screen and any prop in the way turns see-through. Add `#selftest-no3d` to skip the 3D checks. The tab title shows `TESTS PASS` or `TESTS FAIL`.

## Changing the game

| File | What it holds |
| --- | --- |
| `src/logic.js` | Levels, bosses, question types, mistake reasons, timers, scoring, stars, gear and saved progress |
| `src/app.js` | Screens (map, armoury, training), controls, 3D scene, bosses, camera, animations and sound |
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
