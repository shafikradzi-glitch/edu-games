/* Knight Math Arena - screens, input, 3D scene and sound. Rules live in logic.js. */
(function () {
  'use strict';

  var TEST = /selftest/.test(location.hash);
  var $ = function (id) { return document.getElementById(id); };

  // ---------------------------------------------------------------- storage
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('kma_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('kma_' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };
  var settings = { relaxed: !!store.get('relaxed', false), muted: !!store.get('muted', false) };

  // ---------------------------------------------------------------- sound (made in code, no files)
  var Sound = {
    ctx: null,
    init: function () {
      try {
        if (!this.ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) this.ctx = new AC(); }
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      } catch (e) { this.ctx = null; }
    },
    tone: function (freq, dur, type, vol, delay) {
      if (settings.muted || !this.ctx || TEST) return;
      var t = this.ctx.currentTime + (delay || 0);
      var o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(vol || 0.12, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(t); o.stop(t + dur + 0.03);
    },
    click: function () { this.tone(660, 0.06, 'square', 0.04); },
    correct: function () { var s = this; [523, 659, 784, 1047].forEach(function (f, i) { s.tone(f, 0.2, 'triangle', 0.13, i * 0.06); }); },
    wrong: function () { this.tone(220, 0.25, 'sawtooth', 0.06); this.tone(165, 0.35, 'sawtooth', 0.06, 0.13); },
    hit: function () { this.tone(110, 0.18, 'square', 0.1); this.tone(70, 0.25, 'sine', 0.2, 0.02); },
    level: function () { var s = this; [392, 523, 659, 784, 1047].forEach(function (f, i) { s.tone(f, 0.25, 'triangle', 0.12, i * 0.09); }); },
    lose: function () { var s = this; [392, 330, 262, 196].forEach(function (f, i) { s.tone(f, 0.35, 'triangle', 0.1, i * 0.18); }); }
  };

  // ---------------------------------------------------------------- game-time scheduler
  // Everything animated waits on game time, so pausing freezes it all.
  var runId = 0, tasks = [], tweens = [];
  function wait(sec) { return new Promise(function (res) { tasks.push({ t: sec, res: res }); }); }
  function tween(dur, fn) {
    return new Promise(function (res) { fn(0); tweens.push({ t: 0, dur: Math.max(dur, 0.0001), fn: fn, res: res }); });
  }
  function clearSchedule() { tasks = []; tweens = []; }
  function updateSchedule(dt) {
    var i, done = [];
    for (i = tasks.length - 1; i >= 0; i--) { tasks[i].t -= dt; if (tasks[i].t <= 0) { done.push(tasks[i].res); tasks.splice(i, 1); } }
    for (i = tweens.length - 1; i >= 0; i--) {
      var tw = tweens[i]; tw.t += dt;
      var k = Math.min(1, tw.t / tw.dur);
      tw.fn(k);
      if (k >= 1) { done.push(tw.res); tweens.splice(i, 1); }
    }
    done.forEach(function (r) { r(); });
  }
  var ease = function (k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; };
  var lerp = function (a, b, k) { return a + (b - a) * k; };

  // ---------------------------------------------------------------- 3D world
  var KNIGHT_Z = 2.2, SPAWN_Z = -8.5, MEET = 1.25;
  var World = {
    ok: false,
    spawn: function () { return 0.6; },
    walk: function () {}, setApproach: function () {},
    knightStrike: function () { return wait(1.2); },
    skeletonStrike: function () { return wait(1.0); },
    skeletonLeave: function () { return wait(0.4); },
    reset: function () {}, victory: function () {}, defeat: function () {},
    update: function () {}, render: function () {}, resize: function () {}
  };

  function b64ToBuffer(b64) {
    var bin = atob(b64), len = bin.length, u = new Uint8Array(len);
    for (var i = 0; i < len; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }
  function loadAsset(key) {
    var a = window.KMA_ASSETS[key];
    return new Promise(function (resolve, reject) {
      var loader = new THREE.GLTFLoader();
      var data = a.type === 'glb' ? b64ToBuffer(a.data) : a.data;
      loader.parse(data, '', resolve, reject);
    });
  }
  function nextFrame() { return new Promise(function (r) { setTimeout(r, 0); }); }

  World.init = async function (onProgress) {
    if (!window.THREE || !THREE.GLTFLoader || !window.KMA_ASSETS) throw new Error('3D library missing');
    var canvas = $('scene');
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
    var mobile = Math.min(screen.width, screen.height) < 600;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    var scene = new THREE.Scene();
    var sky = new THREE.Color(0xa7cbe4);
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, 24, 55);
    var camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);

    scene.add(new THREE.HemisphereLight(0xe8f3ff, 0x56703e, 0.85));
    var sun = new THREE.DirectionalLight(0xfff1dc, 1.25);
    sun.position.set(-6.4, 15.3, 11.1); // same angle as the Godot arena's sun
    sun.castShadow = true;
    sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    var sc = sun.shadow.camera; sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 50;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    // Arena: 40 x 40 grass floor with low walls, like the Godot scene
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshLambertMaterial({ color: 0x6aa84f }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    var path = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 14), new THREE.MeshLambertMaterial({ color: 0xbfa46a }));
    path.rotation.x = -Math.PI / 2; path.position.set(0, 0.01, -3.5); path.receiveShadow = true; scene.add(path);
    var ring = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), new THREE.MeshLambertMaterial({ color: 0xc9b07a }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.012, KNIGHT_Z - 0.4); ring.receiveShadow = true; scene.add(ring);
    var wallMat = new THREE.MeshLambertMaterial({ color: 0x8c7861 });
    [[0, -20.5, 40, 1], [0, 20.5, 40, 1], [-20.5, 0, 1, 40], [20.5, 0, 1, 40]].forEach(function (w) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w[2], 3, w[3]), wallMat);
      m.position.set(w[0], 1.5, w[1]); m.receiveShadow = true; scene.add(m);
    });

    var keys = Object.keys(window.KMA_ASSETS), got = {};
    for (var i = 0; i < keys.length; i++) {
      got[keys[i]] = await loadAsset(keys[i]);
      onProgress((i + 1) / keys.length);
      await nextFrame();
    }

    function shadows(o) { o.traverse(function (c) { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; c.frustumCulled = false; } }); return o; }
    function place(key, x, z, s, ry) {
      var o = shadows(got[key].scene.clone());
      o.position.set(x, 0, z); o.scale.setScalar(s || 1); o.rotation.y = ry || 0; scene.add(o); return o;
    }
    // Props in the same spots as the Godot arena, plus a few extra trees behind the skeleton path
    place('tree', -15, -15); place('tree', 15, -14); place('tree', -14, 15); place('tree', 16, 14);
    place('tree', -8, -16, 1.15, 1); place('tree', 8.5, -17, 1.25, 2); place('tree', -2.5, -18.5, 1.1, 3);
    place('tree', 4, -14.5, 0.9, 4); place('tree', -11, -9, 0.95, 5); place('tree', 11.5, -7, 1.05, 6);
    place('tree', -13, 6, 1.1, 1.5); place('tree', 13, 7, 1, 2.5);
    place('rock', -17, 0); place('rock', 17, -3); place('rock', -7, -13, 0.6, 1);
    place('bush', -12.5, -15.5); place('bush', 13, -12.5); place('bush', -12, 14); place('bush', 14, 16);
    place('bush', -4.5, -6, 0.8, 1); place('bush', 4.8, -4, 0.9, 2); place('bush', -5.5, 1.5, 0.8, 3); place('bush', 5, 3.5, 0.9);
    place('target', -4, -11, 5, 0.3); place('barrel', 6, -10, 5); place('crate', 7.3, -8.8, 5, 0.4); place('rack', -6, -10, 5, 0.2);

    // Animation clips shared by both characters (same KayKit Rig_Medium skeleton)
    var CLIPS = {};
    ['animGeneral', 'animCombat', 'animMove'].forEach(function (k) {
      got[k].animations.forEach(function (c) { CLIPS[c.name] = c; });
    });
    function findNode(root, name) {
      return root.getObjectByName(name) || root.getObjectByName(name.replace(/\./g, '')) || root.getObjectByName(name.replace(/\./g, '_'));
    }
    function Actor(root) {
      this.root = root; this.mixer = new THREE.AnimationMixer(root); this.actions = {}; this.current = null;
    }
    Actor.prototype.play = function (name, opts) {
      opts = opts || {};
      var clip = CLIPS[name]; if (!clip) return 0;
      var a = this.actions[name] || (this.actions[name] = this.mixer.clipAction(clip));
      var loop = opts.loop !== false;
      var prev = this.current;
      a.reset();
      a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      a.clampWhenFinished = !loop;
      a.timeScale = opts.speed || 1;
      a.setEffectiveWeight(1);
      a.play();
      if (prev && prev !== a) a.crossFadeFrom(prev, opts.fade === undefined ? 0.18 : opts.fade, false);
      this.current = a;
      return clip.duration / a.timeScale;
    };

    var knightRoot = shadows(got.knight.scene);
    scene.add(knightRoot);
    var rh = findNode(knightRoot, 'handslot.r'); if (rh) rh.add(shadows(got.sword.scene));
    var lh = findNode(knightRoot, 'handslot.l'); if (lh) lh.add(shadows(got.shield.scene));
    var knight = new Actor(knightRoot);

    var skelRoot = shadows(got.skeleton.scene);
    scene.add(skelRoot);
    var srh = findNode(skelRoot, 'handslot.r'); if (srh) srh.add(shadows(got.blade.scene));
    var skel = new Actor(skelRoot);

    // little golden sparks when a skeleton is hit
    var sparks = [], sparkGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
    var sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd34d });
    for (var s = 0; s < 18; s++) { var m = new THREE.Mesh(sparkGeo, sparkMat); m.visible = false; scene.add(m); sparks.push({ m: m, v: new THREE.Vector3(), life: 0 }); }
    function burst(x, y, z, color) {
      sparkMat.color.set(color || 0xffd34d);
      sparks.forEach(function (p) {
        p.m.visible = true; p.m.position.set(x, y, z); p.life = 0.6 + Math.random() * 0.3;
        p.v.set((Math.random() - 0.5) * 5, 1.5 + Math.random() * 3.5, (Math.random() - 0.5) * 5);
      });
    }

    var shake = 0, approach = 0, idleSpin = 0;
    var camTarget = new THREE.Vector3(0, 0.9, -2.6);
    var camDir = new THREE.Vector3(0.32, 0.55, 1).normalize();
    var camBase = new THREE.Vector3();

    World.resize = function () {
      var w = window.innerWidth, h = window.innerHeight;
      renderer.setSize(w, h, false);
      // Centre the action in the part of the screen the question panel does not cover
      var vw = w, vh = h, panel = $('panel');
      if (!panel.classList.contains('hidden')) {
        var r = panel.getBoundingClientRect();
        if (r.left > 40 && r.height > h * 0.6) vw = Math.max(200, r.left);
        else vh = Math.max(160, r.top + 10);
      }
      camera.aspect = vw / vh;
      camera.setViewOffset(vw, vh, 0, 0, w, h);
      camera.updateProjectionMatrix();
      var tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      // keep about 9 m of width and 12 m of depth in view
      var dist = Math.max(10.5 / (2 * tanV * camera.aspect) + 4, 12.5 / (2 * tanV) * 0.9);
      dist = Math.min(dist, 26);
      camBase.copy(camTarget).addScaledVector(camDir, dist);
    };

    World.reset = function () {
      knightRoot.position.set(0, 0, KNIGHT_Z); knightRoot.rotation.set(0, Math.PI, 0);
      knight.play('Idle_A', { fade: 0 });
      skelRoot.visible = false; skelRoot.position.set(0, 0, SPAWN_Z); skelRoot.rotation.set(0, 0, 0); skelRoot.scale.setScalar(1);
      skel.play('Idle_A', { fade: 0 });
      approach = 0;
    };
    World.spawn = function () {
      skelRoot.visible = true; skelRoot.position.set((Math.random() - 0.5) * 0.6, 0, SPAWN_Z); skelRoot.rotation.set(0, 0, 0);
      approach = 0;
      knight.play('Melee_Blocking');
      return skel.play('Spawn_Ground', { loop: false, fade: 0 });
    };
    World.walk = function (timeLimit) {
      var speed = Math.abs(SPAWN_Z - (KNIGHT_Z - MEET)) / timeLimit; // metres per second
      skel.play('Walking_A', { speed: Math.max(0.35, Math.min(1, speed / 1.1)) });
    };
    World.setApproach = function (k) { approach = Math.max(0, Math.min(1, k)); };
    function skelZ() { return lerp(SPAWN_Z, KNIGHT_Z - MEET, approach); }

    World.knightStrike = async function (streak) {
      var id = runId;
      var from = knightRoot.position.z, to = skelRoot.position.z + MEET;
      skel.play('Idle_A');
      knight.play('Running_A', { speed: 1.3 });
      await tween(Math.min(0.55, Math.abs(from - to) * 0.06 + 0.15), function (k) { knightRoot.position.z = lerp(from, to, ease(k)); knightRoot.position.x = lerp(0, skelRoot.position.x, ease(k)); });
      if (id !== runId) return;
      var moves = ['Melee_1H_Attack_Chop', 'Melee_1H_Attack_Slice_Diagonal', 'Melee_1H_Attack_Slice_Horizontal', 'Melee_1H_Attack_Stab'];
      var move = streak >= 3 ? 'Melee_1H_Attack_Jump_Chop' : moves[Math.floor(Math.random() * moves.length)];
      var dur = knight.play(move, { loop: false, speed: 1.25 });
      await wait(Math.min(0.42, dur * 0.45));
      if (id !== runId) return;
      Sound.hit();
      burst(skelRoot.position.x, 1.2, skelRoot.position.z, 0xffd34d);
      skel.play('Death_A', { loop: false, fade: 0.08 });
      await wait(Math.max(0.35, dur - 0.42));
      if (id !== runId) return;
      // walk back to the guard spot while the skeleton sinks into the ground
      knight.play('Running_A', { speed: 1.2 });
      var bz = knightRoot.position.z, bx = knightRoot.position.x;
      await Promise.all([
        tween(0.18, function (k) { knightRoot.rotation.y = lerp(Math.PI, 0, k); }).then(function () {
          return tween(0.38, function (k) { knightRoot.position.z = lerp(bz, KNIGHT_Z, ease(k)); knightRoot.position.x = lerp(bx, 0, ease(k)); });
        }).then(function () {
          return tween(0.18, function (k) { knightRoot.rotation.y = lerp(0, Math.PI, k); });
        }),
        tween(0.75, function (k) { skelRoot.position.y = -1.9 * k * k; })
      ]);
      if (id !== runId) return;
      skelRoot.visible = false; skelRoot.position.y = 0;
      knight.play('Idle_A');
    };

    World.skeletonStrike = async function (fatal) {
      var id = runId;
      var from = skelRoot.position.z, to = KNIGHT_Z - MEET;
      if (to - from > 0.3) {
        skel.play('Running_A', { speed: 1.3 });
        await tween(Math.min(0.5, (to - from) * 0.06 + 0.12), function (k) { skelRoot.position.z = lerp(from, to, ease(k)); });
        if (id !== runId) return;
      }
      approach = 1;
      var dur = skel.play('Melee_1H_Attack_Chop', { loop: false, speed: 1.2 });
      await wait(Math.min(0.45, dur * 0.45));
      if (id !== runId) return;
      Sound.hit();
      shake = 0.35;
      burst(knightRoot.position.x, 1.3, knightRoot.position.z, 0xff5a4d);
      knight.play(fatal ? 'Death_A' : 'Hit_A', { loop: false, fade: 0.06 });
      await wait(0.6);
      if (id !== runId) return;
      skel.play('Idle_A');
      if (!fatal) knight.play('Melee_Blocking');
    };

    World.skeletonLeave = async function () {
      var id = runId;
      skel.play('Running_A');
      var z0 = skelRoot.position.z;
      await tween(0.2, function (k) { skelRoot.rotation.y = lerp(0, Math.PI, k); });
      if (id !== runId) return;
      await tween(0.6, function (k) { skelRoot.position.z = lerp(z0, z0 - 4, k); skelRoot.position.y = -1.9 * k * k; });
      if (id !== runId) return;
      skelRoot.visible = false; skelRoot.position.y = 0; skelRoot.rotation.y = 0;
      knight.play('Idle_A');
    };

    World.victory = function () {
      skelRoot.visible = false;
      knightRoot.rotation.y = 0.35;
      knight.play('Melee_1H_Attack_Jump_Chop', { speed: 0.8 });
      burst(0, 2, KNIGHT_Z, 0xffd34d);
    };
    World.defeat = function () { /* knight already lying down from the last hit */ };

    World.update = function (dt) {
      if (game.phase === 'question') skelRoot.position.z = skelZ();
      knight.mixer.update(dt); skel.mixer.update(dt);
      sparks.forEach(function (p) {
        if (p.life <= 0) return;
        p.life -= dt; p.v.y -= 9 * dt;
        p.m.position.addScaledVector(p.v, dt);
        p.m.rotation.x += dt * 8;
        if (p.life <= 0) p.m.visible = false;
      });
      var onMenu = !$('intro').classList.contains('hidden') || !$('help').classList.contains('hidden');
      idleSpin = onMenu ? idleSpin + dt * 0.12 : 0;
      camera.position.copy(camBase);
      if (idleSpin) {
        var off = camBase.clone().sub(camTarget).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(idleSpin) * 0.5);
        camera.position.copy(camTarget).add(off);
      }
      if (shake > 0) {
        shake -= dt;
        camera.position.x += (Math.random() - 0.5) * 0.25 * shake * 3;
        camera.position.y += (Math.random() - 0.5) * 0.25 * shake * 3;
      }
      camera.lookAt(camTarget);
    };
    World.render = function () { renderer.render(scene, camera); };

    World.ok = true;
    World.resize();
    World.reset();
  };

  // ---------------------------------------------------------------- game + UI
  var game = new KMA.Game({ relaxed: settings.relaxed });
  var answerBtns = Array.prototype.slice.call(document.querySelectorAll('.answer'));
  var continueResolver = null, chosenIndex = -1;

  var HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ff4d5e" stroke="#7a1020" stroke-width="1.5" d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.6 4.5c2.1 0 3.8 1.2 5.4 3.1 1.6-1.9 3.3-3.1 5.4-3.1 3.6 0 5.7 3.8 4.2 7.2C19.5 16.4 12 21 12 21z"/></svg>';

  function show(id) { $(id).classList.remove('hidden'); }
  function hide(id) { $(id).classList.add('hidden'); }
  function visible(id) { return !$(id).classList.contains('hidden'); }
  function hideScreens() { ['intro', 'help', 'levelScreen', 'pauseScreen', 'endScreen', 'loading'].forEach(hide); }

  function updateHUD() {
    var h = '';
    for (var i = 0; i < KMA.MAX_HEARTS; i++) h += HEART_SVG.replace('<svg', '<svg class="' + (i < game.hearts ? '' : 'lost') + '"');
    $('hearts').innerHTML = h;
    $('hearts').setAttribute('aria-label', game.hearts + ' hearts left');
    $('score').textContent = game.score;
    var lv = game.level;
    $('levelLabel').textContent = 'Level ' + lv.id + ' · ' + lv.name;
    $('progressFill').style.width = Math.min(100, 100 * game.correctInLevel / lv.goal) + '%';
    $('progressText').textContent = game.correctInLevel + ' / ' + lv.goal + ' skeletons' + (game.streak >= 2 ? '  🔥 ' + game.streak + ' in a row' : '');
  }
  function updateTimerUI() {
    var k = game.timeLimit ? game.timeLeft / game.timeLimit : 1;
    var f = $('timerFill');
    f.style.width = (100 * k) + '%';
    f.className = k < 0.25 ? 'danger' : k < 0.5 ? 'warn' : '';
  }
  function fitQuestion() {
    var el = $('questionText');
    el.style.fontSize = '';
    var size = parseFloat(getComputedStyle(el).fontSize), guard = 0;
    while (el.scrollWidth > el.clientWidth + 1 && size > 16 && guard++ < 40) { size -= 2; el.style.fontSize = size + 'px'; }
  }
  function setAnswersEnabled(on) { answerBtns.forEach(function (b) { b.disabled = !on; }); }
  function clearAnswers() {
    answerBtns.forEach(function (b) { b.classList.remove('right', 'wrong', 'dim'); b.querySelector('.val').textContent = ''; });
    setAnswersEnabled(false);
  }
  function renderQuestion(q) {
    $('questionText').innerHTML = q.text.replace('?', '<span class="blank">?</span>');
    $('questionText').setAttribute('aria-label', q.text.replace('?', 'what number').replace(KMA.MINUS, 'minus'));
    q.choices.forEach(function (c, i) { answerBtns[i].querySelector('.val').textContent = c; answerBtns[i].setAttribute('aria-label', 'Answer ' + (i + 1) + ': ' + c); });
    fitQuestion();
    updateTimerUI();
  }
  function markAnswers(r) {
    answerBtns.forEach(function (b, i) {
      var v = r.question.choices[i];
      if (v === r.answer) b.classList.add('right');
      else if (i === chosenIndex && !r.correct) b.classList.add('wrong');
      else b.classList.add('dim');
    });
  }
  function popup(text, cls) {
    var d = document.createElement('div');
    d.className = 'popup' + (cls ? ' ' + cls : '');
    d.textContent = text;
    $('popups').appendChild(d);
    setTimeout(function () { d.remove(); }, 1400);
  }
  function flashHurt() {
    var f = $('flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
    var h = $('hearts'); h.classList.remove('shake'); void h.offsetWidth; h.classList.add('shake');
  }
  function showPanel() { show('panel'); World.resize(); }
  function hidePanel() { hide('panel'); World.resize(); }

  function showFeedback(r) {
    $('fbTitle').textContent = r.timedOut ? 'Too slow!' : 'Not quite!';
    $('fbAnswer').innerHTML = r.question.text.replace('?', '<b>' + r.answer + '</b>');
    $('fbExplain').textContent = r.question.explain;
    hide('answers'); show('feedback');
    World.resize();
    $('btn-continue').textContent = r.gameOver ? 'See my score ➜' : 'Got it! Next ➜';
    if (!TEST) $('btn-continue').focus({ preventScroll: true });
  }
  function hideFeedback() { hide('feedback'); show('answers'); World.resize(); }
  function waitContinue() { return new Promise(function (res) { continueResolver = res; }); }

  async function spawnNext() {
    var id = runId;
    clearAnswers();
    hideFeedback();
    $('questionText').textContent = 'A skeleton appears…';
    $('timerFill').style.width = '100%'; $('timerFill').className = '';
    showPanel();
    var d = World.spawn();
    await wait(Math.max(0.5, Math.min(d || 0.6, 1.1)));
    if (id !== runId) return;
    var q = game.nextQuestion();
    if (!q) return;
    chosenIndex = -1;
    renderQuestion(q);
    World.walk(game.timeLimit);
    setAnswersEnabled(true);
  }

  function onAnswer(i) {
    Sound.init();
    if (game.phase !== 'question' || game.paused || answerBtns[i].disabled) return;
    chosenIndex = i;
    var r = game.answer(game.question.choices[i]);
    if (r) handleResult(r);
  }

  async function handleResult(r) {
    var id = runId;
    setAnswersEnabled(false);
    markAnswers(r);
    updateHUD();
    if (r.correct) {
      Sound.correct();
      popup('+' + r.points);
      if (r.streak >= 3) popup('🔥 ' + r.streak + ' in a row!', 'sub');
      else if (r.bonus.speed >= 8) popup('Lightning fast!', 'sub');
      else popup(['Great!', 'Nice one!', 'Correct!', 'Brilliant!'][Math.floor(Math.random() * 4)], 'sub');
      await World.knightStrike(r.streak);
    } else {
      Sound.wrong();
      flashHurt();
      await World.skeletonStrike(r.gameOver);
      if (id !== runId) return;
      showFeedback(r);
      await waitContinue();
      if (id !== runId) return;
      hideFeedback();
      if (!r.gameOver) await World.skeletonLeave();
    }
    if (id !== runId) return;
    var next = game.advance();
    updateHUD();
    if (next === 'question') spawnNext();
    else if (next === 'levelIntro') { Sound.level(); showLevelIntro(); }
    else showEnd();
  }

  function showLevelIntro() {
    var lv = game.level;
    hidePanel();
    $('lvKicker').textContent = 'Level ' + lv.id + ' of ' + KMA.LEVELS.length;
    $('lvName').textContent = lv.name;
    $('lvSkill').textContent = lv.skill;
    $('lvTip').textContent = lv.tip;
    $('lvGoal').innerHTML = 'Defeat <b>' + lv.goal + ' skeletons</b> to clear this level. You have <b>' + Math.round(lv.time * game.timeScale) + ' seconds</b> for each one.';
    $('lvHeart').classList.toggle('hidden', !game.heartRefilled);
    show('levelScreen');
    if (!TEST) $('btn-fight').focus({ preventScroll: true });
  }
  function beginLevel() {
    Sound.init(); Sound.click();
    hide('levelScreen');
    spawnNext();
  }

  function startGame() {
    Sound.init();
    runId++; clearSchedule(); continueResolver = null;
    game.relaxed = settings.relaxed;
    game.reset();
    World.reset();
    hideScreens(); hideFeedback(); clearAnswers();
    show('hud');
    updateHUD();
    showLevelIntro();
  }
  function goToMenu() {
    runId++; clearSchedule(); continueResolver = null;
    game.reset(); game.phase = 'menu';
    World.reset();
    hideScreens(); hide('hud'); hidePanel();
    $('bestLine').textContent = 'Best score: ' + store.get('best', 0);
    show('intro');
  }
  function inPlay() { return visible('hud') && !visible('endScreen') && !visible('pauseScreen'); }
  function pause() {
    if (!inPlay()) return;
    game.paused = true;
    show('pauseScreen');
    if (!TEST) $('btn-resume').focus({ preventScroll: true });
  }
  function resume() { game.paused = false; hide('pauseScreen'); }

  function showEnd() {
    var won = game.phase === 'won';
    var best = store.get('best', 0), isBest = game.score > best;
    if (isBest) store.set('best', game.score);
    hidePanel();
    if (won) { Sound.level(); World.victory(); } else { Sound.lose(); World.defeat(); }
    $('endKicker').textContent = won ? 'Victory!' : 'Game over';
    $('endTitle').textContent = won ? 'You defeated the Skeleton Army!' : 'The skeletons won this time';
    var st = game.stars(), s = '';
    for (var i = 0; i < 3; i++) s += '<span class="' + (i < st ? '' : 'off') + '">⭐</span>';
    $('endStars').innerHTML = s;
    $('endStars').classList.toggle('hidden', !won);
    $('endMsg').textContent = won
      ? (st === 3 ? 'A perfect maths knight!' : 'Play again and aim for 3 stars: get 9 out of 10 right.')
      : 'You reached Level ' + game.level.id + ' (' + game.level.name + '). Each try makes your maths stronger!';
    $('stScore').textContent = game.score;
    $('stBest').textContent = Math.max(best, game.score);
    $('stAcc').textContent = Math.round(game.accuracy() * 100) + '%';
    $('stStreak').textContent = game.bestStreak;
    $('endNewBest').classList.toggle('hidden', !isBest || game.score === 0);
    show('endScreen');
    if (!TEST) $('btn-again').focus({ preventScroll: true });
  }

  function setRelaxed(on) {
    settings.relaxed = on; store.set('relaxed', on);
    $('t-normal').classList.toggle('on', !on); $('t-relaxed').classList.toggle('on', on);
  }
  function setMuted(on) {
    settings.muted = on; store.set('muted', on);
    $('btn-mute').innerHTML = on ? '&#128263;' : '&#128266;';
  }

  // ---------------------------------------------------------------- input
  answerBtns.forEach(function (b, i) { b.addEventListener('click', function () { onAnswer(i); }); });
  $('btn-continue').addEventListener('click', function () { Sound.click(); if (continueResolver) { var r = continueResolver; continueResolver = null; r(); } });
  $('btn-play').addEventListener('click', startGame);
  $('btn-help').addEventListener('click', function () { Sound.init(); Sound.click(); hide('intro'); show('help'); });
  $('btn-help-back').addEventListener('click', function () { Sound.click(); hide('help'); show('intro'); });
  $('btn-help-play').addEventListener('click', startGame);
  $('btn-fight').addEventListener('click', beginLevel);
  $('btn-pause').addEventListener('click', function () { Sound.click(); pause(); });
  $('btn-resume').addEventListener('click', function () { Sound.click(); resume(); });
  $('btn-restart').addEventListener('click', startGame);
  $('btn-menu').addEventListener('click', goToMenu);
  $('btn-again').addEventListener('click', startGame);
  $('btn-end-menu').addEventListener('click', goToMenu);
  $('btn-mute').addEventListener('click', function () { Sound.init(); setMuted(!settings.muted); Sound.click(); });
  $('t-normal').addEventListener('click', function () { setRelaxed(false); });
  $('t-relaxed').addEventListener('click', function () { setRelaxed(true); });

  document.addEventListener('keydown', function (e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key;
    if (visible('pauseScreen')) { if (k === 'Escape' || k === 'p' || k === 'P') { e.preventDefault(); resume(); } return; }
    if (k === 'Escape' || k === 'p' || k === 'P') { if (inPlay()) { e.preventDefault(); pause(); } return; }
    if (k === 'm' || k === 'M') { setMuted(!settings.muted); return; }
    var n = ['1', '2', '3', '4'].indexOf(k);
    if (n >= 0 && game.phase === 'question') { e.preventDefault(); onAnswer(n); return; }
    if (k === 'Enter' || k === ' ') {
      var target = visible('feedback') && visible('panel') ? 'btn-continue'
        : visible('levelScreen') ? 'btn-fight'
        : visible('endScreen') ? 'btn-again'
        : visible('intro') ? 'btn-play' : null;
      if (target && document.activeElement && document.activeElement.tagName === 'BUTTON' && document.activeElement.id !== target) return; // let the focused button work
      if (target) { e.preventDefault(); $(target).click(); }
    }
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden && game.phase === 'question') pause(); });
  window.addEventListener('resize', function () { World.resize(); if (visible('panel')) fitQuestion(); });
  window.addEventListener('orientationchange', function () { setTimeout(function () { World.resize(); fitQuestion(); }, 200); });

  // ---------------------------------------------------------------- main loop
  function step(dt) {
    if (!game.paused) {
      updateSchedule(dt);
      if (game.phase === 'question') {
        var r = game.tick(dt);
        updateTimerUI();
        World.setApproach(1 - game.timeLeft / game.timeLimit);
        if (r) { chosenIndex = -1; handleResult(r); }
      }
      if (World.ok) World.update(dt);
    }
    if (World.ok) World.render();
  }
  var last = 0;
  function loop(now) {
    var dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    last = now;
    step(dt);
    requestAnimationFrame(loop);
  }

  setRelaxed(settings.relaxed);
  setMuted(settings.muted);
  updateHUD();

  window.KMA_APP = {
    game: game, step: step, startGame: startGame, goToMenu: goToMenu, pause: pause, resume: resume,
    world: World, visible: visible, get runId() { return runId; }
  };

  async function boot() {
    if (!TEST) {
      try {
        await World.init(function (p) { $('loadFill').style.width = Math.round(p * 100) + '%'; });
      } catch (err) {
        console.warn('3D arena could not load, using simple mode:', err);
        hide('scene'); show('no3d');
      }
    } else { hide('scene'); show('no3d'); }
    goToMenu();
    if (!TEST) requestAnimationFrame(loop);
    if (/demo/.test(location.hash)) { // used for screenshots
      startGame(); beginLevel();
    }
  }
  boot();
})();
