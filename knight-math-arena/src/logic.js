/* Knight Math Arena - game rules.
   Pure logic with no drawing code, so it can be tested on its own (see selftest.js). */
var KMA = (function () {
  'use strict';

  var MAX_HEARTS = 5;
  var MINUS = '−';

  // goal = skeletons to defeat (right answers) before the stage's boss comes
  // time = seconds before the skeleton reaches the knight (Normal timer)
  var LEVELS = [
    { id: 1, name: 'Forest Gate', skill: 'Adding and subtracting with numbers up to 20', goal: 5, time: 15,
      tip: 'Make a ten first: 8 + 5 → 8 + 2 = 10, then 3 more makes 13.' },
    { id: 2, name: 'Village Square', skill: 'Two-digit numbers', goal: 6, time: 18,
      tip: 'Add the tens first, then the ones: 34 + 25 → 34 + 20 = 54, then 54 + 5 = 59.' },
    { id: 3, name: 'Old Bridge', skill: 'Carrying and borrowing', goal: 6, time: 20,
      tip: 'When the ones make 10 or more, carry a ten: 47 + 38 → 40 + 30 = 70, 7 + 8 = 15, 70 + 15 = 85.' },
    { id: 4, name: 'Bone Yard', skill: 'Find the missing number', goal: 6, time: 22,
      tip: 'Use the opposite sum: ? + 25 = 60 → 60 ' + MINUS + ' 25 = 35.' },
    { id: 5, name: 'Castle Ruins', skill: 'Three-digit numbers', goal: 7, time: 26,
      tip: 'Hundreds, then tens, then ones: 345 + 230 → 345 + 200 = 545, then 545 + 30 = 575.' },
    { id: 6, name: "Skeleton King's Hall", skill: 'Mixed challenge: two steps and big numbers', goal: 8, time: 26,
      tip: 'Two steps? Work left to right: 48 + 30 ' + MINUS + ' 20 → 78 ' + MINUS + ' 20 = 58.' }
  ];

  // The boss at the end of each stage. Each right answer is one hit.
  var BOSSES = [
    { name: 'Captain Rattlebones', hp: 3 },
    { name: 'Captain Grimjaw', hp: 3 },
    { name: 'Captain Mossbone', hp: 4 },
    { name: 'Captain Cryptkeeper', hp: 4 },
    { name: 'Captain Ironskull', hp: 5 },
    { name: 'The Skeleton King', hp: 6, king: true }
  ];

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function ri(rng, min, max) { return min + Math.floor(rng() * (max - min + 1)); }
  function shuffle(rng, arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function sym(op) { return op === '+' ? '+' : MINUS; }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

  // 345 -> [300, 40, 5] (zeros left out)
  function placeParts(n) {
    return [Math.floor(n / 100) * 100, Math.floor((n % 100) / 10) * 10, n % 10].filter(function (x) { return x > 0; });
  }
  function countList(from, n, step) {
    var out = [];
    for (var i = 1; i <= n; i++) out.push(from + i * step);
    return out.join(', ');
  }

  // When b is one digit or a whole number of tens/hundreds, a "jump" would just repeat the sum,
  // so explain it with make-ten, counting on/back, or "only the tens change".
  function smallExplain(a, b, op) {
    var res = op === '+' ? a + b : a - b;
    if (b >= 10) {
      var unit = b % 100 === 0 ? 'hundred' : 'ten', count = unit === 'hundred' ? b / 100 : b / 10;
      return (op === '+' ? 'Add ' : 'Take away ') + plural(count, unit) + ': ' + a + ' ' + sym(op) + ' ' + b + ' = ' + res +
        '. Only the ' + unit + 's digit changes.';
    }
    var ones = a % 10;
    if (op === '+') {
      if (ones > 0 && ones + b > 10) {
        var up = 10 - ones, ten = a + up;
        return 'Make a ten: ' + a + ' + ' + up + ' = ' + ten + ', then ' + (b - up) + ' more makes ' + res + '.';
      }
      return 'Count on ' + b + ' from ' + a + ': ' + countList(a, b, 1) + '. So ' + a + ' + ' + b + ' = ' + res + '.';
    }
    if (a > 10 && ones > 0 && b > ones) {
      var low = a - ones;
      return 'Go back to a ten: ' + a + ' ' + MINUS + ' ' + ones + ' = ' + low + ', then take ' + (b - ones) + ' more: ' +
        low + ' ' + MINUS + ' ' + (b - ones) + ' = ' + res + '.';
    }
    return 'Count back ' + b + ' from ' + a + ': ' + countList(a, b, -1) + '. So ' + a + ' ' + MINUS + ' ' + b + ' = ' + res + '.';
  }

  // "Jump" strategy: add or take away the hundreds, then tens, then ones.
  function jumpExplain(a, b, op) {
    var res = op === '+' ? a + b : a - b;
    var parts = placeParts(b);
    if (parts.length < 2) return smallExplain(a, b, op);
    var cur = a, steps = [];
    parts.forEach(function (p) {
      var nx = op === '+' ? cur + p : cur - p;
      steps.push(cur + ' ' + sym(op) + ' ' + p + ' = ' + nx);
      cur = nx;
    });
    return 'Split ' + b + ' into ' + parts.join(' + ') + '. ' + steps.join(', then ') + '.';
  }

  // The usual place-value slip: forgetting to carry or to borrow.
  function slipFor(a, b, op) {
    if (op === '+') return ((a % 10) + (b % 10) >= 10) ? a + b - 10 : a + b + 10;
    return ((a % 10) < (b % 10)) ? a - b + 10 : a - b - 10;
  }

  // Each question carries the common wrong answers (slip, alt) and why each one tempts.
  function basic(a, b, op) {
    var answer = op === '+' ? a + b : a - b;
    var slipWhy, altWhy;
    if (op === '+') {
      slipWhy = ((a % 10) + (b % 10) >= 10) ? 'That is what you get if you forget to carry the ten.' : 'That has one ten too many. Check the tens.';
      altWhy = 'That is ' + Math.max(a, b) + ' ' + MINUS + ' ' + Math.min(a, b) + '. This sum is adding, not taking away.';
    } else {
      slipWhy = ((a % 10) < (b % 10)) ? 'That is what you get if you forget to borrow a ten.' : 'That has one ten too few. Check the tens.';
      altWhy = 'That is ' + a + ' + ' + b + '. This sum is taking away, not adding.';
    }
    return {
      kind: op === '+' ? 'add' : 'sub',
      text: a + ' ' + sym(op) + ' ' + b + ' = ?',
      answer: answer,
      explain: jumpExplain(a, b, op),
      slip: slipFor(a, b, op), slipWhy: slipWhy,
      alt: op === '+' ? Math.abs(a - b) : a + b, altWhy: altWhy // used the wrong sign
    };
  }

  // a + b = c, with one number hidden
  function missing(rng, a, b) {
    var c = a + b, tooMany = 'That is one ten too many. Check the tens.', tooFew = 'That is one ten too few. Check the tens.';
    switch (ri(rng, 0, 3)) {
      case 0: return { kind: 'missing', form: 0, text: '? + ' + b + ' = ' + c, answer: a,
        explain: 'Undo the + with a ' + MINUS + ': ' + c + ' ' + MINUS + ' ' + b + ' = ' + a + '.',
        slip: c + b, slipWhy: 'That is ' + c + ' + ' + b + '. To undo a +, take away instead.', alt: a + 10, altWhy: tooMany };
      case 1: return { kind: 'missing', form: 1, text: a + ' + ? = ' + c, answer: b,
        explain: 'Undo the + with a ' + MINUS + ': ' + c + ' ' + MINUS + ' ' + a + ' = ' + b + '.',
        slip: c + a, slipWhy: 'That is ' + c + ' + ' + a + '. To undo a +, take away instead.', alt: b - 10, altWhy: tooFew };
      case 2: return { kind: 'missing', form: 2, text: '? ' + MINUS + ' ' + b + ' = ' + a, answer: c,
        explain: 'Undo the ' + MINUS + ' with a +: ' + a + ' + ' + b + ' = ' + c + '.',
        slip: Math.abs(a - b), slipWhy: 'That is ' + Math.max(a, b) + ' ' + MINUS + ' ' + Math.min(a, b) + '. To undo a ' + MINUS + ', add instead.', alt: c - 10, altWhy: tooFew };
      default: return { kind: 'missing', form: 3, text: c + ' ' + MINUS + ' ? = ' + a, answer: b,
        explain: 'What do you take from ' + c + ' to leave ' + a + '? ' + c + ' ' + MINUS + ' ' + a + ' = ' + b + '.',
        slip: c + a, slipWhy: 'That is ' + c + ' + ' + a + '. Take ' + a + ' away from ' + c + ' instead.', alt: b + 10, altWhy: tooMany };
    }
  }

  function chain(rng) {
    var a = ri(rng, 20, 90), b = ri(rng, 15, 90), c = ri(rng, 10, a + b - 5);
    var ab = a + b, ans = ab - c;
    return { kind: 'chain', text: a + ' + ' + b + ' ' + MINUS + ' ' + c + ' = ?', answer: ans,
      explain: 'Work left to right: ' + a + ' + ' + b + ' = ' + ab + ', then ' + ab + ' ' + MINUS + ' ' + c + ' = ' + ans + '.',
      slip: ab + c, slipWhy: 'That adds ' + c + ' at the end. The sum says take it away.',
      alt: ans + 10, altWhy: 'That is one ten too many. Check the tens.' };
  }

  var GENERATORS = {
    1: function (rng) {
      if (rng() < 0.5) return basic(ri(rng, 2, 20), ri(rng, 2, 20), '+');
      var a = ri(rng, 10, 30);
      return basic(a, ri(rng, 2, Math.min(a - 1, 19)), '-');
    },
    2: function (rng) {
      if (rng() < 0.5) { var a = ri(rng, 20, 60); return basic(a, ri(rng, 10, 35), '+'); }
      var x = ri(rng, 30, 95);
      return basic(x, ri(rng, 10, x - 10), '-');
    },
    3: function (rng) { // always needs a carry or a borrow
      if (rng() < 0.5) {
        var oa = ri(rng, 1, 9), ob = ri(rng, 10 - oa, 9), ta = ri(rng, 1, 7), tb = ri(rng, 1, 8 - ta);
        return basic(10 * ta + oa, 10 * tb + ob, '+');
      }
      var tA = ri(rng, 2, 9), tB = ri(rng, 1, tA - 1), oB = ri(rng, 1, 9), oA = ri(rng, 0, oB - 1);
      return basic(10 * tA + oA, 10 * tB + oB, '-');
    },
    4: function (rng) {
      var a = ri(rng, 10, 60);
      return missing(rng, a, ri(rng, 10, 99 - a));
    },
    5: function (rng) {
      if (rng() < 0.5) { var a = ri(rng, 100, 799); return basic(a, ri(rng, 100, 999 - a), '+'); }
      var x = ri(rng, 300, 999);
      return basic(x, ri(rng, 100, x - 50), '-');
    },
    6: function (rng) {
      var r = rng();
      if (r < 0.34) return chain(rng);
      if (r < 0.67) return bigMissing(rng);
      if (rng() < 0.5) { var p = ri(rng, 150, 899); return basic(p, ri(rng, 100, Math.min(999 - p, 499)), '+'); }
      var x = ri(rng, 300, 999);
      return basic(x, ri(rng, 101, x - 50), '-');
    }
  };
  function bigMissing(rng) { var a = ri(rng, 100, 499); return missing(rng, a, ri(rng, 100, 999 - a)); }

  // Four different, non-negative choices, one of them right.
  function makeChoices(rng, q) {
    var ans = q.answer;
    var picked = [];
    function tryAdd(x) {
      if (picked.length >= 3) return;
      if (typeof x !== 'number' || !isFinite(x) || x < 0 || x === ans || picked.indexOf(x) >= 0) return;
      picked.push(x);
    }
    // smart wrong answers first (common mistakes), then near misses
    var smart = shuffle(rng, [q.slip, q.alt]);
    smart.forEach(function (x) { if (rng() < 0.85) tryAdd(x); });
    var big = ans >= 100 ? 100 : 5;
    shuffle(rng, [ans + 1, ans - 1, ans + 2, ans - 2, ans + 10, ans - 10, ans + big, ans - big, ans + 11, ans - 9])
      .forEach(tryAdd);
    var guard = 0;
    while (picked.length < 3 && guard++ < 200) tryAdd(ans + ri(rng, -20, 20));
    return shuffle(rng, [ans].concat(picked));
  }

  function finish(q, levelId, rng) {
    q.level = levelId;
    q.choices = makeChoices(rng, q);
    return q;
  }
  function generateQuestion(levelId, rng) {
    rng = rng || Math.random;
    return finish(GENERATORS[levelId](rng), levelId, rng);
  }

  // Boss questions: the hardest of a few tries for a Captain; the King works in three phases.
  function bossQuestion(levelId, rng, boss) {
    rng = rng || Math.random;
    var q;
    if (boss && boss.king) {
      if (boss.hp > 4) q = chain(rng);
      else if (boss.hp > 2) q = bigMissing(rng);
      else q = GENERATORS[6](rng);
    } else {
      for (var i = 0; i < 4; i++) {
        var c = GENERATORS[levelId](rng);
        if (!q || c.answer > q.answer) q = c;
      }
    }
    q = finish(q, levelId, rng);
    q.boss = true;
    return q;
  }

  // A new question that practises the same thing (same level and same kind of sum).
  function similarQuestion(q, rng) {
    rng = rng || Math.random;
    var gen = GENERATORS[q.level] || GENERATORS[1], best = null;
    for (var i = 0; i < 60; i++) {
      var c = gen(rng);
      if (c.text === q.text) continue;
      if (c.kind === q.kind && (q.form === undefined || c.form === q.form)) { best = c; break; }
      if (c.kind === q.kind && !best) best = c;
    }
    if (!best) best = q.kind === 'chain' ? chain(rng) : gen(rng);
    best = finish(best, q.level || 1, rng);
    best.practice = true;
    return best;
  }

  // Why a wrong answer tempted the child. Returns one short sentence.
  function mistakeReason(q, given) {
    if (given === null || given === undefined) return 'Time ran out before you answered.';
    var g = Number(given), d = Math.abs(g - q.answer);
    if (g === q.slip && q.slipWhy) return q.slipWhy;
    if (g === q.alt && q.altWhy) return q.altWhy;
    if (d <= 2) return 'So close! You were only ' + d + ' away. Check the last step.';
    if (d === 10) return 'Your ones are right, but the tens are off by one.';
    if (d === 100) return 'Your tens and ones are right, but the hundreds are off by one.';
    return 'That number does not fit this sum. Follow the steps below.';
  }

  // ---------------------------------------------------------------- one stage: skeletons, then the boss
  function Game(opts) {
    opts = opts || {};
    this.rng = opts.rng || Math.random;
    this.relaxed = !!opts.relaxed;
    this.levelIndex = Math.max(0, Math.min(LEVELS.length - 1, opts.stage | 0));
    this.reset();
  }
  Game.prototype.reset = function () {
    this.score = 0;
    this.hearts = MAX_HEARTS;
    this.correctInLevel = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.totalCorrect = 0;
    this.totalAnswered = 0;
    this.mistakes = 0;
    this.bossMistakes = 0;
    this.boss = null;
    this.phase = 'levelIntro'; // levelIntro -> question -> resolving -> ready / bossIntro / over / won
    this.question = null;
    this.timeLimit = 0;
    this.timeLeft = 0;
    this.paused = false;
    this.won = false;
    this.lastResult = null;
    this.lastText = '';
    return this;
  };
  // Start (or replay) a stage with full hearts.
  Game.prototype.startStage = function (i) {
    this.levelIndex = Math.max(0, Math.min(LEVELS.length - 1, i | 0));
    return this.reset();
  };
  Object.defineProperty(Game.prototype, 'level', { get: function () { return LEVELS[this.levelIndex]; } });
  Object.defineProperty(Game.prototype, 'bossInfo', { get: function () { return BOSSES[this.levelIndex]; } });
  Object.defineProperty(Game.prototype, 'timeScale', { get: function () { return this.relaxed ? 1.75 : 1; } });
  Object.defineProperty(Game.prototype, 'isLastStage', { get: function () { return this.levelIndex === LEVELS.length - 1; } });

  Game.prototype.nextQuestion = function () {
    if (this.phase !== 'levelIntro' && this.phase !== 'ready' && this.phase !== 'bossIntro') return null;
    var q;
    for (var i = 0; i < 8; i++) {
      q = this.boss ? bossQuestion(this.level.id, this.rng, this.boss) : generateQuestion(this.level.id, this.rng);
      if (q.text !== this.lastText) break;
    }
    this.lastText = q.text;
    this.question = q;
    this.timeLimit = this.level.time * this.timeScale * (this.boss ? 1.25 : 1);
    this.timeLeft = this.timeLimit;
    this.phase = 'question';
    return q;
  };

  Game.prototype.answer = function (value) {
    if (this.phase !== 'question' || this.paused) return null;
    var v = Number(value);
    return this._resolve(v === this.question.answer, false, v);
  };

  Game.prototype.tick = function (dt) {
    if (this.phase !== 'question' || this.paused) return null;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) return this._resolve(false, true, null);
    return null;
  };

  Game.prototype._resolve = function (correct, timedOut, given) {
    this.totalAnswered++;
    var r = { correct: correct, timedOut: timedOut, given: given, answer: this.question.answer,
      question: this.question, points: 0, bonus: { base: 0, speed: 0, streak: 0 }, boss: !!this.boss };
    if (correct) {
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.totalCorrect++;
      var base = 10 * this.level.id * (this.boss ? 2 : 1);
      var speed = Math.round(10 * this.timeLeft / this.timeLimit);
      var streakBonus = Math.min(this.streak - 1, 5) * 5;
      r.points = base + speed + streakBonus;
      r.bonus = { base: base, speed: speed, streak: streakBonus };
      this.score += r.points;
      if (this.boss) { this.boss.hp--; r.bossHit = true; }
      else this.correctInLevel++;
    } else {
      this.streak = 0;
      this.mistakes++;
      if (this.boss) this.bossMistakes++;
      this.hearts = Math.max(0, this.hearts - 1);
      r.reason = mistakeReason(this.question, given);
    }
    r.streak = this.streak;
    r.hearts = this.hearts;
    r.gameOver = this.hearts <= 0;
    r.bossNext = !this.boss && correct && this.correctInLevel >= this.level.goal;
    r.bossDefeated = !!this.boss && correct && this.boss.hp <= 0;
    r.levelComplete = r.bossDefeated;
    r.gameWon = r.bossDefeated && this.isLastStage;
    this.phase = 'resolving';
    this.lastResult = r;
    return r;
  };

  // Call after the result animation. Returns what comes next: question, boss, won or over.
  Game.prototype.advance = function () {
    if (this.phase !== 'resolving') return this.phase;
    if (this.hearts <= 0) { this.phase = 'over'; this.won = false; return 'over'; }
    if (this.boss && this.boss.hp <= 0) { this.phase = 'won'; this.won = true; return 'won'; }
    if (!this.boss && this.correctInLevel >= this.level.goal) {
      var b = BOSSES[this.levelIndex];
      this.boss = { name: b.name, hp: b.hp, max: b.hp, king: !!b.king };
      this.phase = 'bossIntro';
      return 'boss';
    }
    this.phase = 'ready';
    return 'question';
  };

  Game.prototype.accuracy = function () {
    return this.totalAnswered ? this.totalCorrect / this.totalAnswered : 0;
  };
  // Stars are for getting it right, never for speed: no mistakes 3, one or two mistakes 2, more 1.
  function starsFor(mistakes) { return mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1; }
  Game.prototype.stars = function () { return this.won ? starsFor(this.mistakes) : 0; };

  // ---------------------------------------------------------------- saved progress and the Armoury
  // Every item says exactly how it is earned. Nothing is random and nothing is bought.
  var GEAR = [
    { id: 'cape_red', slot: 'cape', name: 'Royal red cape', color: 0xb3261e, how: 'Ready from the start' },
    { id: 'cape_green', slot: 'cape', name: 'Forest green cape', color: 0x2e8b3a, rule: { boss: 0 }, how: 'Beat the Forest Gate Captain' },
    { id: 'cape_blue', slot: 'cape', name: 'River blue cape', color: 0x2563c9, rule: { boss: 2 }, how: 'Beat the Old Bridge Captain' },
    { id: 'cape_gold', slot: 'cape', name: 'Golden cape', color: 0xe0a82e, rule: { boss: 5 }, how: 'Beat the Skeleton King' },
    { id: 'shield_badge', slot: 'shield', name: 'Badge shield', model: 'shield', how: 'Ready from the start' },
    { id: 'shield_round', slot: 'shield', name: 'Round shield', model: 'g_shield_round', rule: { stars: 5 }, how: 'Collect 5 stars' },
    { id: 'shield_square', slot: 'shield', name: 'Tower shield', model: 'g_shield_square', rule: { flawless: 3 }, how: 'Beat the Bone Yard Captain with no mistakes' },
    { id: 'shield_spikes', slot: 'shield', name: 'Spiked shield', model: 'g_shield_spikes', rule: { stars: 12 }, how: 'Collect 12 stars' },
    { id: 'sword_knight', slot: 'sword', name: "Knight's sword", model: 'sword', how: 'Ready from the start' },
    { id: 'axe', slot: 'sword', name: 'Battle axe', model: 'g_axe', rule: { boss: 1 }, how: 'Beat the Village Square Captain' },
    { id: 'greatsword', slot: 'sword', name: 'Great sword', model: 'g_greatsword', rule: { stars3: 4 }, how: 'Get 3 stars at Castle Ruins' }
  ];
  var SLOTS = ['cape', 'shield', 'sword'];

  // Heroes the player can choose before the adventure. All are open from the start; each fights in its own way.
  // style: 'melee' heroes step up to the foe, 'ranged' heroes attack from their guard spot.
  var HEROES = [
    { id: 'knight', name: 'Knight', model: 'knight', style: 'melee', fx: 'slash', power: 'Sword and shield',
      blurb: 'Brave and steady. The sword strikes with a golden flash. Wears all the Armoury gear.' },
    { id: 'mage', name: 'Mage', model: 'h_mage', style: 'ranged', fx: 'magic', right: 'w_wand', power: 'Magic wand',
      blurb: 'Swings the magic wand and sends a glowing bolt flying at the skeleton.' },
    { id: 'barbarian', name: 'Barbarian', model: 'h_barbarian', style: 'melee', fx: 'smash', right: 'w_axe2', power: 'Giant axe',
      blurb: 'Smashes down a giant axe. The ground shakes with a shock wave.' },
    { id: 'ranger', name: 'Ranger', model: 'h_ranger', style: 'ranged', fx: 'arrow', left: 'w_bow', power: 'Bow and arrows',
      blurb: 'Draws the bow and shoots a speeding arrow from far away.' },
    { id: 'rogue', name: 'Rogue', model: 'h_rogue', style: 'melee', fx: 'dagger', right: 'w_dagger', left: 'w_dagger', power: 'Twin daggers',
      blurb: 'Quick and sneaky. Two daggers flash in a green cross.' }
  ];
  function heroById(id) { for (var i = 0; i < HEROES.length; i++) if (HEROES[i].id === id) return HEROES[i]; return null; }

  function newProgress() {
    return { v: 1, unlocked: 1, stars: [0, 0, 0, 0, 0, 0], bosses: [false, false, false, false, false, false],
      flawless: [false, false, false, false, false, false], best: [0, 0, 0, 0, 0, 0],
      gear: { cape: 'cape_red', shield: 'shield_badge', sword: 'sword_knight' }, tutorial: false, hero: 'knight', heroChosen: false };
  }
  // Takes whatever was saved (maybe nothing, maybe broken) and returns clean progress.
  function loadProgress(saved) {
    var p = newProgress(), n = LEVELS.length;
    if (!saved || typeof saved !== 'object') return p;
    p.unlocked = Math.max(1, Math.min(n, saved.unlocked | 0));
    ['stars', 'best'].forEach(function (k) {
      if (Array.isArray(saved[k])) for (var i = 0; i < n; i++) p[k][i] = Math.max(0, Math.min(k === 'stars' ? 3 : 1e9, saved[k][i] | 0));
    });
    ['bosses', 'flawless'].forEach(function (k) {
      if (Array.isArray(saved[k])) for (var i = 0; i < n; i++) p[k][i] = !!saved[k][i];
    });
    p.tutorial = !!saved.tutorial;
    if (heroById(saved.hero)) p.hero = saved.hero;
    p.heroChosen = !!saved.heroChosen;
    if (saved.gear) SLOTS.forEach(function (s) {
      var it = gearById(saved.gear[s]);
      if (it && it.slot === s && gearEarned(p, it)) p.gear[s] = it.id;
    });
    return p;
  }
  function totalStars(p) { return p.stars.reduce(function (a, b) { return a + b; }, 0); }
  function gearById(id) { for (var i = 0; i < GEAR.length; i++) if (GEAR[i].id === id) return GEAR[i]; return null; }
  function gearEarned(p, item) {
    var r = item.rule;
    if (!r) return true;
    if (r.boss !== undefined) return !!p.bosses[r.boss];
    if (r.flawless !== undefined) return !!p.flawless[r.flawless];
    if (r.stars !== undefined) return totalStars(p) >= r.stars;
    if (r.stars3 !== undefined) return p.stars[r.stars3] >= 3;
    return false;
  }
  function stageOpen(p, i) { return i >= 0 && i < p.unlocked; }
  // Save a cleared stage. Returns what is new: unlocked stage index (or -1) and newly earned gear.
  function recordStage(p, i, res) {
    var before = GEAR.filter(function (g) { return gearEarned(p, g); }).map(function (g) { return g.id; });
    var firstClear = !p.bosses[i];
    p.stars[i] = Math.max(p.stars[i], res.stars | 0);
    p.bosses[i] = true;
    if (res.flawlessBoss) p.flawless[i] = true;
    p.best[i] = Math.max(p.best[i], res.score | 0);
    var opened = -1;
    if (i + 1 < LEVELS.length && p.unlocked < i + 2) { p.unlocked = i + 2; opened = i + 1; }
    var gear = GEAR.filter(function (g) { return gearEarned(p, g) && before.indexOf(g.id) < 0; });
    return { opened: opened, gear: gear, firstClear: firstClear };
  }
  function equip(p, id) {
    var it = gearById(id);
    if (!it || !gearEarned(p, it)) return false;
    p.gear[it.slot] = it.id;
    return true;
  }

  return {
    MAX_HEARTS: MAX_HEARTS, LEVELS: LEVELS, BOSSES: BOSSES, MINUS: MINUS, GEAR: GEAR, SLOTS: SLOTS, HEROES: HEROES, heroById: heroById,
    mulberry32: mulberry32, generateQuestion: generateQuestion, bossQuestion: bossQuestion, similarQuestion: similarQuestion,
    makeChoices: makeChoices, jumpExplain: jumpExplain, mistakeReason: mistakeReason, starsFor: starsFor, Game: Game,
    newProgress: newProgress, loadProgress: loadProgress, recordStage: recordStage, totalStars: totalStars,
    gearById: gearById, gearEarned: gearEarned, stageOpen: stageOpen, equip: equip
  };
})();
