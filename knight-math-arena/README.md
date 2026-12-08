# Knight Math Arena

A small 3D maths game for children aged 10 to 12. A Knight defends the forest arena from a Skeleton Army by solving addition and subtraction problems.

**Play:** download `KnightMathArena.html` and open it in any modern browser, on a computer or a phone. It is one self-contained file and works offline.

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

After editing, rebuild the single HTML file on Windows:

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

## Credits

- 3D models and animations: [KayKit](https://kaylousberg.com) by Kay Lousberg, CC0 licence (see `assets/KayKit_License.txt`).
- 3D library: [three.js](https://threejs.org), MIT licence (see `vendor/LICENSE`).
- The companion Godot 4.0 combat arena project uses the same models.
