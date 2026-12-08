/* Knight Math Arena - screens, input, 3D scene and sound. Rules live in logic.js, stages and camera maths in stages.js. */
(function () {
  'use strict';

  var TEST = /selftest/.test(location.hash);
  var $ = function (id) { return document.getElementById(id); };
  var W = KMA_WORLD;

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

  // ---------------------------------------------------------------- camera you can turn
  // The rig only holds the angles the player chose; the 3D world follows them smoothly.
  var cam = new W.CameraRig();
  var lastCamInput = -1e9;
  function camInput() { lastCamInput = performance.now(); store.set('camHintSeen', true); }

  // ---------------------------------------------------------------- 3D world
  var KNIGHT_Z = W.KNIGHT_Z, SPAWN_Z = W.SPAWN_Z, MEET = 1.25;
  var World = {
    ok: false, stage: 0,
    spawn: function () { return 0.6; },
    walk: function () {}, setApproach: function () {},
    knightStrike: function () { return wait(1.2); },
    skeletonStrike: function () { return wait(1.0); },
    skeletonLeave: function () { return wait(0.4); },
    reset: function () {}, victory: function () {}, defeat: function () {},
    setStage: function (i) { World.stage = i; }, snapCamera: function () {},
    update: function () {}, render: function () {}, resize: function () {}
  };

  function b64ToBuffer(b64) {
    var bin = atob(b64), len = bin.length, u = new Uint8Array(len);
    for (var i = 0; i < len; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }
  // Textures are stored once in KMA_TEX and shared by every model that uses them.
  var texCache = {};
  function loadAsset(key) {
    var a = window.KMA_ASSETS[key];
    var tokens = [];
    return new Promise(function (resolve, reject) {
      var loader = new THREE.GLTFLoader();
      var data = a.type === 'glb' ? b64ToBuffer(a.data)
        : a.data.replace(/kmatex:(\d+)/g, function (m, n) { if (tokens.indexOf(n) < 0) tokens.push(n); return window.KMA_TEX[+n]; });
      loader.parse(data, '', function (gltf) {
        if (tokens.length === 1) {
          gltf.scene.traverse(function (o) {
            if (!o.isMesh || !o.material || !o.material.map) return;
            var cached = texCache[tokens[0]];
            if (!cached) texCache[tokens[0]] = o.material.map;
            else if (cached !== o.material.map) { o.material.map.dispose(); o.material.map = cached; }
          });
        }
        resolve(gltf);
      }, reject);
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
    scene.background = new THREE.Color(0xa7cbe4);
    scene.fog = new THREE.Fog(0xa7cbe4, 28, 75);
    var camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);

    var hemi = new THREE.HemisphereLight(0xe8f3ff, 0x56703e, 0.85);
    scene.add(hemi);
    var sun = new THREE.DirectionalLight(0xfff1dc, 1.25);
    sun.castShadow = true;
    sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    var sc = sun.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 60;
    sun.shadow.bias = -0.0005;
    sun.target.position.set(0, 0, -3);
    scene.add(sun); scene.add(sun.target);

    // Ground, path and the Knight's guard circle (recoloured for each stage)
    var groundMat = new THREE.MeshLambertMaterial({ color: 0x6aa84f });
    var ground = new THREE.Mesh(new THREE.CircleGeometry(110, 48), groundMat);
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    var pathMat = new THREE.MeshLambertMaterial({ color: 0xbfa46a });
    var path = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 14), pathMat);
    path.rotation.x = -Math.PI / 2; path.position.set(0, 0.01, -3.5); path.receiveShadow = true; scene.add(path);
    var ringMat = new THREE.MeshLambertMaterial({ color: 0xc9b07a });
    var ring = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.012, KNIGHT_Z - 0.4); ring.receiveShadow = true; scene.add(ring);

    var keys = Object.keys(window.KMA_ASSETS), got = {};
    for (var i = 0; i < keys.length; i++) {
      got[keys[i]] = await loadAsset(keys[i]);
      onProgress((i + 1) / keys.length * 0.85);
      if (i % 3 === 2) await nextFrame();
    }

    function shadows(o) { o.traverse(function (c) { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; c.frustumCulled = false; } }); return o; }

    // ---------- the six stage environments (see stages.js)
    var sizeCache = {};
    function baseSize(key) {
      if (!sizeCache[key]) {
        var s = new THREE.Vector3();
        new THREE.Box3().setFromObject(got[key].scene).getSize(s);
        sizeCache[key] = { h: s.y || 1, w: Math.max(s.x, s.z) || 1 };
      }
      return sizeCache[key];
    }
    var stageGroups = [], stageProps = [], stageLights = [];
    W.STAGES.forEach(function (st, si) {
      var group = new THREE.Group(); group.visible = false; scene.add(group);
      var props = [], lights = [];
      W.layout(st).forEach(function (p) {
        if (!got[p.key]) { console.warn('Missing stage model', p.key); return; }
        var o = got[p.key].scene.clone(true), bs = baseSize(p.key);
        o.scale.setScalar(p.fitWidth ? p.size / bs.w : p.size / bs.h);
        o.position.set(p.x, p.key === 'cloud' ? 11 + p.size : 0, p.z);
        o.rotation.y = p.ry;
        var near = Math.hypot(p.x, p.z + 3) < 22, mats = [];
        o.traverse(function (m) {
          if (!m.isMesh) return;
          m.castShadow = near && p.key !== 'cloud'; m.receiveShadow = true;
          m.material = m.material.clone();
          mats.push(m.material);
        });
        group.add(o);
        o.updateMatrixWorld(true);
        props.push({ key: p.key, obj: o, box: new THREE.Box3().setFromObject(o), mats: mats, fade: 1, target: 1 });
      });
      if (st.water) {
        var water = new THREE.Mesh(new THREE.PlaneGeometry(220, st.water.width),
          new THREE.MeshStandardMaterial({ color: st.water.color, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.92 }));
        water.rotation.x = -Math.PI / 2; water.position.set(0, 0.03, st.water.z); water.receiveShadow = true;
        group.add(water);
      }
      (st.lights || []).forEach(function (l) {
        var pl = new THREE.PointLight(l.color, l.intensity, l.dist, 2);
        pl.position.set(l.x, l.y, l.z); pl.userData = { base: l.intensity, flicker: !!l.flicker, seed: Math.random() * 10 };
        group.add(pl); lights.push(pl);
      });
      stageGroups.push(group); stageProps.push(props); stageLights.push(lights);
      onProgress(0.85 + 0.15 * (si + 1) / W.STAGES.length);
    });

    World.setStage = function (i) {
      i = Math.max(0, Math.min(W.STAGES.length - 1, i | 0));
      World.stage = i;
      var st = W.STAGES[i];
      stageGroups.forEach(function (g, j) { g.visible = j === i; });
      scene.background.set(st.sky);
      scene.fog.color.set(st.fog[0]); scene.fog.near = st.fog[1]; scene.fog.far = st.fog[2];
      hemi.color.set(st.hemi[0]); hemi.groundColor.set(st.hemi[1]); hemi.intensity = st.hemi[2];
      sun.color.set(st.sun[0]); sun.intensity = st.sun[1]; sun.position.set(st.sun[2][0], st.sun[2][1], st.sun[2][2] - 3);
      groundMat.color.set(st.ground); pathMat.color.set(st.path); ringMat.color.set(st.ring);
      stageProps[i].forEach(function (p) { p.fade = 1; p.target = 1; applyFade(p); });
    };

    // ---------- characters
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

    // little sparks when someone is hit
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

    // ---------- camera: follows both fighters, turns where the player drags
    var shake = 0, approach = 0;
    var region = { vw: 1, vh: 1, top: 0, w: 1, h: 1 };
    var camTarget = new THREE.Vector3(0, 1, -1), camDist = 16;
    var view = { yaw: cam.yaw, pitch: cam.pitch, zoom: cam.zoom };

    World.resize = function () {
      var w = window.innerWidth, h = window.innerHeight;
      renderer.setSize(w, h, false);
      // Aim the camera at the part of the screen that the top bar and question panel leave free
      var top = 0, vw = w, vh = h, panel = $('panel'), hud = $('hud');
      if (!hud.classList.contains('hidden')) top = Math.max(0, Math.min(h * 0.3, hud.getBoundingClientRect().bottom - 12));
      vh = h - top;
      if (!panel.classList.contains('hidden')) {
        var r = panel.getBoundingClientRect();
        if (r.left > 40 && r.height > h * 0.6) { vw = Math.max(200, r.left); }
        else vh = Math.max(160, r.top - top + 8);
      }
      camera.aspect = vw / vh;
      camera.setViewOffset(vw, vh, 0, -top, w, h);
      camera.updateProjectionMatrix();
      region = { vw: vw, vh: vh, top: top, w: w, h: h };
    };

    function framing() {
      var kp = { x: knightRoot.position.x, z: knightRoot.position.z };
      var sp = skelRoot.visible ? { x: skelRoot.position.x, z: skelRoot.position.z } : null;
      return W.CameraRig.frame(kp, sp, camera.aspect, camera.fov);
    }
    function angleDiff(a, b) { var d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
    function placeCamera() {
      var save = { yaw: cam.yaw, pitch: cam.pitch, zoom: cam.zoom };
      cam.yaw = view.yaw; cam.pitch = view.pitch; cam.zoom = view.zoom;
      var p = cam.position(camTarget, camDist);
      cam.yaw = save.yaw; cam.pitch = save.pitch; cam.zoom = save.zoom;
      camera.position.set(p.x, p.y, p.z);
      if (shake > 0) {
        camera.position.x += (Math.random() - 0.5) * 0.75 * shake;
        camera.position.y += (Math.random() - 0.5) * 0.75 * shake;
      }
      camera.lookAt(camTarget);
      camera.updateMatrixWorld();
    }
    World.snapCamera = function () {
      var f = framing();
      camTarget.set(f.target.x, f.target.y, f.target.z); camDist = f.dist;
      view.yaw = cam.yaw; view.pitch = cam.pitch; view.zoom = cam.zoom;
      placeCamera();
      updateOcclusion(10);
    };

    // Scenery between the camera and a fighter fades out so the fighters are never hidden.
    var ray = new THREE.Ray(), dir = new THREE.Vector3(), hit = new THREE.Vector3(), eye = new THREE.Vector3();
    var aims = []; for (var ai = 0; ai < 6; ai++) aims.push(new THREE.Vector3());
    var AIM_HEIGHTS = [0.3, 1.1, 1.9];
    function applyFade(p) {
      var see = p.fade < 0.999;
      p.mats.forEach(function (mm) { mm.opacity = p.fade; mm.transparent = see; mm.depthWrite = !see; });
    }
    function updateOcclusion(dt) {
      var props = stageProps[World.stage]; if (!props) return;
      eye.copy(camera.position);
      var n = 0;
      AIM_HEIGHTS.forEach(function (h) { aims[n++].set(knightRoot.position.x, h, knightRoot.position.z); });
      if (skelRoot.visible) AIM_HEIGHTS.forEach(function (h) { aims[n++].set(skelRoot.position.x, h, skelRoot.position.z); });
      props.forEach(function (p) { p.target = p.box.containsPoint(eye) ? 0.2 : 1; });
      for (var a = 0; a < n; a++) {
        dir.copy(aims[a]).sub(eye);
        var len = dir.length(); dir.normalize();
        ray.set(eye, dir);
        props.forEach(function (p) {
          if (p.target < 1) return;
          if (ray.intersectBox(p.box, hit) && hit.distanceTo(eye) < len - 0.3) p.target = 0.2;
        });
      }
      props.forEach(function (p) {
        if (p.fade === p.target) return;
        var step = Math.max(-dt * 4, Math.min(dt * 4, p.target - p.fade));
        p.fade = Math.abs(p.target - p.fade) < 1e-3 ? p.target : p.fade + step;
        applyFade(p);
      });
    }

    World.reset = function () {
      knightRoot.position.set(0, 0, KNIGHT_Z); knightRoot.rotation.set(0, Math.PI, 0);
      knight.play('Idle_A', { fade: 0 });
      skelRoot.visible = false; skelRoot.position.set(0, 0, SPAWN_Z); skelRoot.rotation.set(0, 0, 0); skelRoot.scale.setScalar(1);
      skel.play('Idle_A', { fade: 0 });
      approach = 0;
    };
    World.spawn = function () {
      skelRoot.visible = true; skelRoot.position.set((Math.random() - 0.5) * 0.6, 0, SPAWN_Z); skelRoot.rotation.set(0, 0, 0);
      skelRoot.scale.setScalar(World.stage === W.STAGES.length - 1 ? 1.15 : 1);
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
      // back to the guard spot while the skeleton sinks into the ground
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

    var clock = 0;
    World.update = function (dt) {
      clock += dt;
      if (game.phase === 'question') skelRoot.position.z = skelZ();
      knight.mixer.update(dt); skel.mixer.update(dt);
      sparks.forEach(function (p) {
        if (p.life <= 0) return;
        p.life -= dt; p.v.y -= 9 * dt;
        p.m.position.addScaledVector(p.v, dt);
        p.m.rotation.x += dt * 8;
        if (p.life <= 0) p.m.visible = false;
      });
      (stageLights[World.stage] || []).forEach(function (l) {
        if (l.userData.flicker) l.intensity = l.userData.base * (0.85 + 0.15 * Math.sin(clock * 11 + l.userData.seed) * Math.sin(clock * 7.3 + l.userData.seed * 2));
      });
      // slow tour of the arena on the title screen, until the player touches the camera
      var onMenu = !$('intro').classList.contains('hidden') || !$('help').classList.contains('hidden');
      if (onMenu && performance.now() - lastCamInput > 4000) cam.rotate(dt * 0.15, 0);
      var f = framing(), k = 1 - Math.exp(-dt * 3.5), kv = 1 - Math.exp(-dt * 12);
      camTarget.x += (f.target.x - camTarget.x) * k; camTarget.y += (f.target.y - camTarget.y) * k; camTarget.z += (f.target.z - camTarget.z) * k;
      camDist += (f.dist - camDist) * k;
      view.yaw += angleDiff(view.yaw, cam.yaw) * kv; view.pitch += (cam.pitch - view.pitch) * kv; view.zoom += (cam.zoom - view.zoom) * kv;
      if (shake > 0) shake -= dt;
      placeCamera();
      updateOcclusion(dt);
    };
    World.render = function () { renderer.render(scene, camera); };

    // for the self-tests
    World.debug = {
      THREE: THREE, camera: camera, knight: knightRoot, skeleton: skelRoot, stageGroups: stageGroups,
      props: function (i) { return stageProps[i === undefined ? World.stage : i]; },
      region: function () { return region; }, scene: scene, groundColor: function () { return groundMat.color.getHex(); },
      setApproach: function (k) { approach = k; skelRoot.position.z = skelZ(); }
    };

    World.ok = true;
    World.resize();
    World.reset();
    World.setStage(0);
    World.snapCamera();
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
  function layoutCamCtrls() {
    if (!visible('hud')) return;
    $('camCtrls').style.top = Math.round($('hud').getBoundingClientRect().bottom - 6) + 'px';
  }
  function showPanel() { show('panel'); World.resize(); layoutCamCtrls(); }
  function hidePanel() { hide('panel'); World.resize(); }
  function showCamHint() {
    if (store.get('camHintSeen', false) || TEST) return;
    var hnt = $('camHint'); hnt.classList.remove('hidden');
    setTimeout(function () { hnt.classList.add('hidden'); }, 4500);
  }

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
    if (game.totalAnswered === 0) showCamHint();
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
    var lv = game.level, st = W.STAGES[game.levelIndex];
    hidePanel();
    World.setStage(game.levelIndex);
    World.snapCamera();
    $('lvKicker').textContent = 'Level ' + lv.id + ' of ' + KMA.LEVELS.length;
    $('lvName').textContent = lv.name;
    $('lvScene').textContent = st.scene;
    $('lvSkill').textContent = lv.skill;
    $('lvTip').textContent = lv.tip;
    $('lvGoal').innerHTML = 'Defeat <b>' + lv.goal + ' skeletons</b> to clear this level. You have <b>' + Math.round(lv.time * game.timeScale) + ' seconds</b> for each one.';
    $('lvHeart').classList.toggle('hidden', !game.heartRefilled);
    document.body.setAttribute('data-stage', st.theme);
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
    show('hud'); show('camCtrls');
    updateHUD(); layoutCamCtrls();
    showLevelIntro();
  }
  function goToMenu() {
    runId++; clearSchedule(); continueResolver = null;
    game.reset(); game.phase = 'menu';
    World.reset();
    World.setStage(0);
    hideScreens(); hide('hud'); hide('camCtrls'); hidePanel();
    World.snapCamera();
    document.body.setAttribute('data-stage', W.STAGES[0].theme);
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

  // Camera: drag or swipe to turn, pinch or mouse wheel to zoom, buttons and keys too
  var STEP = Math.PI / 6;
  $('cam-left').addEventListener('click', function () { cam.rotate(STEP, 0); camInput(); });
  $('cam-right').addEventListener('click', function () { cam.rotate(-STEP, 0); camInput(); });
  $('cam-reset').addEventListener('click', function () { cam.reset(); camInput(); });
  var canvas = $('scene'), pointers = {};
  function pointerCount() { return Object.keys(pointers).length; }
  function pinchDist() { var p = Object.keys(pointers).map(function (k) { return pointers[k]; }); return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); }
  canvas.addEventListener('pointerdown', function (e) {
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ }
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointermove', function (e) {
    var p = pointers[e.pointerId]; if (!p) return;
    if (pointerCount() === 1) {
      cam.rotate(-(e.clientX - p.x) * 0.008, (e.clientY - p.y) * 0.006);
    } else if (pointerCount() === 2) {
      var before = pinchDist();
      p.x = e.clientX; p.y = e.clientY;
      var after = pinchDist();
      if (before > 0 && after > 0) cam.zoomBy(before / after);
    }
    p.x = e.clientX; p.y = e.clientY;
    camInput();
  });
  function endPointer(e) { delete pointers[e.pointerId]; }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('lostpointercapture', endPointer);
  canvas.addEventListener('wheel', function (e) { e.preventDefault(); cam.zoomBy(e.deltaY > 0 ? 1.1 : 1 / 1.1); camInput(); }, { passive: false });

  document.addEventListener('keydown', function (e) {
    if (e.repeat && !/^Arrow/.test(e.key)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key;
    if (visible('pauseScreen')) { if (k === 'Escape' || k === 'p' || k === 'P') { e.preventDefault(); resume(); } return; }
    if (k === 'Escape' || k === 'p' || k === 'P') { if (inPlay()) { e.preventDefault(); pause(); } return; }
    if (k === 'm' || k === 'M') { setMuted(!settings.muted); return; }
    var camKeys = { ArrowLeft: [0.2, 0], ArrowRight: [-0.2, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] };
    if (camKeys[k]) { e.preventDefault(); cam.rotate(camKeys[k][0], camKeys[k][1]); camInput(); return; }
    if (k === '+' || k === '=') { cam.zoomBy(1 / 1.15); camInput(); return; }
    if (k === '-' || k === '_') { cam.zoomBy(1.15); camInput(); return; }
    if (k === 'c' || k === 'C') { cam.reset(); camInput(); return; }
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
  window.addEventListener('resize', function () { World.resize(); layoutCamCtrls(); if (visible('panel')) fitQuestion(); });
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
    }
    // the camera still turns while paused, so players can look around
    if (World.ok) World.update(game.paused ? 0.0001 : dt);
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

  async function init3D() {
    await World.init(function (p) { $('loadFill').style.width = Math.round(p * 100) + '%'; });
    show('scene'); hide('no3d');
  }

  window.KMA_APP = {
    game: game, step: step, startGame: startGame, goToMenu: goToMenu, pause: pause, resume: resume,
    world: World, cam: cam, visible: visible, init3D: init3D, get runId() { return runId; }
  };

  async function boot() {
    if (!TEST) {
      try {
        await init3D();
      } catch (err) {
        console.warn('3D arena could not load, using simple mode:', err);
        hide('scene'); show('no3d');
      }
    } else { hide('scene'); show('no3d'); }
    goToMenu();
    if (!TEST) requestAnimationFrame(loop);
    if (/demo/.test(location.hash)) { // used for screenshots: #demo or #demo3 (stage 3)
      var m = /demo(\d)/.exec(location.hash);
      startGame();
      if (m) { game.levelIndex = Math.min(5, Math.max(0, +m[1] - 1)); updateHUD(); showLevelIntro(); }
      beginLevel();
    }
  }
  boot();
})();
