/* Knight Math Arena - game rules.
   Pure logic with no drawing code, so it can be tested on its own (see selftest.js). */
var KMA = (function () {
  'use strict';

  var MAX_HEARTS = 5;
  var MINUS = '−';

  // goal = skeletons to defeat (right answers) to clear the level
  // time = seconds before the skeleton reaches the knight (Normal timer)
  var LEVELS = [
    { id: 1, name: 'Forest Gate', skill: 'Add and subtract numbers up to 20', goal: 5, time: 15,
      tip: 'Start from the bigger number and count on: 8 + 15 → 15, 16, 17 … 23.' },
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

  // 345 -> [300, 40, 5] (zeros left out)
  function placeParts(n) {
    return [Math.floor(n / 100) * 100, Math.floor((n % 100) / 10) * 10, n % 10].filter(function (x) { return x > 0; });
  }

  // "Jump" strategy: add or take away the hundreds, then tens, then ones.
  function jumpExplain(a, b, op) {
    var res = op === '+' ? a + b : a - b;
    var parts = placeParts(b);
    if (parts.length < 2) return a + ' ' + sym(op) + ' ' + b + ' = ' + res + '.';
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

  function basic(a, b, op) {
    var answer = op === '+' ? a + b : a - b;
    return {
      kind: op === '+' ? 'add' : 'sub',
      text: a + ' ' + sym(op) + ' ' + b + ' = ?',
      answer: answer,
      explain: jumpExplain(a, b, op),
      slip: slipFor(a, b, op),
      alt: op === '+' ? Math.abs(a - b) : a + b // used the wrong sign
    };
  }

  // a + b = c, with one number hidden
  function missing(rng, a, b) {
    var c = a + b;
    switch (ri(rng, 0, 3)) {
      case 0: return { kind: 'missing', text: '? + ' + b + ' = ' + c, answer: a,
        explain: 'Undo the + with a ' + MINUS + ': ' + c + ' ' + MINUS + ' ' + b + ' = ' + a + '.', slip: c + b, alt: a + 10 };
      case 1: return { kind: 'missing', text: a + ' + ? = ' + c, answer: b,
        explain: 'Undo the + with a ' + MINUS + ': ' + c + ' ' + MINUS + ' ' + a + ' = ' + b + '.', slip: c + a, alt: b - 10 };
      case 2: return { kind: 'missing', text: '? ' + MINUS + ' ' + b + ' = ' + a, answer: c,
        explain: 'Undo the ' + MINUS + ' with a +: ' + a + ' + ' + b + ' = ' + c + '.', slip: Math.abs(a - b), alt: c - 10 };
      default: return { kind: 'missing', text: c + ' ' + MINUS + ' ? = ' + a, answer: b,
        explain: 'What do you take from ' + c + ' to leave ' + a + '? ' + c + ' ' + MINUS + ' ' + a + ' = ' + b + '.', slip: c + a, alt: b + 10 };
    }
  }

  function chain(rng) {
    var a = ri(rng, 20, 90), b = ri(rng, 15, 90), c = ri(rng, 10, a + b - 5);
    var ab = a + b, ans = ab - c;
    return { kind: 'chain', text: a + ' + ' + b + ' ' + MINUS + ' ' + c + ' = ?', answer: ans,
      explain: 'Work left to right: ' + a + ' + ' + b + ' = ' + ab + ', then ' + ab + ' ' + MINUS + ' ' + c + ' = ' + ans + '.',
      slip: ab + c, alt: ans + 10 };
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
      if (r < 0.67) { var a = ri(rng, 100, 499); return missing(rng, a, ri(rng, 100, 999 - a)); }
      if (rng() < 0.5) { var p = ri(rng, 150, 899); return basic(p, ri(rng, 100, Math.min(999 - p, 499)), '+'); }
      var x = ri(rng, 300, 999);
      return basic(x, ri(rng, 101, x - 50), '-');
    }
  };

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

  function generateQuestion(levelId, rng) {
    rng = rng || Math.random;
    var q = GENERATORS[levelId](rng);
    q.level = levelId;
    q.choices = makeChoices(rng, q);
    return q;
  }

  function Game(opts) {
    opts = opts || {};
    this.rng = opts.rng || Math.random;
    this.relaxed = !!opts.relaxed;
    this.reset();
  }
  Game.prototype.reset = function () {
    this.score = 0;
    this.hearts = MAX_HEARTS;
    this.levelIndex = 0;
    this.correctInLevel = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.totalCorrect = 0;
    this.totalAnswered = 0;
    this.phase = 'levelIntro'; // levelIntro -> question -> resolving -> ready/levelIntro/over/won
    this.question = null;
    this.timeLimit = 0;
    this.timeLeft = 0;
    this.paused = false;
    this.won = false;
    this.lastResult = null;
    this.heartRefilled = false;
    this.lastText = '';
    return this;
  };
  Object.defineProperty(Game.prototype, 'level', { get: function () { return LEVELS[this.levelIndex]; } });
  Object.defineProperty(Game.prototype, 'timeScale', { get: function () { return this.relaxed ? 1.75 : 1; } });

  Game.prototype.nextQuestion = function () {
    if (this.phase !== 'levelIntro' && this.phase !== 'ready') return null;
    var q;
    for (var i = 0; i < 8; i++) {
      q = generateQuestion(this.level.id, this.rng);
      if (q.text !== this.lastText) break;
    }
    this.lastText = q.text;
    this.question = q;
    this.timeLimit = this.level.time * this.timeScale;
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
      question: this.question, points: 0, bonus: { base: 0, speed: 0, streak: 0 } };
    if (correct) {
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.totalCorrect++;
      this.correctInLevel++;
      var base = 10 * this.level.id;
      var speed = Math.round(10 * this.timeLeft / this.timeLimit);
      var streakBonus = Math.min(this.streak - 1, 5) * 5;
      r.points = base + speed + streakBonus;
      r.bonus = { base: base, speed: speed, streak: streakBonus };
      this.score += r.points;
    } else {
      this.streak = 0;
      this.hearts = Math.max(0, this.hearts - 1);
    }
    r.streak = this.streak;
    r.hearts = this.hearts;
    r.gameOver = this.hearts <= 0;
    r.levelComplete = correct && this.correctInLevel >= this.level.goal;
    r.gameWon = r.levelComplete && this.levelIndex === LEVELS.length - 1;
    this.phase = 'resolving';
    this.lastResult = r;
    return r;
  };

  // Call after the result animation. Returns what comes next.
  Game.prototype.advance = function () {
    if (this.phase !== 'resolving') return this.phase;
    this.heartRefilled = false;
    if (this.hearts <= 0) { this.phase = 'over'; this.won = false; return 'over'; }
    if (this.correctInLevel >= this.level.goal) {
      if (this.levelIndex >= LEVELS.length - 1) { this.phase = 'won'; this.won = true; return 'won'; }
      this.levelIndex++;
      this.correctInLevel = 0;
      if (this.hearts < MAX_HEARTS) { this.hearts++; this.heartRefilled = true; }
      this.phase = 'levelIntro';
      return 'levelIntro';
    }
    this.phase = 'ready';
    return 'question';
  };

  Game.prototype.accuracy = function () {
    return this.totalAnswered ? this.totalCorrect / this.totalAnswered : 0;
  };
  Game.prototype.stars = function () {
    if (!this.won) return 0;
    var acc = this.accuracy();
    return acc >= 0.9 ? 3 : acc >= 0.75 ? 2 : 1;
  };

  return {
    MAX_HEARTS: MAX_HEARTS, LEVELS: LEVELS, MINUS: MINUS,
    mulberry32: mulberry32, generateQuestion: generateQuestion, makeChoices: makeChoices,
    jumpExplain: jumpExplain, Game: Game
  };
})();
