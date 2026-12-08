/* Built-in tests. Open the game with #selftest at the end of the address to run them.
   Results appear on the page and in the tab title (TESTS PASS / TESTS FAIL).
   The game keeps its saved progress in memory during the tests, so a child's real progress is never touched. */
(function () {
  'use strict';
  if (!/selftest/.test(location.hash)) return;

  var results = [], failures = 0;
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
  function needsRegroup(q) {
    var ab = nums(q.text), a = ab[0], b = ab[1];
    return q.kind === 'add' ? (a % 10 + b % 10 >= 10) : (a % 10 < b % 10);
  }
  function questionProblem(q) {
    if (!Number.isInteger(q.answer) || q.answer < 0) return 'answer not a whole number >= 0';
    if (!equationHolds(q, q.answer)) return 'answer does not solve the sum';
    if (q.choices.length !== 4) return 'not 4 choices';
    if (new Set(q.choices).size !== 4) return 'duplicate choices';
    if (q.choices.filter(function (c) { return c === q.answer; }).length !== 1) return 'answer not exactly once';
    if (q.choices.some(function (c) { return !Number.isInteger(c) || c < 0; })) return 'bad choice value';
    if (q.choices.some(function (c) { return c !== q.answer && equationHolds(q, c); })) return 'a wrong choice also solves it';
    if (q.text.split('?').length !== 2) return 'needs exactly one ?';
    if (!q.explain || q.explain.indexOf(String(q.answer)) < 0) return 'explanation does not show the answer';
    return null;
  }
  var RESTATE = new RegExp('^\\d+ [+' + MINUS + '] \\d+ = \\d+\\.$');

  // ------------------------------------------------ 1. question generation
  var restated = [];
  KMA.LEVELS.forEach(function (lv) {
    var rng = KMA.mulberry32(1000 + lv.id), bad = [], kinds = {};
    for (var n = 0; n < 2000; n++) {
      var q = KMA.generateQuestion(lv.id, rng);
      kinds[q.kind] = (kinds[q.kind] || 0) + 1;
      var problem = questionProblem(q);
      var all = nums(q.text).concat([q.answer]);
      var max = Math.max.apply(null, all);
      if (!problem) {
        if (lv.id === 1 && max > 40) problem = 'level 1 number too big: ' + max;
        if (lv.id <= 4 && max > 99 && lv.id !== 1) problem = 'level ' + lv.id + ' number over 99: ' + max;
        if (lv.id >= 5 && max > 999) problem = 'number over 999: ' + max;
        if (lv.id === 3 && !needsRegroup(q)) problem = 'level 3 needs carrying/borrowing: ' + q.text;
        if (lv.id === 4 && q.kind !== 'missing') problem = 'level 4 should be missing-number';
        if (lv.id === 5 && Math.min.apply(null, nums(q.text).slice(0, 2)) < 100) problem = 'level 5 should use three-digit numbers: ' + q.text;
      }
      if (RESTATE.test(q.explain) && restated.length < 3) restated.push(q.text + ' -> ' + q.explain);
      if (problem && bad.length < 3) bad.push(problem + ' [' + q.text + ' ans ' + q.answer + ' choices ' + q.choices + ']');
    }
    check('Level ' + lv.id + ': 2000 questions are correct, fair and in range', bad.length === 0, bad.join(' | '));
    if (lv.id === 6) check('Level 6 mixes question types', Object.keys(kinds).length >= 3, JSON.stringify(kinds));
    if (lv.id === 1) check('Level 1 has both + and ' + MINUS, kinds.add > 500 && kinds.sub > 500, JSON.stringify(kinds));
  });
  check('Tips never just repeat the sum (12 000 questions)', restated.length === 0, restated.join(' | '));
  check('Tip for 9 + 4 makes a ten', KMA.jumpExplain(9, 4, '+') === 'Make a ten: 9 + 1 = 10, then 3 more makes 13.', KMA.jumpExplain(9, 4, '+'));
  check('Tip for 13 ' + MINUS + ' 5 goes back to a ten', KMA.jumpExplain(13, 5, '-').indexOf('Go back to a ten: 13 ' + MINUS + ' 3 = 10') === 0, KMA.jumpExplain(13, 5, '-'));
  check('Tip for 12 + 5 counts on', KMA.jumpExplain(12, 5, '+') === 'Count on 5 from 12: 13, 14, 15, 16, 17. So 12 + 5 = 17.', KMA.jumpExplain(12, 5, '+'));
  check('Tip for 15 + 20 says only the tens change', /Add 2 tens: 15 \+ 20 = 35\. Only the tens digit changes\./.test(KMA.jumpExplain(15, 20, '+')), KMA.jumpExplain(15, 20, '+'));
  check('Explanation for 47 + 38 uses jumps', KMA.jumpExplain(47, 38, '+') === 'Split 38 into 30 + 8. 47 + 30 = 77, then 77 + 8 = 85.', KMA.jumpExplain(47, 38, '+'));
  check('Explanation for 85 ' + MINUS + ' 38', KMA.jumpExplain(85, 38, '-').indexOf('= 47') > 0, KMA.jumpExplain(85, 38, '-'));
  check('Level 1 card says what it asks for', /numbers up to 20/.test(KMA.LEVELS[0].skill), KMA.LEVELS[0].skill);
  var seedA = KMA.generateQuestion(3, KMA.mulberry32(7)).text, seedB = KMA.generateQuestion(3, KMA.mulberry32(7)).text;
  check('Same seed gives the same question (repeatable tests)', seedA === seedB);

  // ------------------------------------------------ 1b. teaching from the mistake
  var reasonBad = [], carrySeen = false, signSeen = false, missingSeen = false;
  KMA.LEVELS.forEach(function (lv) {
    var rng = KMA.mulberry32(500 + lv.id);
    for (var n = 0; n < 500; n++) {
      var q = KMA.generateQuestion(lv.id, rng);
      if (!q.slipWhy || !q.altWhy) { if (reasonBad.length < 3) reasonBad.push('no reasons for ' + q.text); continue; }
      if (q.slip >= 0 && q.slip !== q.answer && KMA.mistakeReason(q, q.slip) !== q.slipWhy) reasonBad.push('slip ' + q.text);
      if (q.alt >= 0 && q.alt !== q.answer && q.alt !== q.slip && KMA.mistakeReason(q, q.alt) !== q.altWhy) reasonBad.push('alt ' + q.text);
      if (lv.id === 3 && q.kind === 'add' && /carry/.test(KMA.mistakeReason(q, q.slip))) carrySeen = true;
      if (lv.id === 1 && q.kind === 'add' && q.alt !== q.slip && /adding, not taking away/.test(KMA.mistakeReason(q, q.alt))) signSeen = true;
      if (lv.id === 4 && /To undo a/.test(KMA.mistakeReason(q, q.slip))) missingSeen = true;
    }
  });
  check('Mistakes: every question knows why its tempting wrong answers tempt (3000 questions)', reasonBad.length === 0, reasonBad.slice(0, 3).join(' | '));
  check('Mistakes: forgetting to carry, using the wrong sign and undoing a sum are named', carrySeen && signSeen && missingSeen, [carrySeen, signSeen, missingSeen].join(','));
  var nq = KMA.generateQuestion(2, KMA.mulberry32(9));
  var near = nq.answer + 1 === nq.slip || nq.answer + 1 === nq.alt ? nq.answer - 1 : nq.answer + 1;
  check('Mistakes: a near miss is called close', /only 1 away/.test(KMA.mistakeReason(nq, near)), KMA.mistakeReason(nq, near));
  check('Mistakes: running out of time is explained', /Time ran out/.test(KMA.mistakeReason(nq, null)));

  // "Try one like it": same level, same kind of sum, a new question
  var simBad = [], sameForm = 0, simCount = 0;
  KMA.LEVELS.forEach(function (lv) {
    var rng = KMA.mulberry32(77 + lv.id);
    for (var n = 0; n < 300; n++) {
      var q = KMA.generateQuestion(lv.id, rng), s = KMA.similarQuestion(q, rng);
      simCount++;
      var p = questionProblem(s) || (s.kind !== q.kind ? 'kind ' + s.kind + ' vs ' + q.kind : null) || (s.level !== q.level ? 'level' : null) ||
        (s.text === q.text ? 'same question again' : null) || (lv.id === 3 && !needsRegroup(s) ? 'no carry/borrow' : null);
      if (p && simBad.length < 3) simBad.push(p + ' [' + q.text + ' / ' + s.text + ']');
      if (q.form === undefined || q.form === s.form) sameForm++;
    }
  });
  check('Try one like it: always a new, correct sum of the same kind and level (1800 checks)', simBad.length === 0, simBad.join(' | '));
  check('Try one like it: missing-number questions hide the same part', sameForm / simCount > 0.97, sameForm + '/' + simCount);

  // ------------------------------------------------ 2. scoring and rules inside one stage
  function newGame(seed, relaxed, stage) { return new KMA.Game({ rng: KMA.mulberry32(seed || 1), relaxed: relaxed, stage: stage }); }
  var g = newGame(1);
  check('New game: 5 hearts, score 0, stage 1', g.hearts === 5 && g.score === 0 && g.level.id === 1 && g.phase === 'levelIntro');
  var q = g.nextQuestion();
  check('Timer is 15 s on stage 1', g.timeLimit === 15);
  var r = g.answer(q.answer);
  check('Instant right answer on stage 1 = 10 base + 10 speed = 20', r.correct && r.points === 20 && g.score === 20, JSON.stringify(r.bonus));
  check('Answering twice is ignored (no double taps)', g.answer(q.answer) === null && g.score === 20 && g.totalAnswered === 1);
  check('advance() goes to the next question', g.advance() === 'question');
  q = g.nextQuestion(); g.tick(7.5); r = g.answer(q.answer);
  check('Half the time left = 5 speed points, 2-streak = +5', r.points === 10 + 5 + 5, JSON.stringify(r.bonus));
  g.advance(); q = g.nextQuestion();
  var wrong = q.choices.filter(function (c) { return c !== q.answer; })[0];
  r = g.answer(wrong);
  check('Wrong answer: lose 1 heart, no points, streak back to 0, says why', !r.correct && g.hearts === 4 && r.points === 0 && g.streak === 0 && g.score === 40 && r.reason.length > 10, g.score);
  g.advance(); q = g.nextQuestion();
  var tr = null, ticks = 0;
  while (!tr && ticks < 1000) { tr = g.tick(0.1); ticks++; }
  check('Running out of time counts as a miss', tr && tr.timedOut && g.hearts === 3 && ticks >= 149 && ticks <= 151, ticks);
  g.advance(); q = g.nextQuestion(); g.paused = true; g.tick(100);
  check('Paused: timer stops and answers are blocked', g.timeLeft === g.timeLimit && g.answer(q.answer) === null);
  g.paused = false;

  // a whole stage: skeletons, then the boss
  function playAll(game, opts) {
    opts = opts || {};
    var log = { boss: [], bossTimes: [], maxStreakBonus: 0, outcomes: [] }, guard = 0, mistakes = opts.mistakes || 0, slow = !!opts.slow;
    while (guard++ < 200) {
      var qq = game.nextQuestion();
      if (!qq) break;
      if (game.boss) { log.boss.push(qq.kind); log.bossTimes.push(game.timeLimit); }
      if (slow) game.tick(game.timeLimit * 0.95);
      var rr = mistakes > 0 ? game.answer(-1) : game.answer(qq.answer);
      if (mistakes > 0) mistakes--;
      log.maxStreakBonus = Math.max(log.maxStreakBonus, rr.bonus.streak);
      var out = game.advance();
      log.outcomes.push(out);
      if (out === 'won' || out === 'over') break;
    }
    return log;
  }
  var g2 = newGame(2), L1 = KMA.LEVELS[0], B1 = KMA.BOSSES[0];
  for (var c = 0; c < L1.goal; c++) { g2.nextQuestion(); var r2 = g2.answer(g2.question.answer); if (c < L1.goal - 1) g2.advance(); }
  check('Clearing the skeletons calls the Captain', r2.bossNext && !r2.levelComplete && g2.advance() === 'boss' && g2.phase === 'bossIntro' && g2.boss.name === B1.name && g2.boss.hp === B1.hp);
  var bq = g2.nextQuestion();
  check('Boss sums get a little more time (x1.25)', bq.boss && Math.abs(g2.timeLimit - L1.time * 1.25) < 1e-9, g2.timeLimit);
  var br = g2.answer(bq.answer);
  check('Each right answer is one hit on the boss, for double base points', br.bossHit && g2.boss.hp === B1.hp - 1 && br.bonus.base === 20 && !br.bossDefeated);
  g2.advance(); var bq2 = g2.nextQuestion(); var bw = g2.answer(-5);
  check('A wrong answer costs a heart but does not heal the boss', !bw.correct && g2.hearts === 4 && g2.boss.hp === B1.hp - 1 && g2.bossMistakes === 1);
  g2.advance();
  var rest = playAll(g2);
  check('Last hit beats the Captain and clears the stage', g2.phase === 'won' && g2.won && g2.lastResult.bossDefeated && g2.lastResult.levelComplete && !g2.lastResult.gameWon, rest.outcomes.join(','));
  check('Stars are for accuracy: 1 mistake = 2 stars', g2.stars() === 2, g2.stars());
  var gSlow = newGame(3); playAll(gSlow, { slow: true });
  check('Stars are not for speed: slow but all right = 3 stars', gSlow.won && gSlow.stars() === 3, gSlow.stars());
  check('Star rule: 0 mistakes 3, 1-2 mistakes 2, 3+ mistakes 1', KMA.starsFor(0) === 3 && KMA.starsFor(1) === 2 && KMA.starsFor(2) === 2 && KMA.starsFor(3) === 1 && KMA.starsFor(9) === 1);
  var g3 = newGame(4, false, 2); var gl3 = playAll(g3, { mistakes: 3 });
  check('3 mistakes still clears with 1 star', g3.won && g3.stars() === 1 && g3.hearts === 2, g3.stars() + ' ' + g3.hearts);

  var g6 = newGame(6, false, 5), kingLog = playAll(g6);
  check('Stage 6 ends with the Skeleton King (6 hits)', KMA.BOSSES[5].king && kingLog.boss.length === 6 && g6.lastResult.gameWon, kingLog.boss.length);
  check('The King fights in phases: two-step sums, then missing numbers', kingLog.boss[0] === 'chain' && kingLog.boss[1] === 'chain' && kingLog.boss[2] === 'missing' && kingLog.boss[3] === 'missing', kingLog.boss.join(','));
  check('Streak bonus is capped at 25', kingLog.maxStreakBonus === 25, kingLog.maxStreakBonus);
  var bossBad = [];
  KMA.LEVELS.forEach(function (lv, i) {
    var rng = KMA.mulberry32(300 + i);
    for (var n = 0; n < 200; n++) {
      var boss = { hp: 1 + (n % 6), king: !!KMA.BOSSES[i].king };
      var qb = KMA.bossQuestion(lv.id, rng, boss), p = questionProblem(qb);
      if (!p && lv.id === 3 && !needsRegroup(qb)) p = 'boss level 3 without carry';
      if (!p && lv.id === 4 && qb.kind !== 'missing') p = 'boss level 4 not missing-number';
      if (p && bossBad.length < 3) bossBad.push(p + ' [' + qb.text + ']');
    }
  });
  check('Boss questions are correct and match their stage (1200 checks)', bossBad.length === 0, bossBad.join(' | '));

  var g7 = newGame(7), out7 = playAll(g7, { mistakes: 5 });
  check('5 misses = game over, no stars', g7.phase === 'over' && g7.hearts === 0 && g7.stars() === 0 && out7.outcomes.pop() === 'over');
  check('No more questions after game over', g7.nextQuestion() === null && g7.answer(1) === null);
  g7.startStage(3);
  check('startStage() replays a stage with 5 hearts and score 0', g7.hearts === 5 && g7.score === 0 && g7.levelIndex === 3 && g7.streak === 0 && g7.mistakes === 0 && !g7.boss && g7.phase === 'levelIntro');
  var g8 = newGame(8, true); g8.nextQuestion();
  check('Relaxed timer is 1.75x longer', Math.abs(g8.timeLimit - 15 * 1.75) < 1e-9);
  check('Stages get harder: timers rise', KMA.LEVELS.every(function (l, i) { return i === 0 || l.time >= KMA.LEVELS[i - 1].time; }));
  check('Bosses get tougher: hits rise, the King is last', KMA.BOSSES.every(function (b, i) { return i === 0 || b.hp >= KMA.BOSSES[i - 1].hp; }) && KMA.BOSSES[5].king && KMA.BOSSES.filter(function (b) { return b.king; }).length === 1);

  // ------------------------------------------------ 2b. saved progress, stage map and Armoury rules
  var P = KMA.newProgress();
  check('Progress: a new player has only stage 1 open and the starter gear', P.unlocked === 1 && KMA.stageOpen(P, 0) && !KMA.stageOpen(P, 1) && P.gear.cape === 'cape_red' && P.gear.sword === 'sword_knight' && !P.tutorial);
  var rec = KMA.recordStage(P, 0, { stars: 2, flawlessBoss: false, score: 300 });
  check('Progress: clearing stage 1 opens stage 2 and earns the green cape', rec.opened === 1 && KMA.stageOpen(P, 1) && P.stars[0] === 2 && P.bosses[0] &&
    rec.gear.map(function (x) { return x.id; }).join() === 'cape_green' && rec.firstClear, JSON.stringify(rec));
  var rec2 = KMA.recordStage(P, 0, { stars: 3, score: 250 });
  check('Progress: replaying keeps the best stars and score, opens nothing new', P.stars[0] === 3 && P.best[0] === 300 && rec2.opened === -1 && !rec2.firstClear);
  KMA.recordStage(P, 0, { stars: 1, score: 10 });
  check('Progress: a worse replay never lowers stars', P.stars[0] === 3);
  check('Armoury: locked gear cannot be worn', !KMA.equip(P, 'cape_gold') && P.gear.cape === 'cape_red');
  check('Armoury: earned gear can be worn', KMA.equip(P, 'cape_green') && P.gear.cape === 'cape_green');
  var P2 = KMA.newProgress(); P2.stars = [3, 2, 0, 0, 0, 0];
  check('Armoury: Round shield at 5 stars, Spiked shield at 12', KMA.gearEarned(P2, KMA.gearById('shield_round')) && !KMA.gearEarned(P2, KMA.gearById('shield_spikes')));
  P2.stars = [3, 3, 3, 3, 0, 0]; P2.flawless[3] = false;
  check('Armoury: Tower shield needs a perfect Bone Yard Captain; Great sword needs 3 stars at Castle Ruins',
    KMA.gearEarned(P2, KMA.gearById('shield_spikes')) && !KMA.gearEarned(P2, KMA.gearById('shield_square')) && !KMA.gearEarned(P2, KMA.gearById('greatsword')));
  var ids = KMA.GEAR.map(function (x) { return x.id; });
  check('Armoury: every item has a fixed rule written out, nothing random, a starter in each slot',
    new Set(ids).size === ids.length && KMA.GEAR.every(function (x) { return x.how && x.how.length > 5; }) &&
    KMA.SLOTS.every(function (s) { return KMA.GEAR.some(function (x) { return x.slot === s && !x.rule; }); }), ids.join());
  check('Progress: broken or missing saves start fresh', KMA.loadProgress(null).unlocked === 1 && KMA.loadProgress('junk').unlocked === 1 &&
    KMA.loadProgress({ unlocked: 99, stars: [9, -2] }).unlocked === 6 && KMA.loadProgress({ unlocked: 99, stars: [9, -2] }).stars[0] === 3);
  check('Progress: saving and loading keeps everything', JSON.stringify(KMA.loadProgress(JSON.parse(JSON.stringify(P)))) === JSON.stringify(P));
  check('Heroes: five heroes, each with a name, a power and its own attack', KMA.HEROES.length === 5 && KMA.HEROES[0].id === 'knight' &&
    KMA.HEROES.every(function (h) { return h.name && h.power && h.blurb && h.model && (h.style === 'melee' || h.style === 'ranged') && h.fx; }) &&
    KMA.heroById('mage').fx === 'magic' && KMA.heroById('mage').right === 'w_wand' && KMA.heroById('ranger').fx === 'arrow' && !KMA.heroById('nobody'));
  check('Heroes: a new game starts as the Knight, not yet chosen; a bad saved hero falls back to the Knight',
    P.hero === 'knight' && P.heroChosen === false && KMA.loadProgress({ unlocked: 1, hero: 'dragon' }).hero === 'knight' &&
    KMA.loadProgress({ unlocked: 1, hero: 'mage', heroChosen: true }).hero === 'mage' && KMA.loadProgress({ unlocked: 1, hero: 'mage', heroChosen: true }).heroChosen === true);
  check('Progress: a save that wears locked gear falls back to the starter', KMA.loadProgress({ unlocked: 1, gear: { cape: 'cape_gold' } }).gear.cape === 'cape_red');

  // ------------------------------------------------ 2c. stage environments and camera maths (no 3D needed)
  var WD = KMA_WORLD;
  check('Stages: one environment for each of the 6 levels, with matching names',
    WD.STAGES.length === KMA.LEVELS.length && WD.STAGES.every(function (s, i) { return s.id === i + 1 && s.title === KMA.LEVELS[i].name; }),
    WD.STAGES.map(function (s) { return s.title; }).join(', '));
  function uniq(arr) { return arr.filter(function (v, i) { return arr.indexOf(v) === i; }).length; }
  check('Stages: every stage has its own theme, sky and ground colour',
    uniq(WD.STAGES.map(function (s) { return s.theme; })) === 6 && uniq(WD.STAGES.map(function (s) { return s.sky; })) === 6 && uniq(WD.STAGES.map(function (s) { return s.ground; })) === 6);
  var layouts = WD.STAGES.map(WD.layout);
  check('Stages: layouts are the same every time (no surprises between plays)', JSON.stringify(layouts) === JSON.stringify(WD.STAGES.map(WD.layout)));
  var missingKeys = [], inZone = [], tooFew = [];
  layouts.forEach(function (lay, si) {
    if (lay.length < 20) tooFew.push(WD.STAGES[si].title + ':' + lay.length);
    lay.forEach(function (p) {
      if (!window.KMA_ASSETS || !KMA_ASSETS[p.key]) missingKeys.push(p.key);
      if (WD.inFightZone(p.x, p.z, 0.6)) inZone.push(WD.STAGES[si].title + ' ' + p.key + '@' + p.x + ',' + p.z);
    });
  });
  ['warrior', 'g_shield_round', 'g_shield_square', 'g_shield_spikes', 'g_axe', 'g_greatsword'].forEach(function (k) { if (!window.KMA_ASSETS || !KMA_ASSETS[k]) missingKeys.push(k); });
  check('Stages: every scenery, boss and Armoury model is in the game file', missingKeys.length === 0, missingKeys.join(','));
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

  // Pure-maths check that both fighters fit on screen from every direction, for a skeleton, a Captain and the King:
  // put the camera where the rig says, look at the target and test each body point against the view cone.
  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function cross(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
  function norm(a) { var l = Math.sqrt(dot(a, a)); return { x: a.x / l, y: a.y / l, z: a.z / l }; }
  var framingFails = [], lowest = 99, cases = 0;
  [2.1, 2.7, 3.4].forEach(function (foeH) {
    [0.5, 0.8, 1.2, 1.8, 2.3].forEach(function (aspect) {
      [0, 0.5, 1].forEach(function (k) {
        var meet = 1.25 * foeH / 2.1;
        var knight = { x: 0, z: WD.KNIGHT_Z, h: 2.1 }, skel = { x: 0.3, z: WD.SPAWN_Z + (WD.KNIGHT_Z - meet - WD.SPAWN_Z) * k, h: foeH };
        var f = WD.CameraRig.frame(knight, skel, aspect, 42);
        for (var yaw = 0; yaw < 360; yaw += 15) {
          [WD.CAM.pitchMin, WD.CAM.pitch, WD.CAM.pitchMax].forEach(function (pitch) {
            var r = new WD.CameraRig(); r.yaw = yaw * Math.PI / 180; r.pitch = pitch;
            var eye = r.position(f.target, f.dist); lowest = Math.min(lowest, eye.y); cases++;
            var fwd = norm(sub(f.target, eye)), right = norm(cross(fwd, { x: 0, y: 1, z: 0 })), up = cross(right, fwd);
            var tv = Math.tan(21 * Math.PI / 180), th = tv * aspect;
            [knight, skel].forEach(function (c) {
              var w = 0.5 * c.h / 2.1;
              [[-w, 0, 0], [w, 0, 0], [0, 0, -w], [0, 0, w], [0, c.h, 0], [w, c.h, w], [-w, c.h, -w]].forEach(function (o) {
                var v = sub({ x: c.x + o[0], y: o[1], z: c.z + o[2] }, eye), d = dot(v, fwd);
                if (d <= 0 || Math.abs(dot(v, right) / d) > th || Math.abs(dot(v, up) / d) > tv) {
                  if (framingFails.length < 4) framingFails.push('foe ' + foeH + 'm aspect ' + aspect + ' yaw ' + yaw + ' pitch ' + pitch.toFixed(2) + ' at ' + k);
                }
              });
            });
          });
        }
      });
    });
  });
  check('Camera: both fighters fully fit on screen from every angle, bosses too (' + cases + ' views, phone to wide screen)', framingFails.length === 0, framingFails.join(' | '));
  check('Camera: always stays above the ground', lowest > 1, lowest);

  // ------------------------------------------------ 3. real screens and buttons (no 3D)
  var app = window.KMA_APP, G = app.game;
  function $(id) { return document.getElementById(id); }
  function settle() { return new Promise(function (res) { setTimeout(res, 0); }); }
  async function run(sec) { for (var x = 0; x < sec * 30; x++) { app.step(1 / 30); await Promise.resolve(); await Promise.resolve(); } await settle(); }
  function answerButtons() { return Array.prototype.slice.call(document.querySelectorAll('.answer')); }
  function btnFor(value) { return answerButtons().find(function (b) { return Number(b.querySelector('.val').textContent) === value; }); }
  function wrongBtn(ans) { if (ans === undefined) ans = G.question.answer; return answerButtons().find(function (b) { return Number(b.querySelector('.val').textContent) !== ans; }); }
  function key(k) { document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); }
  function rectOk(el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; }
  function overlaps(a, b) { var A = a.getBoundingClientRect(), B = b.getBoundingClientRect(); return !(A.right <= B.left || B.right <= A.left || A.bottom <= B.top || B.bottom <= A.top); }
  function inside(pt, el) { var r = el.getBoundingClientRect(); return pt.x >= r.left && pt.x <= r.right && pt.y >= r.top && pt.y <= r.bottom; }
  function handPoint() { var r = $('hand').getBoundingClientRect(); return { x: parseFloat($('hand').style.left), y: parseFloat($('hand').style.top) + 4 }; }

  // Play the current stage through the real buttons. mistakes = wrong answers to give first.
  async function playStageUI(mistakes, watch) {
    var guard = 0, made = 0;
    while (guard++ < 700) {
      await run(0.4);
      if (app.visible('endScreen')) return guard;
      if (app.visible('levelScreen')) { $('btn-fight').click(); continue; }
      if (app.visible('feedback')) { $('btn-continue').click(); continue; }
      if (app.pending) { btnFor(app.pending.q.answer).click(); continue; }
      if (G.phase === 'question' && !answerButtons()[0].disabled) {
        if (watch) watch();
        if (made < (mistakes || 0)) { made++; wrongBtn().click(); } else btnFor(G.question.answer).click();
      }
    }
    return guard;
  }

  async function uiTests() {
    await settle(); await settle();
    check('UI: title screen is shown first', app.visible('intro') && !app.visible('hud') && /0 \/ 18/.test($('bestLine').textContent));
    check('UI: no wall of How to play text any more', !$('help') && /Training/.test($('btn-help').textContent));

    // ---- hero choice before the first game
    $('btn-play').click();
    await run(0.3);
    var heroBtns = Array.prototype.slice.call(document.querySelectorAll('#heroList .hero'));
    check('Heroes: the first Play asks you to pick a hero', app.visible('heroScreen') && !app.visible('intro') && heroBtns.length === 5);
    check('Heroes: the Knight is picked at first and every hero has a name and power',
      heroBtns[0].classList.contains('on') && heroBtns.every(function (b) { return b.querySelector('.hname').textContent.length > 2 && b.querySelector('.hpower').textContent.length > 2; }));
    check('Heroes: hero buttons and Start fit on screen and are big enough to tap',
      heroBtns.every(function (b) { var r = b.getBoundingClientRect(); return rectOk(b) && r.height >= 44; }) && rectOk($('btn-hero-go')),
      heroBtns.map(function (b) { var r = b.getBoundingClientRect(); return Math.round(r.top) + '-' + Math.round(r.bottom); }).join(',') + ' go ' + Math.round($('btn-hero-go').getBoundingClientRect().bottom));
    heroBtns[1].click(); await run(0.3);
    heroBtns = Array.prototype.slice.call(document.querySelectorAll('#heroList .hero'));
    check('Heroes: tapping the Mage picks it and says what it does', app.progress.hero === 'mage' && heroBtns[1].classList.contains('on') && !heroBtns[0].classList.contains('on') &&
      /Mage/.test($('heroInfo').textContent) && /Mage/.test($('btn-hero-go').textContent));
    heroBtns[0].click(); await run(0.3);
    $('btn-hero-go').click();
    check('Heroes: Start remembers the choice and goes on', app.progress.heroChosen && app.progress.hero === 'knight' && !app.visible('heroScreen'));

    // ---- guided first fight
    await run(0.5);
    check('Training: the first Play starts the guided fight', app.mode === 'tutorial' && app.visible('panel') && app.visible('coach') && !!app.pending);
    check('Training: a pointing hand shows which answer to tap', app.visible('hand') && inside(handPoint(), btnFor(9)), JSON.stringify(handPoint()));
    check('Training: the coach sits above the question, not on it', !overlaps($('coach'), $('panel')) && rectOk($('coach')));
    btnFor(8).click(); await run(0.3);
    check('Training: a wrong first tap gets a hint and another go', !!app.pending && /Count on from 6/.test($('coach').textContent));
    btnFor(9).click(); await run(3);
    check('Training: step 2 asks for a wrong answer on purpose', !!app.pending && /Tap 13/.test($('coach').textContent) && inside(handPoint(), btnFor(13)));
    btnFor(13).click(); await run(1.5);
    check('Training: the mistake card says what was picked and why it tempts', app.visible('feedback') && /You picked 13\./.test($('fbChosen').textContent) && /taking away, not adding/.test($('fbChosen').textContent), $('fbChosen').textContent);
    check('Training: no heart is lost in training', document.querySelectorAll('#hearts svg:not(.lost)').length === 5);
    $('btn-continue').click(); await run(0.5);
    check('Training: then a similar question to try', !!app.pending && app.visible('practiceTag') && app.pending.q.kind === 'sub');
    btnFor(app.pending.q.answer).click(); await run(2.5);
    check('Training: step 3 shows the timer bar', !!app.pending && !$('panel').classList.contains('notimer') && /bar/.test($('coach').textContent));
    await run(22);
    check('Training: running out of time in training costs nothing', !!app.pending && document.querySelectorAll('#hearts svg:not(.lost)').length === 5);
    btnFor(12).click(); await run(3);
    check('Training: finishing it says you are ready and is remembered', app.visible('endScreen') && /ready/.test($('endTitle').textContent) && app.progress.tutorial && /map/.test($('btn-next').textContent));
    $('btn-next').click();

    // ---- the stage map
    check('Map: shows 6 stages and 0 / 18 stars', app.visible('mapScreen') && document.querySelectorAll('.stage-pin').length === 6 && /0 \/ 18/.test($('mapStars').textContent));
    var pins = document.querySelectorAll('.stage-pin');
    check('Map: only stage 1 is open; the others say how to open them', !pins[0].classList.contains('locked') &&
      Array.prototype.slice.call(pins, 1).every(function (p) { return p.classList.contains('locked') && /Clear/.test(p.textContent); }));
    var W3 = app.world, has3D = !!W3.ok, MD = W3.debug;
    check('Map: a 3D model of the kingdom with six areas joined by one road', !has3D || (MD.mapMode() && MD.mapGroup.visible && MD.mapAreas.length === 6 && !!MD.road && MD.stageGroups.every(function (g) { return !g.visible; })));
    function knightFoot() { return W3.mapKnightScreen(); }
    function areaPt(i) { return W3.mapScreen(i); }
    function near(a, b, d) { return Math.abs(a.x - b.x) < d && Math.abs(a.y - b.y) < d; }
    function inMapView(p) { var r = MD.region(); return p.x > 0 && p.x < r.vw && p.y > r.top && p.y < r.top + r.vh; }
    check('Map: the Knight stands on stage 1 at the start, in view', app.mapAt() === 0 && (!has3D || (near(knightFoot(), areaPt(0), 3) && inMapView(knightFoot()) && MD.knightAnim() === 'Idle_A')));
    var labels = Array.prototype.slice.call(document.querySelectorAll('.stage-pin .label'));
    var clash = [];
    labels.forEach(function (a, i) { labels.forEach(function (b, j) { if (i < j && overlaps(a, b)) clash.push(i + 1 + '/' + (j + 1)); }); });
    var bars = [$('mapTop'), $('mapBottom')], underBar = [];
    Array.prototype.forEach.call(pins, function (p, i) { if (overlaps(p, bars[0]) || overlaps(p, bars[1]) || overlaps(p.querySelector('.label'), bars[1])) underBar.push(i + 1); });
    check('Map: stage markers and names fit on screen, clear of each other and of the bars', labels.every(rectOk) && Array.prototype.every.call(pins, rectOk) && clash.length === 0 && underBar.length === 0, clash.join(' ') + ' | ' + underBar.join(' '));
    pins[3].click();
    check('Map: tapping a locked stage says how to open it', /Clear Old Bridge/.test($('mapInfo').textContent));
    check('Map: a locked stage does not start', app.visible('mapScreen') && app.mode === 'map');
    check('Map: stage buttons fit on screen', Array.prototype.every.call(pins, function (p) { var r = p.getBoundingClientRect(); return r.height >= 44 && r.right <= innerWidth + 1; }) && rectOk($('btn-armoury')));
    $('btn-map-back').click();
    check('Map: Back returns to the title', app.visible('intro'));
    $('btn-play').click();
    check('Map: the next Play goes straight to the map (training is done)', app.visible('mapScreen'));
    document.querySelectorAll('.stage-pin')[0].click();
    check('UI: stage 1 card names the Captain and how stars work', app.visible('levelScreen') && $('lvName').textContent === 'Forest Gate' &&
      /Captain Rattlebones/.test($('lvGoal').textContent) && /No mistakes = ★★★/.test($('lvStars').textContent) && $('lvTip').textContent.length > 10);
    $('btn-fight').click();
    await run(1);
    check('UI: question appears with 4 enabled answers', G.phase === 'question' && document.querySelectorAll('.answer:not(:disabled)').length === 4 && $('questionText').textContent.indexOf('?') >= 0);

    // layout on this screen size
    var answers = answerButtons();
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
    check('Layout: camera buttons (48px) on screen, clear of the top bar and question panel',
      app.visible('camCtrls') && rectOk($('cam-reset')) && $('cam-reset').getBoundingClientRect().height >= 48 && camR.top >= hudR.bottom - 14 &&
      (camR.bottom <= panR.top || camR.right <= panR.left), JSON.stringify({ cam: [camR.left, camR.top, camR.right, camR.bottom], hudBottom: hudR.bottom, panel: [panR.left, panR.top] }));
    app.showCamHint(true);
    check('Layout: the camera tip never covers the question or answers', app.visible('camHint') && !overlaps($('camHint'), $('panel')) && rectOk($('camHint')),
      JSON.stringify({ hint: $('camHint').getBoundingClientRect(), panel: panR }));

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

    var before = G.score, ans = G.question.answer;
    var good = btnFor(ans);
    good.click(); good.click(); wrongBtn(ans).click(); // triple tap: only the first counts
    check('UI: right answer adds points once, even with extra taps', G.score > before && G.totalAnswered === 1 && good.classList.contains('right'));
    var blank = $('questionText').querySelector('.blank');
    check('UI: the right answer is written into the ? box', blank && blank.textContent === String(ans) && blank.classList.contains('filled'));
    check('UI: right answers get a ✓ mark, not only a colour', getComputedStyle(good, '::after').content.indexOf('✓') >= 0, getComputedStyle(good, '::after').content);
    await run(3);
    check('UI: next skeleton comes after a right answer, and the camera tip has gone', G.phase === 'question' && G.correctInLevel === 1 && $('progressText').textContent.indexOf('1 / 5') === 0 && !app.visible('camHint'));

    var wans = G.question.answer, wb = wrongBtn(wans), picked = Number(wb.querySelector('.val').textContent);
    wb.click();
    await run(2);
    check('UI: wrong answer shows the tip and the right answer', app.visible('feedback') && G.hearts === 4 && $('fbAnswer').textContent.indexOf(String(wans)) >= 0 && $('fbExplain').textContent.length > 5 && wb.classList.contains('wrong'));
    check('UI: the mistake card says which answer was picked and why it tempts', $('fbChosen').textContent.indexOf('You picked ' + picked + '.') === 0 && $('fbChosen').textContent.length > 25, $('fbChosen').textContent);
    check('UI: wrong answers get a ✗ mark', getComputedStyle(wb, '::after').content.indexOf('✗') >= 0);
    check('UI: hearts bar shows 4 hearts', document.querySelectorAll('#hearts svg:not(.lost)').length === 4);
    await run(3);
    check('UI: game waits for the child before moving on', app.visible('feedback') && G.phase === 'resolving' && /like it/.test($('btn-continue').textContent));
    $('btn-continue').click();
    await run(1.5);
    var pq = app.pending && app.pending.q;
    check('UI: then one similar question, with no heart at risk', !!pq && pq.practice && pq.kind === G.lastResult.question.kind && app.visible('practiceTag') && $('panel').classList.contains('notimer'));
    wrongBtn(pq.answer).click();
    await run(0.3);
    check('UI: a wrong try shows the answer and costs nothing', G.hearts === 4 && /The answer is/.test($('practiceTag').textContent));
    await run(3);
    check('UI: next skeleton after the try', G.phase === 'question' && !app.visible('feedback') && !app.visible('practiceTag'));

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
    check('UI: running out of time costs a heart and says "Too slow!"', G.hearts === 3 && $('fbTitle').textContent === 'Too slow!' && /Time ran out/.test($('fbChosen').textContent));
    key('Enter');
    await run(1.5);
    check('UI: Enter works as "Try one like it"', !!app.pending);
    key(String(app.pending.q.choices.indexOf(app.pending.q.answer) + 1));
    await run(3);
    check('UI: keys answer the try too, then the fight goes on', G.phase === 'question');

    // lose all hearts -> game over, but the map keeps its progress
    for (var i = 0; i < 3; i++) {
      wrongBtn().click(); await run(2); $('btn-continue').click(); await run(1.5);
      if (app.pending) { btnFor(app.pending.q.answer).click(); await run(2.5); }
    }
    check('UI: losing every heart shows Game Over', app.visible('endScreen') && $('endKicker').textContent === 'Game over' && G.phase === 'over');
    check('UI: losing keeps the map (only this stage ends)', app.progress.unlocked === 1 && /Try Forest Gate again/.test($('endMsg').textContent) && /Try again/.test($('btn-again').textContent) && !app.visible('btn-next'));
    check('UI: end screen shows score and accuracy', $('stScore').textContent === String(G.score) && /%$/.test($('stAcc').textContent));
    check('UI: end screen buttons on screen', ['btn-again', 'btn-end-map'].map($).every(rectOk));

    // replay
    $('btn-again').click();
    check('UI: Try again restarts the same stage with 5 hearts', G.score === 0 && G.hearts === 5 && G.levelIndex === 0 && G.streak === 0 && G.totalAnswered === 0 && app.visible('levelScreen') && !app.visible('endScreen'));
    check('UI: HUD reset after replay', $('score').textContent === '0' && document.querySelectorAll('#hearts svg:not(.lost)').length === 5);
    $('btn-fight').click(); await run(1);
    check('UI: replayed stage plays normally', G.phase === 'question' && document.querySelectorAll('.answer:not(:disabled)').length === 4);

    // restart from pause in the middle of an animation
    btnFor(G.question.answer).click();
    await run(0.3);
    $('btn-pause').click(); $('btn-restart').click();
    await run(3);
    check('UI: Restart mid-animation leaves no leftovers', G.score === 0 && G.phase === 'levelIntro' && app.visible('levelScreen') && !app.visible('pauseScreen'));

    // clear stage 1 with no mistakes, watching the Captain fight
    var seen = { hud: false, times: [], qs: 0 };
    await playStageUI(0, function () {
      if (G.boss) { seen.qs++; seen.times.push(G.timeLimit); if ($('hud').classList.contains('boss') && /Captain Rattlebones/.test($('progressText').textContent)) seen.hud = true; }
    });
    check('Boss: the Captain comes after the skeletons and takes 3 hits', seen.qs === 3 && seen.hud, JSON.stringify(seen));
    check('Stage clear: Captain beaten, 3 stars for no mistakes', app.visible('endScreen') && $('endKicker').textContent === 'Stage clear!' &&
      /Captain Rattlebones/.test($('endTitle').textContent) && $('endStars').querySelectorAll('span:not(.off)').length === 3);
    check('Stage clear: says what was unlocked (next stage and a cape)', /Village Square/.test($('endUnlocks').textContent) && /Forest green cape/.test($('endUnlocks').textContent), $('endUnlocks').textContent);
    check('Stage clear: progress saved', app.progress.unlocked === 2 && app.progress.stars[0] === 3 && app.progress.bosses[0] && app.progress.best[0] === G.score);
    $('btn-end-map').click();
    check('Walk: back on the map the Knight starts at the stage he cleared', app.mapAt() === 0 && document.querySelector('.stage-pin[data-stage="1"]').classList.contains('waiting') && (!has3D || near(knightFoot(), areaPt(0), 3)));
    await run(1.5);
    if (has3D) {
      var mid = knightFoot(), p0 = areaPt(0), p1 = areaPt(1);
      check('Walk: the 3D Knight walks along the road toward the next area', MD.knightAnim() === 'Walking_A' &&
        !near(mid, p0, 12) && !near(mid, p1, 12) && mid.x > Math.min(p0.x, p1.x) - 40 && mid.x < Math.max(p0.x, p1.x) + 40 && MD.mapTrail() > 0.02 && MD.mapTrail() < 1 / 6);
    }
    await run(2.5);
    check('Walk: he arrives at Village Square, which opens, and the road behind him turns gold', app.mapAt() === 1 &&
      (!has3D || (near(knightFoot(), areaPt(1), 3) && MD.knightAnim() === 'Idle_A' && Math.abs(MD.mapTrail() - 1 / 6) < 0.01)) &&
      document.querySelector('.stage-pin[data-stage="1"]').classList.contains('arrive') && /Village Square/.test($('mapInfo').textContent));
    pins = document.querySelectorAll('.stage-pin');
    check('Map: stage 1 shows ★★★ and its Captain badge; stage 2 is open', /★★★/.test(pins[0].textContent) && /🛡/.test(pins[0].textContent) && !pins[1].classList.contains('locked') && pins[2].classList.contains('locked'));
    // the Armoury after one stage: the green cape is earned, the golden one is not yet
    $('btn-armoury').click();
    var gearBtns = document.querySelectorAll('#armouryList .gear');
    check('Armoury: lists every item with how to earn it', app.visible('armouryScreen') && gearBtns.length === KMA.GEAR.length &&
      Array.prototype.every.call(gearBtns, function (b) { return b.querySelector('.how').textContent.length > 5; }));
    var goldBtn = document.querySelector('[data-gear="cape_gold"]');
    check('Armoury: gear not yet earned is locked and says how to get it', goldBtn.classList.contains('locked') && /🔒/.test(goldBtn.textContent) && /Skeleton King/.test(goldBtn.textContent));
    goldBtn.click();
    check('Armoury: tapping locked gear does nothing', app.progress.gear.cape === 'cape_red');
    document.querySelector('[data-gear="cape_green"]').click();
    check('Armoury: earned gear can be worn and is saved', app.progress.gear.cape === 'cape_green' && document.querySelector('[data-gear="cape_green"]').classList.contains('on'));
    check('Armoury: the card fits on screen beside the Knight', rectOk(document.querySelector('.armoury-card')) && rectOk($('btn-armoury-back')));
    $('btn-armoury-back').click();
    check('Armoury: Back returns to the map', app.visible('mapScreen'));
    pins = document.querySelectorAll('.stage-pin');
    pins[0].click(); $('btn-fight').click();
    await playStageUI(2);
    check('Replay: two mistakes give 2 stars but the best (3) is kept', $('endStars').querySelectorAll('span:not(.off)').length === 2 && app.progress.stars[0] === 3 && !/Village Square/.test($('endUnlocks').textContent));
    $('btn-again').click();
    check('Replay button restarts the same stage', app.visible('levelScreen') && G.levelIndex === 0);
    app.showMap();
    document.querySelectorAll('.stage-pin')[1].click();
    // stages 2 to 6 through "Next stage"
    var stageOk = [];
    for (var s = 1; s < 6; s++) {
      if (!app.visible('levelScreen') || G.levelIndex !== s) { stageOk.push('stage ' + (s + 1) + ' did not open'); break; }
      await playStageUI(s === 2 ? 1 : 0);
      if (G.phase !== 'won') { stageOk.push('stage ' + (s + 1) + ' not won'); break; }
      if (s < 5) $('btn-next').click();
    }
    check('UI: Next stage plays through all six stages', stageOk.length === 0, stageOk.join(','));
    check('Victory: the Skeleton King falls at the end', app.visible('endScreen') && $('endKicker').textContent === 'Victory!' && /Skeleton King/.test($('endTitle').textContent) && !app.visible('btn-next') && /Golden cape/.test($('endUnlocks').textContent), $('endTitle').textContent);
    check('Progress: all Captains and the King beaten, 17 of 18 stars', app.progress.bosses.every(Boolean) && app.progress.stars[2] === 2 && KMA.totalStars(app.progress) === 17, JSON.stringify(app.progress.stars));

    // the Armoury
    app.showMap();
    check('Map: shows 17 / 18 stars and a crown for the King', /17 \/ 18/.test($('mapStars').textContent) && /👑/.test(document.querySelectorAll('.stage-pin')[5].textContent));
    await run(4);
    check('Walk: after the King the Knight marches to the throne', app.mapAt() === 6 && (!has3D || MD.mapTrail() > 0.999) && /throne/.test($('mapInfo').textContent));
    $('btn-armoury').click();
    check('Armoury: everything is earned after a near-perfect run', document.querySelectorAll('#armouryList .gear.locked').length === 0);
    document.querySelector('[data-gear="cape_gold"]').click();
    document.querySelector('[data-gear="greatsword"]').click();
    check('Armoury: the King\'s golden cape and the Great sword can be worn', app.progress.gear.cape === 'cape_gold' && app.progress.gear.sword === 'greatsword');
    $('btn-armoury-back').click();
    $('btn-map-back').click();
    check('UI: title shows the stars collected', app.visible('intro') && /17 \/ 18/.test($('bestLine').textContent) && !app.visible('hud') && !app.visible('panel'));
  }

  // ------------------------------------------------ 4. the real 3D stages, bosses and camera
  async function world3DTests() {
    try { await app.init3D(); } catch (err) { check('3D: arena loads (WebGL)', false, err && err.message); return; }
    var Wd = app.world, D = Wd.debug, T = D.THREE;
    check('3D: arena loads (WebGL)', Wd.ok);
    // play a real stage so the top bar and panel are on screen like in a game
    app.playStage(0, true); $('btn-fight').click();
    await run(1.5);
    var zone = new T.Box3(new T.Vector3(WD.FIGHT_ZONE.xMin + 0.3, -1, WD.FIGHT_ZONE.zMin + 0.6), new T.Vector3(WD.FIGHT_ZONE.xMax - 0.3, 3, WD.FIGHT_ZONE.zMax - 0.6));
    var hidden = [], offScreen = [], onPath = [], loaded = [];
    var v = new T.Vector3(), ray = new T.Ray(), hitP = new T.Vector3();
    function viewCheck(st, props, yaw, foeH) {
      var reg = D.region(), cam3 = D.camera;
      [D.knight, D.skeleton].forEach(function (who, wi) {
        var s = wi ? foeH / 2.1 : 1;
        [0.3, wi ? foeH - 0.2 : 1.9].forEach(function (hgt) {
          v.set(who.position.x, hgt, who.position.z).project(cam3);
          var sx = (v.x + 1) / 2 * reg.w, sy = (1 - v.y) / 2 * reg.h;
          if (sx < -2 || sx > reg.vw + 2 || sy < reg.top - 2 || sy > reg.top + reg.vh + 2) {
            if (offScreen.length < 4) offScreen.push(st.title + ' yaw ' + yaw + ' ' + (wi ? 'foe' : 'knight') + ' at ' + Math.round(sx) + ',' + Math.round(sy));
          }
        });
        [0.3 * s, 1.9 * s].forEach(function (hgt) {
          // anything between the camera and the fighter must have faded away
          var aim = new T.Vector3(who.position.x, hgt, who.position.z), len = aim.distanceTo(cam3.position);
          ray.set(cam3.position, aim.clone().sub(cam3.position).normalize());
          props.forEach(function (p) {
            var blocks = p.box.containsPoint(cam3.position) || (ray.intersectBox(p.box, hitP) && hitP.distanceTo(cam3.position) < len - 0.3);
            if (blocks && p.fade > 0.3 && hidden.length < 4) hidden.push(st.title + ' yaw ' + yaw + ' ' + p.key + ' in front of the ' + (wi ? 'foe' : 'knight'));
          });
        });
      });
    }
    var views = 0;
    for (var si = 0; si < WD.STAGES.length; si++) {
      Wd.setStage(si);
      var props = D.props(si), st = WD.STAGES[si];
      if (props.length !== layouts[si].length || D.stageGroups.filter(function (g) { return g.visible; }).length !== 1 ||
          D.scene.background.getHex() !== st.sky || D.groundColor() !== st.ground) loaded.push(st.title);
      props.forEach(function (p) { if (p.box.intersectsBox(zone)) onPath.push(st.title + ' ' + p.key); });
      // the stage's skeletons, and its boss (the King on the last stage)
      [['minion', 2.1], [si === 5 ? 'king' : 'captain', D.foes[si === 5 ? 'king' : 'captain'].h]].forEach(function (fc) {
        D.setFoe(fc[0]); D.skeleton.visible = true;
        for (var yaw = 0; yaw < 360; yaw += 30) {
          for (var pi = 0; pi < 3; pi++) {
            for (var ap = 0; ap <= 1; ap += 0.5) {
              app.cam.reset(); app.cam.yaw = yaw * Math.PI / 180; app.cam.pitch = [WD.CAM.pitchMin, WD.CAM.pitch, WD.CAM.pitchMax][pi];
              D.setApproach(ap); Wd.snapCamera(); views++;
              viewCheck(st, props, yaw, fc[1]);
            }
          }
        }
      });
    }
    D.setFoe('minion');
    check('3D: each stage builds its own scenery, sky and ground', loaded.length === 0, loaded.join(','));
    check('3D: no scenery stands on the fighting path in any stage', onPath.length === 0, onPath.slice(0, 5).join(' | '));
    check('3D: Knight, skeletons and bosses on screen from every camera angle in all 6 stages (' + views + ' views)', offScreen.length === 0, offScreen.join(' | '));
    check('3D: scenery in front of a fighter always fades out (nothing hides them)', hidden.length === 0, hidden.join(' | '));

    // bosses
    check('3D: the Captain and the Skeleton King are bigger than a skeleton', D.foes.captain.h > 2.1 && D.foes.king.h > D.foes.captain.h && D.foes.king.root !== D.foes.captain.root);
    var crownW = new T.Vector3(); D.crown.getWorldPosition(crownW);
    D.setFoe('king'); D.skeleton.position.set(0, 0, WD.SPAWN_Z); D.skeleton.updateMatrixWorld(true); D.crown.getWorldPosition(crownW);
    check('3D: the Skeleton King wears a crown on his head', !!D.crown.parent && crownW.y > 2.4 && crownW.y < 4.2 && Math.abs(crownW.z - WD.SPAWN_Z) < 1, crownW.y.toFixed(2));
    D.setFoe('minion');

    // the knight's strike never hides the skeleton
    var blocked = [];
    for (var yaw2 = 0; yaw2 < 360; yaw2 += 30) {
      app.playStage(0, true); $('btn-fight').click(); await run(1.2);
      app.cam.reset(); app.cam.yaw = yaw2 * Math.PI / 180; Wd.snapCamera();
      btnFor(G.question.answer).click();
      await run(0.75);
      var ls = Wd.lastStrike, c3 = D.camera.position, k = D.knight.position, f = ls.foe;
      // distance from the knight to the camera-to-skeleton sight line (seen from above)
      var dx = f.x - c3.x, dz = f.z - c3.z, len2 = dx * dx + dz * dz, t = ((k.x - c3.x) * dx + (k.z - c3.z) * dz) / len2;
      var px = c3.x + dx * t, pz = c3.z + dz * t, off = Math.hypot(k.x - px, k.z - pz);
      v.set(k.x, 1.1, k.z).project(D.camera); var kx = v.x; v.set(f.x, 1.1, f.z).project(D.camera);
      var sep = Math.abs(kx - v.x) / 2 * D.region().w;
      if (off < 0.75 || sep < 30) blocked.push('yaw ' + yaw2 + ' off ' + off.toFixed(2) + ' sep ' + Math.round(sep));
    }
    check('3D: the Knight steps beside the skeleton to strike, never in front of it (12 camera angles)', blocked.length === 0, blocked.join(' | '));

    // Armoury in 3D
    Wd.equip({ cape: 'cape_blue', shield: 'shield_spikes', sword: 'axe' });
    var hd = D.held();
    check('3D: the Armoury changes the Knight\'s weapon, shield and cape', hd.sword === D.heldModel('g_axe') && hd.shield === D.heldModel('g_shield_spikes') &&
      hd.cape && hd.cape.material.color.getHex() === new D.THREE.Color(0x2563c9).convertSRGBToLinear().getHex() && !hd.cape.material.map);
    Wd.equip({ cape: 'cape_red', shield: 'shield_badge', sword: 'sword_knight' });
    hd = D.held();
    check('3D: the starter gear comes back', hd.sword === D.heldModel('sword') && !!hd.cape.material.map);

    // Armoury pictures: every item is drawn in 3D, and drawing them leaves the Knight as he was
    var kParent = D.knight.parent, kPos = D.knight.position.clone(), kRot = D.knight.rotation.y, capeMat = hd.cape.material;
    var picGear = { cape: 'cape_red', shield: 'shield_badge', sword: 'sword_knight' }, pics = {};
    KMA.GEAR.forEach(function (g) { pics[g.id] = Wd.gearPicture(g.id, picGear); });
    var noPic = KMA.GEAR.filter(function (g) { return !/^data:image\/png/.test(pics[g.id] || ''); }).map(function (g) { return g.id; });
    check('Armoury 3D: every item has a 3D picture', noPic.length === 0, noPic.join(','));
    check('Armoury 3D: drawing the pictures leaves the Knight in place, with his own cape', D.knight.parent === kParent &&
      D.knight.position.distanceTo(kPos) < 1e-6 && Math.abs(D.knight.rotation.y - kRot) < 1e-6 && hd.cape.material === capeMat);
    // a picture shows something: many pixels differ from the plain background, and the capes really differ in colour
    async function picStats(src) {
      var im = new Image(); im.src = src;
      await new Promise(function (r) { im.onload = r; im.onerror = r; });
      var cv = document.createElement('canvas'); cv.width = cv.height = 48;
      var cx = cv.getContext('2d'); cx.drawImage(im, 0, 0, 48, 48);
      var d = cx.getImageData(0, 0, 48, 48).data, bg = [d[0], d[1], d[2]], busy = 0, sum = [0, 0, 0];
      for (var q = 0; q < d.length; q += 4) {
        if (Math.abs(d[q] - bg[0]) + Math.abs(d[q + 1] - bg[1]) + Math.abs(d[q + 2] - bg[2]) > 40) busy++;
        sum[0] += d[q]; sum[1] += d[q + 1]; sum[2] += d[q + 2];
      }
      return { busy: busy / (48 * 48), avg: sum.map(function (v) { return v / (48 * 48); }) };
    }
    var empty = [], stats = {};
    for (var gi = 0; gi < KMA.GEAR.length; gi++) {
      var gg = KMA.GEAR[gi]; if (!pics[gg.id]) continue;
      stats[gg.id] = await picStats(pics[gg.id]);
      if (stats[gg.id].busy < 0.04) empty.push(gg.id + ' ' + stats[gg.id].busy.toFixed(3));
    }
    check('Armoury 3D: each picture shows its item, not an empty box', empty.length === 0, empty.join(', '));
    var sg = stats.cape_green, sb = stats.cape_blue, sr = stats.cape_red;
    // the Armoury screen itself: pictures in the cards, the Knight in view beside or above the card
    var savedP = app.progress, ap = KMA.newProgress(); ap.tutorial = true; app.progress = ap;
    app.showArmoury(); await run(0.3);
    var listBox = $('armouryList').getBoundingClientRect(), gimgs = document.querySelectorAll('#armouryList .gear .gimg');
    check('Armoury 3D: each item shows its 3D picture, fitting in its card', gimgs.length === KMA.GEAR.length &&
      Array.prototype.every.call(gimgs, function (im) { var r = im.getBoundingClientRect(), b = im.parentNode.getBoundingClientRect(); return r.width >= 56 && r.left >= b.left - 1 && r.right <= b.right + 1 && r.right <= listBox.right + 1; }),
      gimgs.length + ' pictures');
    var kv = D.knight.position.clone(); kv.y += 1.1; kv.project(D.camera);
    var ks = { x: (kv.x + 1) / 2 * innerWidth, y: (1 - kv.y) / 2 * innerHeight }, acr = document.querySelector('.armoury-card').getBoundingClientRect();
    check('Armoury 3D: the Knight stands in view, not hidden behind the card', ks.x > 0 && ks.x < innerWidth && ks.y > 0 && ks.y < innerHeight &&
      !(ks.x > acr.left && ks.x < acr.right && ks.y > acr.top && ks.y < acr.bottom), Math.round(ks.x) + ',' + Math.round(ks.y));
    app.progress = savedP; app.goToMenu();
    check('Armoury 3D: the cape pictures show each cape\'s colour', !!(sg && sb && sr) && sg.avg[1] > sb.avg[1] - 1 && sb.avg[2] > sg.avg[2] && sr.avg[0] > sb.avg[0],
      sg && sb && sr ? JSON.stringify([sr.avg, sg.avg, sb.avg].map(function (a) { return a.map(Math.round); })) : 'missing');

    // heroes: each one loads with its own weapon, can be swapped in, and attacks with its own effect
    var startPos = D.knight.position.clone(), heroIds = KMA.HEROES.map(function (h) { return h.id; });
    var notLoaded = [], noPicH = [];
    heroIds.forEach(function (id) {
      if (Wd.setHero(id) !== id || Wd.hero() !== id || !D.heroRecs[id]) notLoaded.push(id);
      var vis = heroIds.filter(function (h) { return D.heroRecs[h] && D.heroRecs[h].root.visible; });
      if (vis.length !== 1 || vis[0] !== id || D.knight !== D.heroRecs[id].root || D.knight.position.distanceTo(startPos) > 1e-6) notLoaded.push(id + ' shown:' + vis.join('+'));
      if (!/^data:image\/png/.test(Wd.heroPicture(id) || '')) noPicH.push(id);
    });
    check('Heroes 3D: all five heroes load and swap in one at a time, in the same spot', notLoaded.length === 0, notLoaded.join(', '));
    check('Heroes 3D: every hero has a 3D portrait', noPicH.length === 0, noPicH.join(','));
    var R = D.heroRecs;
    check('Heroes 3D: each hero holds their own weapon (wand, bow, axe, two daggers)', !!R.mage.wand && R.mage.wand.parent === R.mage.rh && !!R.ranger.bow && R.ranger.bow.parent === R.ranger.lh &&
      R.barbarian.rh.children.length === 1 && R.rogue.rh.children.length === 1 && R.rogue.lh.children.length === 1);
    var strikeBad = [];
    for (var hi = 0; hi < heroIds.length; hi++) {
      var hid = heroIds[hi];
      Wd.setHero(hid);
      app.playStage(0, true); $('btn-fight').click(); await run(1.2);
      var kStart = D.knight.position.clone(), maxFx = 0, maxMove = 0;
      btnFor(G.question.answer).click();
      for (var fr = 0; fr < 60; fr++) { app.step(1 / 30); await Promise.resolve(); await Promise.resolve(); maxFx = Math.max(maxFx, Wd.fxCount()); maxMove = Math.max(maxMove, D.knight.position.distanceTo(kStart)); }
      var hdef = KMA.heroById(hid), ls2 = Wd.lastStrike || {};
      var ok = ls2.hero === hid && maxFx > 0 && (hdef.style === 'ranged' ? (ls2.ranged && maxMove < 0.05) : (!ls2.ranged && maxMove > 0.5));
      if (!ok) strikeBad.push(hid + ' fx ' + maxFx + ' moved ' + maxMove.toFixed(2) + ' ranged ' + !!ls2.ranged);
    }
    check('Heroes 3D: every hero attacks with an effect (Mage and Ranger shoot from where they stand, the others run in)', strikeBad.length === 0, strikeBad.join(' | '));
    // the Mage's magic starts at the tip of the wand and flies to the foe
    Wd.setHero('mage');
    app.playStage(0, true); $('btn-fight').click(); await run(1.2);
    var tip = D.fx.castPoint().clone(), wandW = new T.Vector3(); R.mage.wand.getWorldPosition(wandW);
    var chest = D.fx.foeChest(), boltStart = null, boltLate = null;
    D.fx.projectile('magic', tip.clone(), chest, false);
    var boltObj = function () { var o = null; D.scene.traverse(function (c) { if (c.isPointLight && c.parent && c.parent.parent === D.scene && c.parent.visible) o = c.parent; }); return o; };
    var b0 = boltObj(); if (b0) boltStart = b0.position.clone();
    app.step(1 / 30); app.step(1 / 30); app.step(1 / 30);
    var b1 = boltObj(); if (b1) boltLate = b1.position.clone();
    check('Heroes 3D: the Mage\'s magic leaves the wand tip and flies toward the foe', tip.distanceTo(wandW) < 1.0 && !!boltStart && boltStart.distanceTo(tip) < 0.3 && !!boltLate &&
      boltLate.distanceTo(chest) < boltStart.distanceTo(chest) - 0.3, boltStart && boltLate ? boltStart.distanceTo(chest).toFixed(2) + ' -> ' + boltLate.distanceTo(chest).toFixed(2) : 'no bolt');
    await run(1.5);
    check('Heroes 3D: effects clear away after the attack', Wd.fxCount() === 0, Wd.fxCount());
    Wd.setHero('knight');
    check('Heroes 3D: the Knight comes back', Wd.hero() === 'knight' && R.knight.root.visible && !R.mage.root.visible);

    // training target
    app.startTutorial(); await run(0.5);
    check('3D: the guided fight uses a training target, not a skeleton', D.skeleton === D.foes.dummy.root && D.skeleton.visible && !D.foes.minion.root.visible);

    // stage follows the level
    app.startGame(0);
    check('3D: Stage 1 uses the forest', Wd.stage === 0 && document.body.getAttribute('data-stage') === 'forest');
    app.playStage(4, true);
    check('3D: Stage 5 uses the castle ruins', Wd.stage === 4 && document.body.getAttribute('data-stage') === 'castle');
    app.goToMenu();
    check('3D: main menu shows the first stage again', Wd.stage === 0);
    app.cam.reset();

    // the 3D kingdom map
    var savedProgress = app.progress, mp = KMA.newProgress(); mp.tutorial = true;
    KMA.recordStage(mp, 0, { stars: 3, flawlessBoss: true, score: 100 });
    app.progress = mp;
    app.walkNext(0);
    app.showMap();
    function nearPt(a, b, d) { return Math.abs(a.x - b.x) < d && Math.abs(a.y - b.y) < d; }
    function inView(pt) { var r = D.region(); return pt.x > 0 && pt.x < r.vw && pt.y > r.top && pt.y < r.top + r.vh; }
    check('Map 3D: the kingdom island replaces the stage, with six areas joined by one road', D.mapMode() && D.mapGroup.visible && D.mapAreas.length === 6 && !!D.road &&
      D.stageGroups.every(function (g) { return !g.visible; }) && Math.abs(D.knight.scale.x - 2.2) < 1e-6);
    var areas3 = [0, 1, 2, 3, 4, 5].map(function (i) { return Wd.mapScreen(i); });
    check('Map 3D: every area and the Knight are in view between the bars', areas3.every(inView) && inView(Wd.mapKnightScreen()) && nearPt(Wd.mapKnightScreen(), areas3[0], 3), JSON.stringify(areas3));
    var pins3 = Array.prototype.slice.call(document.querySelectorAll('.stage-pin')), labels3 = pins3.map(function (p) { return p.querySelector('.label'); });
    var clash3 = [], bars3 = [$('mapTop'), $('mapBottom')];
    pins3.forEach(function (a, i) {
      var r = a.getBoundingClientRect();
      if (Math.abs((r.left + r.right) / 2 - areas3[i].x) > 2) clash3.push('pin ' + (i + 1) + ' not under its area');
      if (!rectOk(a) || (labels3[i].getBoundingClientRect().width > 0 && !rectOk(labels3[i])) || r.height < 44) clash3.push('pin ' + (i + 1) + ' off screen');
      if (bars3.some(function (b) { return overlaps(a, b) || overlaps(labels3[i], b); })) clash3.push('pin ' + (i + 1) + ' under a bar');
      pins3.forEach(function (b, j) { if (i < j && (overlaps(labels3[i], labels3[j]) || overlaps(a, b) || overlaps(labels3[i], b) || overlaps(a, labels3[j]))) clash3.push((i + 1) + '/' + (j + 1)); });
    });
    check('Map 3D: stage markers sit under their areas, on screen and clear of each other and the bars', clash3.length === 0, clash3.join(', '));
    check('Map 3D: the road is gold only up to where the Knight starts', D.mapTrail() === 0 && D.knightAnim() === 'Idle_A');
    await run(1.6);
    var midK = Wd.mapKnightScreen();
    check('Map 3D: the Knight walks along the road (walking animation, between the two areas)', D.knightAnim() === 'Walking_A' && !nearPt(midK, areas3[0], 12) && !nearPt(midK, areas3[1], 12) &&
      D.mapTrail() > 0.02 && D.mapTrail() < 1 / 6 && inView(midK));
    await run(2.5);
    check('Map 3D: he stops at the next area, faces the camera and the road behind him is gold', nearPt(Wd.mapKnightScreen(), areas3[1], 3) && D.knightAnim() === 'Idle_A' &&
      Math.abs(D.mapTrail() - 1 / 6) < 0.01 && Math.abs(D.knight.rotation.y - D.mapYaw()) < 1e-6 && app.mapAt() === 1);
    document.querySelector('.stage-pin[data-stage="1"]').click();
    check('Map 3D: tapping a stage leaves the map for that stage, Knight back to normal size', !D.mapMode() && !D.mapGroup.visible && Wd.stage === 1 && D.stageGroups[1].visible && Math.abs(D.knight.scale.x - 1) < 1e-6);
    app.progress = savedProgress;
    app.goToMenu();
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
  }

  uiTests()
    .catch(function (err) { check('UI tests crashed', false, err && err.stack); })
    .then(function () { return /no3d/.test(location.hash) ? null : world3DTests(); })
    .catch(function (err) { check('3D tests crashed', false, err && err.stack); })
    .then(finish);
})();
