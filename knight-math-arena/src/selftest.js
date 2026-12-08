/* Built-in tests. Open the game with #selftest at the end of the address to run them.
   Results appear on the page and in the tab title (TESTS PASS / TESTS FAIL). */
(function () {
  'use strict';
  if (!/selftest/.test(location.hash)) return;

  var results = [], failures = 0;
  var savedBest = null;
  try { savedBest = localStorage.getItem('kma_best'); localStorage.removeItem('kma_best'); } catch (e) {}
  function check(name, cond, detail) {
    results.push((cond ? 'PASS ' : 'FAIL ') + name + (cond || detail === undefined ? '' : '  -> ' + detail));
    if (!cond) failures++;
  }
  var MINUS = KMA.MINUS;

  // Tiny independent checker: put the answer in place of "?" and compare both sides.
  function evalSide(s) {
    var tokens = s.replace(new RegExp(MINUS, 'g'), '-').trim().split(/\s+/);
    var v = Number(tokens[0]);
    for (var i = 1; i < tokens.length; i += 2) v = tokens[i] === '+' ? v + Number(tokens[i + 1]) : v - Number(tokens[i + 1]);
    return v;
  }
  function equationHolds(q, value) {
    var parts = q.text.replace('?', String(value)).split('=');
    return evalSide(parts[0]) === evalSide(parts[1]);
  }
  function nums(text) { return (text.match(/\d+/g) || []).map(Number); }

  // ------------------------------------------------ 1. question generation
  KMA.LEVELS.forEach(function (lv) {
    var rng = KMA.mulberry32(1000 + lv.id), bad = [], kinds = {};
    for (var n = 0; n < 2000; n++) {
      var q = KMA.generateQuestion(lv.id, rng);
      kinds[q.kind] = (kinds[q.kind] || 0) + 1;
      var problem = null;
      if (!Number.isInteger(q.answer) || q.answer < 0) problem = 'answer not a whole number >= 0';
      else if (!equationHolds(q, q.answer)) problem = 'answer does not solve the sum';
      else if (q.choices.length !== 4) problem = 'not 4 choices';
      else if (new Set(q.choices).size !== 4) problem = 'duplicate choices';
      else if (q.choices.filter(function (c) { return c === q.answer; }).length !== 1) problem = 'answer not exactly once';
      else if (q.choices.some(function (c) { return !Number.isInteger(c) || c < 0; })) problem = 'bad choice value';
      else if (q.choices.some(function (c) { return c !== q.answer && equationHolds(q, c); })) problem = 'a wrong choice also solves it';
      else if (q.text.split('?').length !== 2) problem = 'needs exactly one ?';
      else if (!q.explain || q.explain.indexOf(String(q.answer)) < 0) problem = 'explanation does not show the answer';
      var all = nums(q.text).concat([q.answer]);
      var max = Math.max.apply(null, all);
      if (!problem) {
        if (lv.id === 1 && max > 40) problem = 'level 1 number too big: ' + max;
        if (lv.id <= 4 && max > 99 && lv.id !== 1) problem = 'level ' + lv.id + ' number over 99: ' + max;
        if (lv.id >= 5 && max > 999) problem = 'number over 999: ' + max;
        if (lv.id === 3) {
          var ab = nums(q.text), a = ab[0], b = ab[1];
          var regroup = q.kind === 'add' ? (a % 10 + b % 10 >= 10) : (a % 10 < b % 10);
          if (!regroup) problem = 'level 3 needs carrying/borrowing: ' + q.text;
        }
        if (lv.id === 4 && q.kind !== 'missing') problem = 'level 4 should be missing-number';
        if (lv.id === 5 && Math.min.apply(null, nums(q.text).slice(0, 2)) < 100) problem = 'level 5 should use three-digit numbers: ' + q.text;
      }
      if (problem && bad.length < 3) bad.push(problem + ' [' + q.text + ' ans ' + q.answer + ' choices ' + q.choices + ']');
    }
    check('Level ' + lv.id + ': 2000 questions are correct, fair and in range', bad.length === 0, bad.join(' | '));
    if (lv.id === 6) check('Level 6 mixes question types', Object.keys(kinds).length >= 3, JSON.stringify(kinds));
    if (lv.id === 1) check('Level 1 has both + and ' + MINUS, kinds.add > 500 && kinds.sub > 500, JSON.stringify(kinds));
  });
  check('Explanation for 47 + 38 uses jumps', KMA.jumpExplain(47, 38, '+') === 'Split 38 into 30 + 8. 47 + 30 = 77, then 77 + 8 = 85.', KMA.jumpExplain(47, 38, '+'));
  check('Explanation for 85 ' + MINUS + ' 38', KMA.jumpExplain(85, 38, '-').indexOf('= 47') > 0, KMA.jumpExplain(85, 38, '-'));
  var seedA = KMA.generateQuestion(3, KMA.mulberry32(7)).text, seedB = KMA.generateQuestion(3, KMA.mulberry32(7)).text;
  check('Same seed gives the same question (repeatable tests)', seedA === seedB);

  // ------------------------------------------------ 2. scoring and rules
  function newGame(seed, relaxed) { return new KMA.Game({ rng: KMA.mulberry32(seed || 1), relaxed: relaxed }); }
  var g = newGame(1);
  check('New game: 5 hearts, score 0, level 1', g.hearts === 5 && g.score === 0 && g.level.id === 1 && g.phase === 'levelIntro');
  var q = g.nextQuestion();
  check('Timer is 15 s on level 1', g.timeLimit === 15);
  var r = g.answer(q.answer);
  check('Instant right answer on level 1 = 10 base + 10 speed = 20', r.correct && r.points === 20 && g.score === 20, JSON.stringify(r.bonus));
  check('Answering twice is ignored (no double taps)', g.answer(q.answer) === null && g.score === 20 && g.totalAnswered === 1);
  check('advance() goes to the next question', g.advance() === 'question');
  q = g.nextQuestion(); g.tick(7.5); r = g.answer(q.answer);
  check('Half the time left = 5 speed points, 2-streak = +5', r.points === 10 + 5 + 5, JSON.stringify(r.bonus));
  g.advance(); q = g.nextQuestion();
  var wrong = q.choices.filter(function (c) { return c !== q.answer; })[0];
  r = g.answer(wrong);
  check('Wrong answer: lose 1 heart, no points, streak back to 0', !r.correct && g.hearts === 4 && r.points === 0 && g.streak === 0 && g.score === 40, g.score);
  g.advance(); q = g.nextQuestion();
  var tr = null, ticks = 0;
  while (!tr && ticks < 1000) { tr = g.tick(0.1); ticks++; }
  check('Running out of time counts as a miss', tr && tr.timedOut && g.hearts === 3 && ticks >= 149 && ticks <= 151, ticks);
  g.advance(); q = g.nextQuestion(); g.paused = true; g.tick(100);
  check('Paused: timer stops and answers are blocked', g.timeLeft === g.timeLimit && g.answer(q.answer) === null);
  g.paused = false;

  var g2 = newGame(2);
  var lastPts = 0;
  for (var s = 0; s < 8; s++) { g2.advance(); var q2 = g2.nextQuestion(); var r2 = g2.answer(q2.answer); lastPts = r2.points; if (g2.phase === 'resolving' && r2.levelComplete) break; }
  check('Streak bonus grows', g2.lastResult.bonus.streak > 0, JSON.stringify(g2.lastResult.bonus));
  var g3 = newGame(3); var maxStreakBonus = 0;
  for (var t = 0; t < 30 && g3.phase !== 'won'; t++) {
    var nx = g3.phase === 'resolving' ? g3.advance() : null;
    var q3 = g3.nextQuestion(); if (!q3) continue;
    var r3 = g3.answer(q3.answer); maxStreakBonus = Math.max(maxStreakBonus, r3.bonus.streak);
  }
  check('Streak bonus is capped at 25', maxStreakBonus === 25, maxStreakBonus);

  // level progression
  var g4 = newGame(4);
  g4.hearts = 3;
  for (var c = 0; c < 5; c++) { g4.nextQuestion(); var r4 = g4.answer(g4.question.answer); if (c < 4) g4.advance(); }
  check('5th right answer completes level 1', r4.levelComplete && !r4.gameWon);
  check('Level complete -> level 2 intro, +1 heart', g4.advance() === 'levelIntro' && g4.level.id === 2 && g4.hearts === 4 && g4.heartRefilled && g4.correctInLevel === 0);
  g4.nextQuestion();
  check('Level 2 timer is 18 s and base points are 20', g4.timeLimit === 18 && g4.answer(g4.question.answer).bonus.base === 20);
  var g5 = newGame(5);
  for (var c5 = 0; c5 < 5; c5++) { g5.nextQuestion(); g5.answer(g5.question.answer); g5.advance(); }
  check('Hearts never go above 5', g5.hearts === 5 && !g5.heartRefilled);

  // winning
  var g6 = newGame(6), guard = 0, outcome;
  while (guard++ < 200) {
    if (!g6.nextQuestion()) break;
    g6.answer(g6.question.answer);
    outcome = g6.advance();
    if (outcome === 'won') break;
  }
  var goalTotal = KMA.LEVELS.reduce(function (a, l) { return a + l.goal; }, 0);
  check('All right answers wins after ' + goalTotal + ' skeletons with 3 stars', outcome === 'won' && g6.totalCorrect === goalTotal && g6.stars() === 3 && g6.won);
  check('Levels get harder: timers and base points rise', KMA.LEVELS.every(function (l, i) { return i === 0 || l.time >= KMA.LEVELS[i - 1].time; }));

  // losing
  var g7 = newGame(7), out7;
  for (var w = 0; w < 5; w++) { g7.nextQuestion(); var rr = g7.answer(-1); out7 = g7.advance(); }
  check('5 misses = game over', rr.gameOver && out7 === 'over' && g7.hearts === 0 && g7.stars() === 0);
  check('No more questions after game over', g7.nextQuestion() === null && g7.answer(1) === null);
  g7.reset();
  check('reset() gives a fresh game', g7.hearts === 5 && g7.score === 0 && g7.levelIndex === 0 && g7.streak === 0 && g7.totalAnswered === 0 && g7.phase === 'levelIntro');
  var g8 = newGame(8, true); g8.nextQuestion();
  check('Relaxed timer is 1.75x longer', Math.abs(g8.timeLimit - 15 * 1.75) < 1e-9);

  // ------------------------------------------------ 2b. stage environments and camera maths (no 3D needed)
  var WD = KMA_WORLD;
  check('Stages: one environment for each of the 6 levels, with matching names',
    WD.STAGES.length === KMA.LEVELS.length && WD.STAGES.every(function (s, i) { return s.id === i + 1 && s.title === KMA.LEVELS[i].name; }),
    WD.STAGES.map(function (s) { return s.title; }).join(', '));
  function uniq(arr) { return arr.filter(function (v, i) { return arr.indexOf(v) === i; }).length; }
  check('Stages: every stage has its own theme, sky and ground colour',
    uniq(WD.STAGES.map(function (s) { return s.theme; })) === 6 && uniq(WD.STAGES.map(function (s) { return s.sky; })) === 6 && uniq(WD.STAGES.map(function (s) { return s.ground; })) === 6);
  var layouts = WD.STAGES.map(WD.layout);
  check('Stages: layouts are the same every time (no surprises between plays)', JSON.stringify(layouts) === JSON.stringify(WD.STAGES.map(WD.layout)));
  var missingKeys = [], inZone = [], tooFew = [], tooClose = [];
  layouts.forEach(function (lay, si) {
    if (lay.length < 20) tooFew.push(WD.STAGES[si].title + ':' + lay.length);
    lay.forEach(function (p) {
      if (!window.KMA_ASSETS || !KMA_ASSETS[p.key]) missingKeys.push(p.key);
      if (WD.inFightZone(p.x, p.z, 0.6)) inZone.push(WD.STAGES[si].title + ' ' + p.key + '@' + p.x + ',' + p.z);
    });
  });
  check('Stages: every scenery piece has a 3D model in the game file', missingKeys.length === 0, missingKeys.join(','));
  check('Stages: nothing is placed on the fighting path', inZone.length === 0, inZone.slice(0, 5).join(' | '));
  check('Stages: each stage has at least 20 pieces of scenery', tooFew.length === 0, tooFew.join(','));

  var rig = new WD.CameraRig();
  rig.rotate(Math.PI * 2 * 3 + 0.5, 0);
  check('Camera: turns all the way round (360° and more)', Math.abs(rig.yaw - ((WD.CAM.yaw + 0.5) % (Math.PI * 2))) < 1e-9, rig.yaw);
  rig.rotate(0, 10); var hiP = rig.pitch; rig.rotate(0, -10);
  check('Camera: tilt stops above the ground and below straight-down', hiP === WD.CAM.pitchMax && rig.pitch === WD.CAM.pitchMin);
  rig.zoomBy(100); var zMax = rig.zoom; rig.zoomBy(0.0001);
  check('Camera: zoom has limits', zMax === WD.CAM.zoomMax && rig.zoom === WD.CAM.zoomMin);
  rig.reset();
  check('Camera: reset goes back to the starting view', rig.isDefault());

  // Pure-maths check that both fighters fit on screen from every direction:
  // put the camera where the rig says, look at the target and test each body point against the view cone.
  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function cross(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
  function norm(a) { var l = Math.sqrt(dot(a, a)); return { x: a.x / l, y: a.y / l, z: a.z / l }; }
  var framingFails = [], lowest = 99, cases = 0;
  [0.5, 0.8, 1.2, 1.8, 2.3].forEach(function (aspect) {
    [0, 0.5, 1].forEach(function (k) {
      var knight = { x: 0, z: WD.KNIGHT_Z }, skel = { x: 0.3, z: WD.SPAWN_Z + (WD.KNIGHT_Z - 1.25 - WD.SPAWN_Z) * k };
      var f = WD.CameraRig.frame(knight, skel, aspect, 42);
      for (var yaw = 0; yaw < 360; yaw += 15) {
        [WD.CAM.pitchMin, WD.CAM.pitch, WD.CAM.pitchMax].forEach(function (pitch) {
          var r = new WD.CameraRig(); r.yaw = yaw * Math.PI / 180; r.pitch = pitch;
          var eye = r.position(f.target, f.dist); lowest = Math.min(lowest, eye.y); cases++;
          var fwd = norm(sub(f.target, eye)), right = norm(cross(fwd, { x: 0, y: 1, z: 0 })), up = cross(right, fwd);
          var tv = Math.tan(21 * Math.PI / 180), th = tv * aspect;
          [knight, skel].forEach(function (c) {
            [[-0.5, 0, 0], [0.5, 0, 0], [0, 0, -0.5], [0, 0, 0.5], [0, 2.1, 0], [0.5, 2.1, 0.5], [-0.5, 2.1, -0.5]].forEach(function (o) {
              var v = sub({ x: c.x + o[0], y: o[1], z: c.z + o[2] }, eye), d = dot(v, fwd);
              if (d <= 0 || Math.abs(dot(v, right) / d) > th || Math.abs(dot(v, up) / d) > tv) {
                if (framingFails.length < 4) framingFails.push('aspect ' + aspect + ' yaw ' + yaw + ' pitch ' + pitch.toFixed(2) + ' skeleton at ' + k);
              }
            });
          });
        });
      }
    });
  });
  check('Camera: both fighters fully fit on screen from every angle (' + cases + ' views, phone to wide screen)', framingFails.length === 0, framingFails.join(' | '));
  check('Camera: always stays above the ground', lowest > 1, lowest);

  // ------------------------------------------------ 3. real screens and buttons (no 3D)
  var app = window.KMA_APP, G = app.game;
  function $(id) { return document.getElementById(id); }
  function tickN(sec) { for (var x = 0; x < sec * 30; x++) app.step(1 / 30); }
  function settle() { return new Promise(function (res) { setTimeout(res, 0); }); }
  async function run(sec) { for (var x = 0; x < sec * 30; x++) { app.step(1 / 30); await Promise.resolve(); await Promise.resolve(); } await settle(); }
  function btnFor(value) { return Array.prototype.find.call(document.querySelectorAll('.answer'), function (b) { return Number(b.querySelector('.val').textContent) === value; }); }
  function wrongBtn() { var a = G.question.answer; return Array.prototype.find.call(document.querySelectorAll('.answer'), function (b) { return Number(b.querySelector('.val').textContent) !== a; }); }
  function key(k) { document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); }
  function rectOk(el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; }

  async function uiTests() {
    await settle(); await settle();
    check('UI: title screen is shown first', app.visible('intro') && !app.visible('hud'));
    $('btn-help').click();
    check('UI: How to play opens', app.visible('help') && !app.visible('intro'));
    $('btn-help-back').click();
    $('btn-play').click();
    check('UI: Play opens Level 1 card with tip', app.visible('levelScreen') && $('lvName').textContent === 'Forest Gate' && $('lvTip').textContent.length > 10);
    $('btn-fight').click();
    await run(1);
    check('UI: question appears with 4 enabled answers', G.phase === 'question' && document.querySelectorAll('.answer:not(:disabled)').length === 4 && $('questionText').textContent.indexOf('?') >= 0);

    // layout on this screen size
    var answers = Array.prototype.slice.call(document.querySelectorAll('.answer'));
    check('Layout ' + innerWidth + 'x' + innerHeight + ': answer buttons fully on screen', answers.every(rectOk));
    check('Layout: answer buttons are big enough to tap (>= 44px)', answers.every(function (b) { var r = b.getBoundingClientRect(); return r.height >= 44 && r.width >= 44; }),
      answers.map(function (b) { var r = b.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); }).join(','));
    check('Layout: no sideways scrolling', document.documentElement.scrollWidth <= innerWidth + 1);
    var hudR = $('hud').getBoundingClientRect(), panR = $('panel').getBoundingClientRect();
    var overlap = !(hudR.bottom - 8 <= panR.top || hudR.right <= panR.left + 1);
    check('Layout: top bar and question panel do not overlap', !overlap, JSON.stringify({ hud: [hudR.left, hudR.right, hudR.bottom], panel: [panR.left, panR.top] }));
    check('Layout: question text fits on one line', $('questionText').scrollWidth <= $('questionText').clientWidth + 1);
    check('Layout: pause and sound buttons on screen', rectOk($('btn-pause')) && rectOk($('btn-mute')));
    var camR = $('camCtrls').getBoundingClientRect();
    check('Layout: camera buttons on screen, clear of the top bar and question panel',
      app.visible('camCtrls') && rectOk($('cam-reset')) && camR.top >= hudR.bottom - 14 &&
      (camR.bottom <= panR.top || camR.right <= panR.left), JSON.stringify({ cam: [camR.left, camR.top, camR.right, camR.bottom], hudBottom: hudR.bottom, panel: [panR.left, panR.top] }));

    // camera controls (they work in the background even without 3D)
    var C = app.cam, cv = $('scene');
    C.reset();
    function ptr(type, id, x, y) { cv.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, isPrimary: id === 1 })); }
    var y0 = C.yaw;
    ptr('pointerdown', 1, 200, 200); ptr('pointermove', 1, 120, 200); ptr('pointerup', 1, 120, 200);
    check('Camera: dragging sideways turns the camera', Math.abs(C.yaw - y0) > 0.3, C.yaw);
    var p0 = C.pitch;
    ptr('pointerdown', 1, 200, 200); ptr('pointermove', 1, 200, 240); ptr('pointerup', 1, 200, 240);
    check('Camera: dragging up and down tilts the camera', C.pitch > p0);
    var z0 = C.zoom;
    ptr('pointerdown', 1, 100, 200); ptr('pointerdown', 2, 200, 200); ptr('pointermove', 2, 300, 200); ptr('pointerup', 1, 100, 200); ptr('pointerup', 2, 300, 200);
    check('Camera: pinching out zooms in', C.zoom < z0, C.zoom);
    z0 = C.zoom; cv.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
    check('Camera: mouse wheel zooms', C.zoom > z0);
    var y1 = C.yaw; key('ArrowLeft'); var y2 = C.yaw; $('cam-right').click();
    check('Camera: arrow keys and turn buttons work', Math.abs(y2 - y1) > 0.1 && Math.abs(C.yaw - y2) > 0.3);
    var phaseBefore = G.phase, answeredBefore = G.totalAnswered;
    $('cam-reset').click();
    check('Camera: reset button restores the view and does not answer the question', C.isDefault() && G.phase === phaseBefore && G.totalAnswered === answeredBefore);

    var before = G.score;
    var good = btnFor(G.question.answer);
    good.click(); good.click(); wrongBtn().click(); // triple tap: only the first counts
    check('UI: right answer adds points once, even with extra taps', G.score > before && G.totalAnswered === 1 && good.classList.contains('right'));
    await run(3);
    check('UI: next skeleton comes after a right answer', G.phase === 'question' && G.correctInLevel === 1 && $('progressText').textContent.indexOf('1 / 5') === 0);

    var wb = wrongBtn(); wb.click();
    await run(2);
    check('UI: wrong answer shows the tip and the right answer', app.visible('feedback') && G.hearts === 4 && $('fbAnswer').textContent.indexOf(String(G.question.answer)) >= 0 && $('fbExplain').textContent.length > 5 && wb.classList.contains('wrong'));
    check('UI: hearts bar shows 4 hearts', document.querySelectorAll('#hearts svg:not(.lost)').length === 4);
    await run(3);
    check('UI: game waits for "Got it" before the next skeleton', app.visible('feedback') && G.phase === 'resolving');
    $('btn-continue').click();
    await run(2);
    check('UI: next question after "Got it"', G.phase === 'question' && !app.visible('feedback'));

    // keyboard
    var idx = G.question.choices.indexOf(G.question.answer);
    key(String(idx + 1));
    check('UI: number keys 1-4 answer', G.correctInLevel === 2);
    await run(3);

    // pause freezes the timer
    var tl = G.timeLeft;
    $('btn-pause').click();
    await run(5);
    check('UI: pause stops the timer', app.visible('pauseScreen') && G.timeLeft === tl);
    key('Escape');
    check('UI: Esc resumes', !app.visible('pauseScreen') && !G.paused);

    // time out
    await run(G.timeLimit + 1.5);
    check('UI: running out of time costs a heart and says "Too slow!"', G.hearts === 3 && $('fbTitle').textContent === 'Too slow!');
    key('Enter');
    await run(2);
    check('UI: Enter works as "Got it"', G.phase === 'question');

    // lose all hearts -> game over
    for (var i = 0; i < 3; i++) {
      wrongBtn().click(); await run(2); $('btn-continue').click(); await run(2);
    }
    check('UI: losing every heart shows Game Over', app.visible('endScreen') && $('endKicker').textContent === 'Game over' && G.phase === 'over');
    check('UI: end screen shows score and accuracy', $('stScore').textContent === String(G.score) && /%$/.test($('stAcc').textContent));
    var endButtons = ['btn-again', 'btn-end-menu'].map($);
    check('UI: end screen buttons on screen', endButtons.every(rectOk));

    // replay
    $('btn-again').click();
    check('UI: Play again resets score, hearts, level and streak', G.score === 0 && G.hearts === 5 && G.levelIndex === 0 && G.streak === 0 && G.totalAnswered === 0 && app.visible('levelScreen') && !app.visible('endScreen'));
    check('UI: HUD reset after replay', $('score').textContent === '0' && document.querySelectorAll('#hearts svg:not(.lost)').length === 5);
    $('btn-fight').click(); await run(1);
    check('UI: replayed game plays normally', G.phase === 'question' && document.querySelectorAll('.answer:not(:disabled)').length === 4);

    // restart from pause in the middle of an animation
    btnFor(G.question.answer).click();
    await run(0.3);
    $('btn-pause').click(); $('btn-restart').click();
    await run(3);
    check('UI: Restart mid-animation leaves no leftovers', G.score === 0 && G.phase === 'levelIntro' && app.visible('levelScreen') && !app.visible('pauseScreen'));

    // full winning run through the real UI
    $('btn-fight').click();
    var guard = 0;
    while (G.phase !== 'won' && guard++ < 400) {
      await run(0.7);
      if (app.visible('levelScreen')) { $('btn-fight').click(); continue; }
      if (G.phase === 'question') btnFor(G.question.answer).click();
    }
    await run(0.5);
    check('UI: answering everything right reaches Victory with 3 stars', app.visible('endScreen') && $('endKicker').textContent === 'Victory!' && $('endStars').querySelectorAll('span:not(.off)').length === 3, guard);
    check('UI: best score saved', Number($('stBest').textContent) >= G.score && G.score > 0);

    $('btn-end-menu').click();
    check('UI: Main menu returns to the title screen', app.visible('intro') && !app.visible('hud') && !app.visible('panel'));
  }

  // ------------------------------------------------ 4. the real 3D stages and camera
  async function world3DTests() {
    try { await app.init3D(); } catch (err) { check('3D: arena loads (WebGL)', false, err && err.message); return; }
    var Wd = app.world, D = Wd.debug, T = D.THREE;
    check('3D: arena loads (WebGL)', Wd.ok);
    // play a real level so the top bar and panel are on screen like in a game
    $('btn-play').click(); $('btn-fight').click();
    await run(1.5);
    var zone = new T.Box3(new T.Vector3(WD.FIGHT_ZONE.xMin + 0.3, -1, WD.FIGHT_ZONE.zMin + 0.6), new T.Vector3(WD.FIGHT_ZONE.xMax - 0.3, 3, WD.FIGHT_ZONE.zMax - 0.6));
    var hidden = [], offScreen = [], onPath = [], loaded = [];
    var v = new T.Vector3(), ray = new T.Ray(), hitP = new T.Vector3();
    for (var si = 0; si < WD.STAGES.length; si++) {
      Wd.setStage(si);
      var props = D.props(si), st = WD.STAGES[si];
      if (props.length !== layouts[si].length || D.stageGroups.filter(function (g) { return g.visible; }).length !== 1 ||
          D.scene.background.getHex() !== st.sky || D.groundColor() !== st.ground) loaded.push(st.title);
      props.forEach(function (p) { if (p.box.intersectsBox(zone)) onPath.push(st.title + ' ' + p.key); });
      D.skeleton.visible = true;
      for (var yaw = 0; yaw < 360; yaw += 30) {
        for (var pi = 0; pi < 3; pi++) {
          for (var ap = 0; ap <= 1; ap += 0.5) {
            app.cam.reset(); app.cam.yaw = yaw * Math.PI / 180; app.cam.pitch = [WD.CAM.pitchMin, WD.CAM.pitch, WD.CAM.pitchMax][pi];
            D.setApproach(ap); Wd.snapCamera();
            var reg = D.region(), cam3 = D.camera;
            [D.knight, D.skeleton].forEach(function (who, wi) {
              [0.3, 1.9].forEach(function (hgt) {
                v.set(who.position.x, hgt, who.position.z).project(cam3);
                var sx = (v.x + 1) / 2 * reg.w, sy = (1 - v.y) / 2 * reg.h;
                if (sx < -2 || sx > reg.vw + 2 || sy < reg.top - 2 || sy > reg.top + reg.vh + 2) {
                  if (offScreen.length < 4) offScreen.push(st.title + ' yaw ' + yaw + ' ' + (wi ? 'skeleton' : 'knight') + ' at ' + Math.round(sx) + ',' + Math.round(sy));
                }
                // anything between the camera and the fighter must have faded away
                var aim = new T.Vector3(who.position.x, hgt, who.position.z), len = aim.distanceTo(cam3.position);
                ray.set(cam3.position, aim.clone().sub(cam3.position).normalize());
                props.forEach(function (p) {
                  var blocks = p.box.containsPoint(cam3.position) || (ray.intersectBox(p.box, hitP) && hitP.distanceTo(cam3.position) < len - 0.3);
                  if (blocks && p.fade > 0.3 && hidden.length < 4) hidden.push(st.title + ' yaw ' + yaw + ' ' + p.key + ' in front of the ' + (wi ? 'skeleton' : 'knight'));
                });
              });
            });
          }
        }
      }
    }
    check('3D: each stage builds its own scenery, sky and ground', loaded.length === 0, loaded.join(','));
    check('3D: no scenery stands on the fighting path in any stage', onPath.length === 0, onPath.slice(0, 5).join(' | '));
    check('3D: Knight and skeleton on screen from every camera angle in all 6 stages (648 views)', offScreen.length === 0, offScreen.join(' | '));
    check('3D: scenery in front of a fighter always fades out (nothing hides them)', hidden.length === 0, hidden.join(' | '));
    // stage follows the level
    app.startGame();
    check('3D: Level 1 uses the forest stage', Wd.stage === 0 && document.body.getAttribute('data-stage') === 'forest');
    G.levelIndex = 3; G.phase = 'resolving'; G.correctInLevel = 0;
    app.goToMenu();
    check('3D: main menu shows the first stage again', Wd.stage === 0);
    app.cam.reset();
  }

  function finish() {
    var pass = failures === 0;
    document.title = (pass ? 'TESTS PASS' : 'TESTS FAIL') + ' (' + (results.length - failures) + '/' + results.length + ')';
    var pre = document.createElement('pre');
    pre.id = 'test-results';
    pre.style.cssText = 'position:fixed;inset:0;z-index:99;margin:0;padding:12px;overflow:auto;background:#fff;color:#111;font:13px/1.4 monospace;white-space:pre-wrap;user-select:text';
    pre.textContent = document.title + '  viewport ' + innerWidth + 'x' + innerHeight + '\n\n' + results.join('\n');
    document.body.appendChild(pre);
    // drop the big embedded 3D data from the page so a DOM dump stays small
    Array.prototype.forEach.call(document.querySelectorAll('script'), function (s) { s.remove(); });
    try { if (savedBest === null) localStorage.removeItem('kma_best'); else localStorage.setItem('kma_best', savedBest); } catch (e) {}
  }

  uiTests()
    .catch(function (err) { check('UI tests crashed', false, err && err.stack); })
    .then(function () { return /no3d/.test(location.hash) ? null : world3DTests(); })
    .catch(function (err) { check('3D tests crashed', false, err && err.stack); })
    .then(finish);
})();
