/* Knight Math Arena - screens, input, 3D scene and sound. Rules live in logic.js, stages and camera maths in stages.js. */
(function () {
  'use strict';

  var TEST = /selftest/.test(location.hash);
  var $ = function (id) { return document.getElementById(id); };
  var W = KMA_WORLD;

  // ---------------------------------------------------------------- storage
  // The self-tests use a memory store so they never touch a child's saved progress.
  var mem = {};
  var store = {
    get: function (k, d) {
      if (TEST) return k in mem ? JSON.parse(mem[k]) : d;
      try { var v = localStorage.getItem('kma_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
    },
    set: function (k, v) {
      if (TEST) { mem[k] = JSON.stringify(v); return; }
      try { localStorage.setItem('kma_' + k, JSON.stringify(v)); } catch (e) { /* private mode */ }
    }
  };
  var settings = { relaxed: !!store.get('relaxed', false), muted: !!store.get('muted', false) };
  var progress = KMA.loadProgress(store.get('progress', null));
  function saveProgress() { store.set('progress', progress); }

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
    boss: function () { var s = this; [147, 139, 131, 98].forEach(function (f, i) { s.tone(f, 0.4, 'sawtooth', 0.07, i * 0.2); }); },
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
  function angleDiff(a, b) { var d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }

  // ---------------------------------------------------------------- camera you can turn
  // The rig only holds the angles the player chose; the 3D world follows them smoothly.
  var cam = new W.CameraRig();
  var lastCamInput = -1e9;
  function camInput() { lastCamInput = performance.now(); store.set('camHintSeen', true); }

  // ---------------------------------------------------------------- 3D world
  var KNIGHT_Z = W.KNIGHT_Z, SPAWN_Z = W.SPAWN_Z, MEET = 1.25;
  var game; // set below
  var World = {
    ok: false, stage: 0, lastStrike: null,
    spawn: function () { return 0.6; }, spawnBoss: function () { return 1.2; }, bossReady: function () { return 0.3; },
    showDummy: function () {}, walk: function () {}, setApproach: function () {},
    knightStrike: function () { return wait(1.2); },
    skeletonStrike: function () { return wait(1.0); },
    skeletonLeave: function () { return wait(0.4); },
    reset: function () {}, victory: function () {}, defeat: function () {}, equip: function () {},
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
    var NoActor = { play: function () { return 0.6; }, mixer: { update: function () {} } };

    var knightRoot = shadows(got.knight.scene);
    scene.add(knightRoot);
    var knightRH = findNode(knightRoot, 'handslot.r'), knightLH = findNode(knightRoot, 'handslot.l');
    var knight = new Actor(knightRoot);
    var capeMesh = null;
    knightRoot.traverse(function (o) { if (o.isMesh && /Cape/i.test(o.name)) capeMesh = o; });
    var capeOriginal = capeMesh ? capeMesh.material : null;
    var heldModels = {};
    function held(key) {
      if (!heldModels[key] && got[key]) heldModels[key] = shadows(got[key].scene);
      return heldModels[key];
    }

    // Armoury: swap what the Knight carries and the colour of the cape.
    World.equip = function (gear) {
      var sword = KMA.gearById(gear.sword), shield = KMA.gearById(gear.shield), cape = KMA.gearById(gear.cape);
      [[knightRH, sword], [knightLH, shield]].forEach(function (pair) {
        var slot = pair[0]; if (!slot || !pair[1]) return;
        slot.children.slice().forEach(function (c) { slot.remove(c); });
        var m = held(pair[1].model); if (m) slot.add(m);
      });
      if (capeMesh && cape) {
        if (cape.id === 'cape_red') capeMesh.material = capeOriginal;
        else {
          var mat = capeOriginal.clone(); mat.map = null; mat.color = new THREE.Color(cape.color); mat.needsUpdate = true;
          capeMesh.material = mat;
        }
      }
    };

    // ---------- the foes: skeleton minion, a Captain for each stage, the Skeleton King and a training target
    function makeFoe(root, scale, height) {
      shadows(root); root.visible = false; scene.add(root);
      return { root: root, actor: new Actor(root), scale: scale, h: height };
    }
    var minionRoot = got.skeleton.scene;
    var mrh = findNode(minionRoot, 'handslot.r'); if (mrh) mrh.add(got.blade.scene);
    var foes = { minion: makeFoe(minionRoot, 1, 2.1) };

    var clone = THREE.SkeletonUtils ? THREE.SkeletonUtils.clone : function (o) { return o.clone(true); };
    var kingRoot = clone(got.warrior.scene); // copy the Captain model before he gets his axe and shield
    var capRoot = got.warrior.scene;
    var crh = findNode(capRoot, 'handslot.r'); if (crh) crh.add(got.sk_axe.scene.clone(true));
    var clh = findNode(capRoot, 'handslot.l'); if (clh) clh.add(got.sk_shield.scene.clone(true));
    foes.captain = makeFoe(capRoot, 1.3, 2.7);

    kingRoot.traverse(function (o) {
      if (!o.isMesh) return;
      if (/Helmet/i.test(o.name)) o.visible = false;
      if (/Cloak/i.test(o.name)) { o.material = o.material.clone(); o.material.color = new THREE.Color(0x8a4fd6); }
    });
    var khr = findNode(kingRoot, 'handslot.r'); if (khr) khr.add(got.blade.scene.clone(true));
    // a golden crown on the King's head
    var crown = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: 0xf2c14e, metalness: 0.6, roughness: 0.3, emissive: 0x3a2a00 });
    var band = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.27, 0.16, 16, 1, true), gold);
    band.material.side = THREE.DoubleSide; crown.add(band);
    for (var cp = 0; cp < 5; cp++) {
      var spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 6), gold), ang = cp / 5 * Math.PI * 2;
      spike.position.set(Math.sin(ang) * 0.28, 0.16, Math.cos(ang) * 0.28); crown.add(spike);
    }
    var gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), new THREE.MeshStandardMaterial({ color: 0xd83a5a, emissive: 0x5a0010 }));
    gem.position.set(0, 0.02, 0.29); crown.add(gem);
    var kingHead = findNode(kingRoot, 'head');
    if (kingHead) {
      kingRoot.updateMatrixWorld(true);
      var headBox = new THREE.Box3();
      kingRoot.traverse(function (o) { if (o.isMesh && /_Head$/i.test(o.name)) headBox.expandByObject(o); });
      var top = headBox.isEmpty() ? new THREE.Vector3(0, 1.75, 0) : new THREE.Vector3((headBox.min.x + headBox.max.x) / 2, headBox.max.y - 0.05, (headBox.min.z + headBox.max.z) / 2);
      var ws = new THREE.Vector3(); kingHead.getWorldScale(ws);
      kingHead.worldToLocal(top);
      crown.position.copy(top); crown.scale.setScalar(1 / (ws.y || 1));
      kingHead.add(crown);
    } else { crown.position.set(0, 2.0, 0); kingRoot.add(crown); }
    foes.king = makeFoe(kingRoot, 1.6, 3.4);

    var dummy = got.target.scene.clone(true), tSize = baseSize('target');
    dummy.scale.setScalar(1.7 / tSize.h);
    shadows(dummy); dummy.visible = false; scene.add(dummy);
    foes.dummy = { root: dummy, actor: NoActor, scale: 1, h: 2.1, dummy: true };

    var foe = foes.minion, skelRoot = foe.root, skel = foe.actor;
    function setFoe(kind) {
      Object.keys(foes).forEach(function (k) { foes[k].root.visible = false; });
      foe = foes[kind]; skelRoot = foe.root; skel = foe.actor;
      skelRoot.scale.setScalar(foe.dummy ? skelRoot.scale.x : foe.scale);
    }
    function meet() { return MEET * (foe.scale || 1); }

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
      region = freeRegion();
      camera.aspect = region.vw / region.vh;
      camera.setViewOffset(region.vw, region.vh, 0, -region.top, w, h);
      camera.updateProjectionMatrix();
    };

    function framing() {
      var kp = { x: knightRoot.position.x, z: knightRoot.position.z };
      var sp = skelRoot.visible ? { x: skelRoot.position.x, z: skelRoot.position.z, h: foe.h } : null;
      return W.CameraRig.frame(kp, sp, camera.aspect, camera.fov);
    }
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
      if (skelRoot.visible) AIM_HEIGHTS.forEach(function (h) { aims[n++].set(skelRoot.position.x, h * foe.h / 2.1, skelRoot.position.z); });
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
      setFoe('minion');
      Object.keys(foes).forEach(function (k) {
        var r = foes[k].root; r.visible = false; r.position.set(0, 0, SPAWN_Z); r.rotation.set(0, 0, 0);
        foes[k].actor.play('Idle_A', { fade: 0 });
      });
      approach = 0;
    };
    World.spawn = function () {
      setFoe('minion');
      skelRoot.visible = true; skelRoot.position.set((Math.random() - 0.5) * 0.6, 0, SPAWN_Z); skelRoot.rotation.set(0, 0, 0);
      approach = 0;
      knight.play('Melee_Blocking');
      return skel.play('Spawn_Ground', { loop: false, fade: 0 });
    };
    World.spawnBoss = function (king) {
      setFoe(king ? 'king' : 'captain');
      skelRoot.visible = true; skelRoot.position.set(0, 0, SPAWN_Z); skelRoot.rotation.set(0, 0, 0);
      approach = 0; shake = 0.4;
      burst(0, 1.5, SPAWN_Z, king ? 0xb37bff : 0xff9a3c);
      knight.play('Melee_Blocking');
      return Math.max(1.2, skel.play('Spawn_Ground', { loop: false, fade: 0, speed: 0.8 }));
    };
    World.bossReady = function () {
      skelRoot.visible = true; skelRoot.rotation.set(0, 0, 0); approach = 0; skelRoot.position.z = SPAWN_Z;
      knight.play('Melee_Blocking');
      skel.play('Idle_A');
      return 0.4;
    };
    World.showDummy = function () {
      setFoe('dummy');
      skelRoot.visible = true; skelRoot.position.set(0, 0, KNIGHT_Z - 3.4); skelRoot.rotation.set(0, 0, 0);
      approach = 0;
      knight.play('Idle_A');
    };
    World.walk = function (timeLimit) {
      if (foe.dummy) return;
      var speed = Math.abs(SPAWN_Z - (KNIGHT_Z - meet())) / timeLimit; // metres per second
      skel.play('Walking_A', { speed: Math.max(0.35, Math.min(1, speed / 1.1)) });
    };
    World.setApproach = function (k) { approach = Math.max(0, Math.min(1, k)); };
    function skelZ() { return lerp(SPAWN_Z, KNIGHT_Z - meet(), approach); }

    function turnTo(obj, yaw, dur) {
      var from = obj.rotation.y, d = angleDiff(from, yaw);
      return tween(dur, function (k) { obj.rotation.y = from + d * k; });
    }
    function faceYaw(fromX, fromZ, toX, toZ) { return Math.atan2(toX - fromX, toZ - fromZ); }

    // The Knight steps to the side of the foe as seen from the camera, so the hit is never hidden behind him.
    // outcome: 'die' (sinks away), 'stagger' (a boss takes the hit and backs off) or 'wobble' (training target).
    World.knightStrike = async function (streak, outcome) {
      var id = runId;
      outcome = outcome || 'die';
      var sx = skelRoot.position.x, sz = skelRoot.position.z;
      var cx = camera.position.x - sx, cz = camera.position.z - sz, cl = Math.hypot(cx, cz) || 1;
      cx /= cl; cz /= cl;
      var px = -cz, pz = cx, kx0 = knightRoot.position.x - sx, kz0 = knightRoot.position.z - sz;
      if (px * kx0 + pz * kz0 < 0) { px = -px; pz = -pz; }
      var reach = foe.dummy ? 1.15 : meet() * 0.95;
      var tx = sx + px * reach, tz = sz + pz * reach;
      World.lastStrike = { knight: { x: tx, z: tz }, foe: { x: sx, z: sz, h: foe.h }, cam: { x: camera.position.x, z: camera.position.z } };
      var fromX = knightRoot.position.x, fromZ = knightRoot.position.z, r0 = knightRoot.rotation.y, r1 = faceYaw(tx, tz, sx, sz);
      var rd = angleDiff(r0, r1);
      if (!foe.dummy) { skel.play('Idle_A'); turnTo(skelRoot, faceYaw(sx, sz, tx, tz), 0.3); }
      knight.play('Running_A', { speed: 1.3 });
      await tween(Math.min(0.6, Math.hypot(fromX - tx, fromZ - tz) * 0.06 + 0.2), function (k) {
        var e = ease(k);
        knightRoot.position.x = lerp(fromX, tx, e); knightRoot.position.z = lerp(fromZ, tz, e);
        knightRoot.rotation.y = r0 + rd * Math.min(1, k * 2);
      });
      if (id !== runId) return;
      var moves = ['Melee_1H_Attack_Chop', 'Melee_1H_Attack_Slice_Diagonal', 'Melee_1H_Attack_Slice_Horizontal', 'Melee_1H_Attack_Stab'];
      var move = streak >= 3 ? 'Melee_1H_Attack_Jump_Chop' : moves[Math.floor(Math.random() * moves.length)];
      var dur = knight.play(move, { loop: false, speed: 1.25 });
      await wait(Math.min(0.42, dur * 0.45));
      if (id !== runId) return;
      Sound.hit();
      burst(sx, 1.2 * foe.h / 2.1, sz, outcome === 'stagger' ? 0xff9a3c : 0xffd34d);
      if (outcome === 'die') { skel.play('Death_A', { loop: false, fade: 0.08 }); if (foe !== foes.minion) shake = 0.5; }
      else if (outcome === 'stagger') { skel.play('Hit_A', { loop: false, fade: 0.06 }); shake = 0.25; }
      else tween(0.5, function (k) { skelRoot.rotation.x = Math.sin(k * Math.PI * 3) * 0.25 * (1 - k); });
      await wait(Math.max(0.35, dur - 0.42));
      if (id !== runId) return;
      // back to the guard spot
      knight.play('Running_A', { speed: 1.2 });
      var bz = knightRoot.position.z, bx = knightRoot.position.x;
      var jobs = [
        turnTo(knightRoot, faceYaw(bx, bz, 0, KNIGHT_Z), 0.16).then(function () {
          return tween(0.38, function (k) { knightRoot.position.z = lerp(bz, KNIGHT_Z, ease(k)); knightRoot.position.x = lerp(bx, 0, ease(k)); });
        }).then(function () { return turnTo(knightRoot, Math.PI, 0.18); })
      ];
      if (outcome === 'die') jobs.push(tween(0.75, function (k) { skelRoot.position.y = -1.9 * foe.scale * k * k; }));
      if (outcome === 'stagger') {
        jobs.push(wait(0.3).then(function () {
          skel.play('Walking_Backwards' in CLIPS ? 'Walking_Backwards' : 'Walking_A', { speed: 1.4 });
          var z0 = skelRoot.position.z, x0 = skelRoot.position.x, ry = skelRoot.rotation.y, rdd = angleDiff(ry, 0);
          return tween(0.6, function (k) {
            skelRoot.position.z = lerp(z0, SPAWN_Z, ease(k)); skelRoot.position.x = lerp(x0, 0, ease(k));
            skelRoot.rotation.y = ry + rdd * Math.min(1, k * 2);
          });
        }).then(function () { skel.play('Idle_A'); }));
      }
      await Promise.all(jobs);
      if (id !== runId) return;
      if (outcome === 'die') { skelRoot.visible = false; skelRoot.position.y = 0; }
      if (outcome === 'stagger') approach = 0;
      knight.play('Idle_A');
    };

    World.skeletonStrike = async function (fatal) {
      var id = runId;
      if (foe.dummy) { // the training target cannot hurt anyone
        tween(0.4, function (k) { skelRoot.rotation.x = Math.sin(k * Math.PI * 2) * 0.12 * (1 - k); });
        return wait(0.5);
      }
      var from = skelRoot.position.z, to = KNIGHT_Z - meet();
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

    // After a wrong answer: a minion runs off and sinks away; a boss backs off to try again.
    World.skeletonLeave = async function () {
      var id = runId;
      if (foe.dummy) return;
      var boss = foe !== foes.minion;
      skel.play('Running_A');
      var z0 = skelRoot.position.z;
      await tween(0.2, function (k) { skelRoot.rotation.y = lerp(0, Math.PI, k); });
      if (id !== runId) return;
      if (boss) {
        await tween(0.6, function (k) { skelRoot.position.z = lerp(z0, SPAWN_Z, ease(k)); });
        if (id !== runId) return;
        await tween(0.2, function (k) { skelRoot.rotation.y = lerp(Math.PI, 0, k); });
        skel.play('Idle_A'); approach = 0;
      } else {
        await tween(0.6, function (k) { skelRoot.position.z = lerp(z0, z0 - 4, k); skelRoot.position.y = -1.9 * k * k; });
        if (id !== runId) return;
        skelRoot.visible = false; skelRoot.position.y = 0; skelRoot.rotation.y = 0;
      }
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
      if (game.phase === 'question' && !foe.dummy) skelRoot.position.z = skelZ();
      knight.mixer.update(dt);
      Object.keys(foes).forEach(function (k) { if (foes[k].root.visible) foes[k].actor.mixer.update(dt); });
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
      if (crown.parent) gem.rotation.y += dt * 2;
      // slow tour of the arena on the menus, until the player touches the camera
      if (onMenu() && performance.now() - lastCamInput > 4000) cam.rotate(dt * 0.15, 0);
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
      THREE: THREE, camera: camera, knight: knightRoot, get skeleton() { return skelRoot; }, foes: foes, stageGroups: stageGroups,
      props: function (i) { return stageProps[i === undefined ? World.stage : i]; },
      region: function () { return region; }, scene: scene, groundColor: function () { return groundMat.color.getHex(); },
      setApproach: function (k) { approach = k; skelRoot.position.z = skelZ(); },
      setFoe: setFoe, foeHeight: function () { return foe.h; }, crown: crown,
      held: function () { return { sword: knightRH && knightRH.children[0], shield: knightLH && knightLH.children[0], cape: capeMesh }; },
      heldModel: function (key) { return heldModels[key]; }
    };

    World.ok = true;
    World.resize();
    World.reset();
    World.equip(progress.gear);
    World.setStage(0);
    World.snapCamera();
  };

  // ---------------------------------------------------------------- game + UI
  game = new KMA.Game({ relaxed: settings.relaxed });
  var answerBtns = Array.prototype.slice.call(document.querySelectorAll('.answer'));
  var continueResolver = null, chosenIndex = -1, pendingAsk = null;
  var mode = 'menu'; // menu, map, armoury, stage, tutorial

  var HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ff4d5e" stroke="#7a1020" stroke-width="1.5" d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.6 4.5c2.1 0 3.8 1.2 5.4 3.1 1.6-1.9 3.3-3.1 5.4-3.1 3.6 0 5.7 3.8 4.2 7.2C19.5 16.4 12 21 12 21z"/></svg>';
  var SCREENS = ['intro', 'mapScreen', 'armouryScreen', 'levelScreen', 'pauseScreen', 'endScreen', 'loading'];

  function show(id) { $(id).classList.remove('hidden'); }
  function hide(id) { $(id).classList.add('hidden'); }
  function visible(id) { return !$(id).classList.contains('hidden'); }
  function hideScreens() { SCREENS.forEach(hide); }
  function onMenu() { return visible('intro') || visible('mapScreen') || visible('armouryScreen'); }
  function starText(n) { var s = ''; for (var i = 0; i < 3; i++) s += i < n ? '★' : '☆'; return s; }

  // The part of the screen the top bar and question panel leave free for the 3D view.
  function freeRegion() {
    var w = window.innerWidth, h = window.innerHeight;
    var top = 0, vw = w, vh = h, panel = $('panel'), hud = $('hud');
    if (!hud.classList.contains('hidden')) top = Math.max(0, Math.min(h * 0.3, hud.getBoundingClientRect().bottom - 12));
    vh = h - top;
    if (!panel.classList.contains('hidden')) {
      var r = panel.getBoundingClientRect();
      if (r.left > 40 && r.height > h * 0.6) { vw = Math.max(200, r.left); }
      else vh = Math.max(160, r.top - top + 8);
    }
    return { vw: vw, vh: vh, top: top, w: w, h: h };
  }

  function updateHUD() {
    var h = '';
    for (var i = 0; i < KMA.MAX_HEARTS; i++) h += HEART_SVG.replace('<svg', '<svg class="' + (i < game.hearts ? '' : 'lost') + '"');
    $('hearts').innerHTML = h;
    $('hearts').setAttribute('aria-label', game.hearts + ' hearts left');
    $('score').textContent = game.score;
    var lv = game.level;
    if (mode === 'tutorial') {
      $('levelLabel').textContent = 'Training yard';
      $('progressFill').style.width = '0%';
      $('progressText').textContent = 'Practice: no hearts lost';
      $('hud').classList.remove('boss');
      return;
    }
    $('levelLabel').textContent = 'Stage ' + lv.id + ' · ' + lv.name;
    var b = game.boss;
    $('hud').classList.toggle('boss', !!b);
    if (b) {
      $('progressFill').style.width = Math.max(0, 100 * b.hp / b.max) + '%';
      $('progressText').textContent = (b.king ? '👑 ' : '🛡 ') + b.name + ' · ' + b.hp + ' hit' + (b.hp === 1 ? '' : 's') + ' to go';
    } else {
      $('progressFill').style.width = Math.min(100, 100 * game.correctInLevel / lv.goal) + '%';
      $('progressText').textContent = game.correctInLevel + ' / ' + lv.goal + ' skeletons' + (game.streak >= 2 ? '  🔥 ' + game.streak + ' in a row' : '');
    }
  }
  function updateTimerUI(left, limit) {
    if (left === undefined) { left = game.timeLeft; limit = game.timeLimit; }
    var k = limit ? left / limit : 1;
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
    clearAnswers();
    $('questionText').innerHTML = q.text.replace('?', '<span class="blank">?</span>');
    $('questionText').setAttribute('aria-label', q.text.replace('?', 'what number').replace(KMA.MINUS, 'minus'));
    q.choices.forEach(function (c, i) { answerBtns[i].querySelector('.val').textContent = c; answerBtns[i].setAttribute('aria-label', 'Answer ' + (i + 1) + ': ' + c); });
    fitQuestion();
    hideCamHint();
  }
  // Write the right answer into the "?" box so the finished sum is the last thing the child sees.
  function fillBlank(value) {
    var b = $('questionText').querySelector('.blank');
    if (b) { b.textContent = value; b.classList.add('filled'); }
  }
  function markAnswers(q, correctValue, picked) {
    answerBtns.forEach(function (b, i) {
      var v = q.choices[i];
      if (v === correctValue) b.classList.add('right');
      else if (i === picked) b.classList.add('wrong');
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
  function showPanel() { show('panel'); World.resize(); layoutCamCtrls(); placeOverlays(); }
  function hidePanel() { hide('panel'); World.resize(); }

  // The camera tip and the coach's speech bubble sit at the top of the 3D view, never over the question.
  function placeInRegion(el) {
    var r = freeRegion();
    el.style.top = Math.round(r.top + 10) + 'px';
    el.style.left = Math.round(r.vw / 2) + 'px';
    el.style.maxWidth = Math.round(Math.min(r.vw - 24, 520)) + 'px';
  }
  function placeOverlays() {
    if (visible('camHint')) placeInRegion($('camHint'));
    if (visible('coach')) placeInRegion($('coach'));
    if (visible('hand')) pointAt(handTarget);
  }
  var camHintTimer = null;
  function showCamHint(force) {
    if (!force && (store.get('camHintSeen', false) || TEST)) return;
    var hnt = $('camHint'); hnt.classList.remove('hidden');
    placeInRegion(hnt);
    clearTimeout(camHintTimer);
    camHintTimer = setTimeout(hideCamHint, 4500);
  }
  function hideCamHint() { hide('camHint'); }

  var handTarget = -1;
  function pointAt(i) {
    handTarget = i;
    if (i < 0) { hide('hand'); return; }
    var r = answerBtns[i].getBoundingClientRect(), h = $('hand');
    h.style.left = Math.round(r.left + r.width * 0.62) + 'px';
    h.style.top = Math.round(r.top + r.height * 0.45) + 'px';
    show('hand');
  }
  function coach(text) {
    if (!text) { hide('coach'); return; }
    $('coach').textContent = text;
    show('coach'); placeInRegion($('coach'));
  }

  function showFeedback(r) {
    $('fbTitle').textContent = r.timedOut ? 'Too slow!' : 'Not quite!';
    $('fbChosen').textContent = (r.timedOut ? '' : 'You picked ' + r.given + '. ') + (r.reason || KMA.mistakeReason(r.question, r.given));
    $('fbAnswer').innerHTML = r.question.text.replace('?', '<b>' + r.answer + '</b>');
    $('fbExplain').textContent = r.question.explain;
    hide('answers'); show('feedback');
    World.resize();
    $('btn-continue').textContent = r.gameOver ? 'See my score ➜' : 'Try one like it ➜';
    if (!TEST) $('btn-continue').focus({ preventScroll: true });
  }
  function hideFeedback() { hide('feedback'); show('answers'); World.resize(); }
  function waitContinue() { return new Promise(function (res) { continueResolver = res; }); }

  // Ask a question outside the scored game (training and "try one like it"). Resolves with the tapped value.
  function ask(q, opts) {
    opts = opts || {};
    chosenIndex = -1;
    renderQuestion(q);
    $('panel').classList.toggle('notimer', !opts.timer);
    updateTimerUI(1, 1);
    setAnswersEnabled(true);
    return new Promise(function (res) { pendingAsk = { q: q, res: res, limit: opts.timer || 0, left: opts.timer || 0 }; });
  }

  // One similar question straight after a mistake, with no heart at risk.
  async function practiceRound(q) {
    var id = runId;
    var pq = KMA.similarQuestion(q);
    show('practiceTag');
    var a = await ask(pq);
    if (id !== runId) return;
    markAnswers(pq, pq.answer, a.index);
    if (a.value === pq.answer) {
      Sound.correct(); fillBlank(pq.answer);
      $('practiceTag').textContent = '✓ Yes! You fixed it.';
    } else {
      Sound.wrong();
      $('practiceTag').textContent = 'The answer is ' + pq.answer + '. You will get the next one!';
    }
    await wait(1.6);
    if (id !== runId) return;
    hide('practiceTag'); $('practiceTag').textContent = 'Try one like it: no heart at risk';
    $('panel').classList.remove('notimer');
  }

  async function spawnNext() {
    var id = runId;
    clearAnswers();
    hideFeedback();
    $('questionText').textContent = game.boss ? game.boss.name + ' gets ready…' : 'A skeleton appears…';
    $('timerFill').style.width = '100%'; $('timerFill').className = '';
    showPanel();
    var d = game.boss ? World.bossReady() : World.spawn();
    await wait(Math.max(0.4, Math.min(d || 0.6, 1.1)));
    if (id !== runId) return;
    var q = game.nextQuestion();
    if (!q) return;
    chosenIndex = -1;
    renderQuestion(q);
    updateTimerUI();
    World.walk(game.timeLimit);
    setAnswersEnabled(true);
  }

  async function bossIntro() {
    var id = runId, b = game.boss;
    clearAnswers();
    $('questionText').textContent = b.name + ' appears!';
    showPanel();
    updateHUD();
    Sound.boss();
    popup((b.king ? '👑 ' : '⚔ ') + b.name + '!', 'boss');
    var d = World.spawnBoss(b.king);
    showCamHint(); // the first boss is a good moment to look around
    await wait(Math.max(1.4, Math.min(d || 1.4, 2.2)));
    if (id !== runId) return;
    var q = game.nextQuestion();
    if (!q) return;
    chosenIndex = -1;
    renderQuestion(q);
    updateTimerUI();
    World.walk(game.timeLimit);
    setAnswersEnabled(true);
  }

  function onAnswer(i) {
    Sound.init();
    if (answerBtns[i].disabled) return;
    if (pendingAsk) {
      var pa = pendingAsk; pendingAsk = null;
      chosenIndex = i; setAnswersEnabled(false);
      pa.res({ value: pa.q.choices[i], index: i });
      return;
    }
    if (game.phase !== 'question' || game.paused) return;
    chosenIndex = i;
    var r = game.answer(game.question.choices[i]);
    if (r) handleResult(r);
  }

  async function handleResult(r) {
    var id = runId;
    setAnswersEnabled(false);
    markAnswers(r.question, r.answer, r.correct ? -1 : chosenIndex);
    updateHUD();
    if (r.correct) {
      Sound.correct();
      fillBlank(r.answer);
      popup('+' + r.points);
      if (r.bossDefeated) popup(game.boss.king ? '👑 The King falls!' : '🛡 Captain beaten!', 'sub');
      else if (r.bossHit) popup('Hit! ' + game.boss.hp + ' to go', 'sub');
      else if (r.streak >= 3) popup('🔥 ' + r.streak + ' in a row!', 'sub');
      else popup(['Great!', 'Nice one!', 'Correct!', 'Brilliant!'][Math.floor(Math.random() * 4)], 'sub');
      await World.knightStrike(r.streak, r.bossHit && !r.bossDefeated ? 'stagger' : 'die');
    } else {
      Sound.wrong();
      flashHurt();
      await World.skeletonStrike(r.gameOver);
      if (id !== runId) return;
      showFeedback(r);
      await waitContinue();
      if (id !== runId) return;
      hideFeedback();
      if (!r.gameOver) {
        await World.skeletonLeave();
        if (id !== runId) return;
        await practiceRound(r.question);
      }
    }
    if (id !== runId) return;
    var next = game.advance();
    updateHUD();
    if (next === 'question') spawnNext();
    else if (next === 'boss') bossIntro();
    else showEnd();
  }

  function showLevelIntro() {
    var lv = game.level, st = W.STAGES[game.levelIndex], b = KMA.BOSSES[game.levelIndex];
    hidePanel();
    World.setStage(game.levelIndex);
    World.snapCamera();
    $('lvKicker').textContent = 'Stage ' + lv.id + ' of ' + KMA.LEVELS.length;
    $('lvName').textContent = lv.name;
    $('lvScene').textContent = st.scene;
    $('lvSkill').textContent = lv.skill;
    $('lvTip').textContent = lv.tip;
    $('lvGoal').innerHTML = 'Defeat <b>' + lv.goal + ' skeletons</b>, then beat <b>' + b.name + '</b> (' + b.hp + ' hits). You have <b>' +
      Math.round(lv.time * game.timeScale) + ' seconds</b> for each sum.';
    $('lvStars').textContent = 'No mistakes = ★★★ · 1 or 2 mistakes = ★★ · Your best: ' + starText(progress.stars[game.levelIndex]);
    document.body.setAttribute('data-stage', st.theme);
    show('levelScreen');
    if (!TEST) $('btn-fight').focus({ preventScroll: true });
  }
  function beginLevel() {
    Sound.init(); Sound.click();
    hide('levelScreen');
    spawnNext();
  }

  function resetRun() {
    runId++; clearSchedule(); continueResolver = null; pendingAsk = null;
    hideCamHint(); coach(null); pointAt(-1); hide('practiceTag');
    $('panel').classList.remove('notimer');
  }

  // Start (or replay) one stage with 5 hearts. Locked stages only open from the map once earned.
  function playStage(i, force) {
    i = Math.max(0, Math.min(KMA.LEVELS.length - 1, i | 0));
    if (!force && !KMA.stageOpen(progress, i)) return false;
    Sound.init();
    resetRun();
    mode = 'stage'; mapAt = i; mapWalk = null;
    game.relaxed = settings.relaxed;
    game.paused = false;
    game.startStage(i);
    World.reset();
    hideScreens(); hideFeedback(); clearAnswers();
    show('hud'); show('camCtrls');
    updateHUD(); layoutCamCtrls();
    showLevelIntro();
    return true;
  }

  function goToMenu() {
    resetRun();
    mode = 'menu';
    game.startStage(0); game.phase = 'menu';
    World.reset();
    World.setStage(0);
    hideScreens(); hide('hud'); hide('camCtrls'); hidePanel();
    World.snapCamera();
    document.body.setAttribute('data-stage', W.STAGES[0].theme);
    $('bestLine').textContent = 'Stars collected: ' + KMA.totalStars(progress) + ' / ' + KMA.LEVELS.length * 3;
    show('intro');
  }

  // ---------------------------------------------------------------- the kingdom map
  // A top-down plan of the kingdom: six areas joined by one road. The Knight stands on the
  // stage he last fought at, and after a stage is cleared he marches along the road to the next.
  var MAP_LAYOUTS = {
    wide: { w: 360, h: 240, pts: [[50, 192], [137, 154], [223, 196], [310, 150], [238, 82], [115, 72], [36, 36]] },
    strip: { w: 480, h: 196, pts: [[48, 128], [128, 62], [208, 128], [288, 62], [368, 128], [420, 58], [462, 150]] },
    tall: { w: 240, h: 360, pts: [[58, 318], [172, 278], [72, 222], [174, 168], [68, 114], [166, 62], [48, 22]] }
  };
  var mapAt = -1;          // where the Knight stands: a stage index, or 6 for the throne after the King
  var mapWalk = null;      // { from, to } set when a stage is won; the walk plays on the next map visit
  var mapLayout = null, mapSegs = [];
  var CAPE_CSS = {};
  KMA.GEAR.forEach(function (g) { if (g.slot === 'cape') CAPE_CSS[g.id] = '#' + ('00000' + g.color.toString(16)).slice(-6); });

  function restingSpot() { return progress.bosses[KMA.LEVELS.length - 1] ? KMA.LEVELS.length : Math.min(progress.unlocked, KMA.LEVELS.length) - 1; }

  function showMap() {
    resetRun();
    mode = 'map';
    game.phase = 'menu'; game.paused = false;
    World.reset();
    var st = Math.min(progress.unlocked, KMA.LEVELS.length) - 1;
    World.setStage(st);
    hideScreens(); hide('hud'); hide('camCtrls'); hidePanel();
    World.snapCamera();
    document.body.setAttribute('data-stage', W.STAGES[st].theme);
    if (mapAt < 0) mapAt = restingSpot();
    var walk = mapWalk; mapWalk = null;
    if (walk) mapAt = walk.from;
    show('mapScreen');
    renderMap();
    mapInfo(walk ? 'Stage clear! Your Knight marches on…' : 'Tap a stage to fight. Clear it and your Knight marches to the next one.');
    if (walk) walkKnight(walk.from, walk.to);
  }

  function mapInfo(t) { $('mapInfo').textContent = t; }

  // Fit the plan into the space the card leaves, in a wide or tall layout.
  function sizeMap() {
    var world = $('mapWorld'), card = world.parentNode;
    var tall = innerWidth < innerHeight * 0.95;
    mapLayout = tall ? MAP_LAYOUTS.tall : innerHeight < 560 ? MAP_LAYOUTS.strip : MAP_LAYOUTS.wide;
    var ratio = mapLayout.w / mapLayout.h;
    world.style.width = '10px'; world.style.height = '10px';
    var cs = getComputedStyle(card);
    var innerW = card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var screen = $('mapScreen'), ss = getComputedStyle(screen);
    var availH = screen.clientHeight - parseFloat(ss.paddingTop) - parseFloat(ss.paddingBottom) - (card.offsetHeight - 10) - 4;
    var w = Math.max(150, Math.min(innerW, availH * ratio, 620));
    world.style.width = Math.floor(w) + 'px';
    world.style.height = Math.floor(w / ratio) + 'px';
  }

  function pct(p) { return { left: (p[0] / mapLayout.w * 100) + '%', top: (p[1] / mapLayout.h * 100) + '%' }; }

  // One smooth curve per stretch of road (Catmull-Rom through the stage points).
  function roadSegments(pts) {
    var segs = [];
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      var c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      var c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      segs.push('M' + p1.join(' ') + ' C' + c1.join(' ') + ' ' + c2.join(' ') + ' ' + p2.join(' '));
    }
    return segs;
  }

  function scenery(theme, x, y) {
    var s = '', g = function (dx, dy) { return 'translate(' + (x + dx) + ' ' + (y + dy) + ')'; };
    var tree = function (dx, dy, r, c) { return '<g transform="' + g(dx, dy) + '"><rect x="-2" y="0" width="4" height="' + (r * 0.9) + '" fill="#7a5530"/><circle r="' + r + '" fill="' + c + '"/><circle cx="' + (-r * 0.3) + '" cy="' + (-r * 0.3) + '" r="' + (r * 0.45) + '" fill="#fff" opacity=".15"/></g>'; };
    var house = function (dx, dy, c) { return '<g transform="' + g(dx, dy) + '"><rect x="-8" y="-6" width="16" height="12" fill="#f1dfb9" stroke="#8a6a3c"/><path d="M-11 -5 L0 -15 L11 -5 Z" fill="' + c + '" stroke="#6b3d22"/><rect x="-2" y="0" width="4" height="6" fill="#8a5a2c"/></g>'; };
    var grave = function (dx, dy) { return '<g transform="' + g(dx, dy) + '"><path d="M-5 6 V-3 A5 5 0 0 1 5 -3 V6 Z" fill="#b8b8c4" stroke="#6d6d7c"/><path d="M0 -3 V3 M-2.5 -1 H2.5" stroke="#6d6d7c"/></g>'; };
    var wall = function (dx, dy, w, broken) {
      var t = '<g transform="' + g(dx, dy) + '"><rect x="' + (-w / 2) + '" y="-6" width="' + w + '" height="12" fill="#a9a49a" stroke="#6e685d"/>';
      for (var k = -w / 2; k < w / 2 - 3; k += 6) if (!broken || k < 0) t += '<rect x="' + k + '" y="-10" width="4" height="4" fill="#a9a49a" stroke="#6e685d"/>';
      return t + '</g>';
    };
    var tower = function (dx, dy, h, flag) {
      return '<g transform="' + g(dx, dy) + '"><rect x="-6" y="' + (-h) + '" width="12" height="' + h + '" fill="#7d7891" stroke="#4b4760"/>' +
        '<path d="M-8 ' + (-h) + ' L0 ' + (-h - 10) + ' L8 ' + (-h) + ' Z" fill="#5b3f8c"/>' +
        (flag ? '<path d="M0 ' + (-h - 10) + ' V' + (-h - 19) + ' L7 ' + (-h - 16) + ' L0 ' + (-h - 13) + '" fill="' + flag + '" stroke="#3b2a55"/>' : '') +
        '<rect x="-2" y="' + (-h + 4) + '" width="4" height="5" fill="#ffd36a"/></g>';
    };
    if (theme === 'forest') s += tree(-30, -20, 9, '#3f8f46') + tree(-42, 2, 8, '#2f7a3a') + tree(30, -18, 10, '#4aa24f') + tree(40, 4, 7, '#2f7a3a') + '<circle cx="' + (x + 22) + '" cy="' + (y + 16) + '" r="4" fill="#9a9a92"/>';
    if (theme === 'village') s += house(-30, -14, '#c0503a') + house(30, -16, '#d2793a') + house(-38, 8, '#a8452f') + '<circle cx="' + (x + 36) + '" cy="' + (y + 8) + '" r="5" fill="#8fb4d8" stroke="#5b6f84"/>';
    if (theme === 'river') s += '<path d="M' + (x - 14) + ' ' + (y - 46) + ' C' + (x - 2) + ' ' + (y - 16) + ' ' + (x + 6) + ' ' + (y + 10) + ' ' + (x + 20) + ' ' + (y + 46) + '" stroke="#5fa8dd" stroke-width="13" fill="none" stroke-linecap="round" opacity=".85"/>' +
      '<rect x="' + (x - 14) + '" y="' + (y - 5) + '" width="28" height="10" rx="2" fill="#9b6b3a" stroke="#5e3d1d" transform="rotate(-20 ' + x + ' ' + y + ')"/>' + tree(-34, -14, 8, '#4aa24f') + tree(36, 12, 7, '#3f8f46');
    if (theme === 'graveyard') s += grave(-28, -14) + grave(-40, 2) + grave(28, -16) + grave(40, 0) + '<path d="M' + (x - 22) + ' ' + (y + 18) + ' l2 -14 m0 6 l-5 -4 m5 2 l5 -6" stroke="#5a4a3a" stroke-width="2" fill="none"/>';
    if (theme === 'castle') s += wall(-30, -14, 22, true) + wall(30, -12, 22, false) + '<circle cx="' + (x - 40) + '" cy="' + (y + 8) + '" r="4" fill="#9a9a92"/><circle cx="' + (x + 38) + '" cy="' + (y + 12) + '" r="3" fill="#9a9a92"/>';
    if (theme === 'night') s += tower(-30, 2, 24, '#a083e0') + tower(30, 2, 28, '#a083e0') + wall(0, -18, 34, false);
    return s;
  }

  var AREA_TINT = { forest: '#9fd08a', village: '#d9cf8e', river: '#a8d3c0', graveyard: '#b9b4c6', castle: '#c8c0ae', night: '#a89cc8' };

  function renderMap() {
    sizeMap();
    var L = mapLayout, pts = L.pts, n = KMA.LEVELS.length;
    $('mapStars').textContent = '★ ' + KMA.totalStars(progress) + ' / ' + n * 3 + ' stars';
    var walked = 0; while (walked < n && progress.bosses[walked]) walked++;
    mapSegs = roadSegments(pts);
    var svg = '<rect width="' + L.w + '" height="' + L.h + '" fill="#e9dcb0"/>' +
      '<rect x="4" y="4" width="' + (L.w - 8) + '" height="' + (L.h - 8) + '" rx="10" fill="#cfe3a3" stroke="#a88a4e" stroke-width="2" stroke-dasharray="1 0"/>';
    // the six areas, each in the colours of its stage
    pts.slice(0, n).forEach(function (p, i) {
      var th = W.STAGES[i].theme;
      svg += '<g class="area" data-theme="' + th + '"><ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="50" ry="34" fill="' + AREA_TINT[th] + '" opacity=".9"/>' + scenery(th, p[0], p[1]) + '</g>';
    });
    // the road: all of it faint, the part already marched in gold
    var road = mapSegs.join(' ');
    svg += '<path class="road" d="' + road + '" fill="none" stroke="#a37b45" stroke-width="9" stroke-linecap="round"/>' +
      '<path d="' + road + '" fill="none" stroke="#e8cf98" stroke-width="5" stroke-linecap="round"/>';
    mapSegs.forEach(function (d, i) {
      svg += '<path class="trail' + (i < walked ? ' done' : '') + '" data-seg="' + i + '" d="' + d + '" fill="none" stroke="#e0a82e" stroke-width="4" stroke-linecap="round"' + (i < walked ? '' : ' stroke-dasharray="0 999"') + '/>';
    });
    // the throne at the end of the road
    var e = pts[n];
    svg += '<g class="throne"><path d="M' + (e[0] - 9) + ' ' + (e[1] + 8) + ' V' + (e[1] - 6) + ' l4 4 5 -8 5 8 4 -4 V' + (e[1] + 8) + ' Z" fill="' + (walked >= n ? '#f2c94c' : '#c9c0aa') + '" stroke="#7a5a1a"/></g>';
    // compass
    svg += '<g transform="translate(' + (L.w - 22) + ' 24)" opacity=".7"><circle r="11" fill="#f5ecd0" stroke="#a88a4e"/><path d="M0 -9 L3 0 L0 9 L-3 0 Z" fill="#7a4b12"/><text y="-12" text-anchor="middle" font-size="8" font-weight="900" fill="#7a4b12">N</text></g>';
    $('mapArt').setAttribute('viewBox', '0 0 ' + L.w + ' ' + L.h);
    $('mapArt').innerHTML = svg;

    var list = $('mapList');
    list.innerHTML = '';
    KMA.LEVELS.forEach(function (lv, i) {
      var open = KMA.stageOpen(progress, i), b = KMA.BOSSES[i];
      var btn = document.createElement('button');
      btn.className = 'stage-pin' + (open ? '' : ' locked') + (progress.bosses[i] ? ' cleared' : '');
      btn.setAttribute('data-stage', i);
      btn.setAttribute('data-theme', W.STAGES[i].theme);
      var at = pct(pts[i]); btn.style.left = at.left; btn.style.top = at.top;
      var badge = progress.bosses[i] ? (b.king ? '👑' : '🛡') : '';
      var lockText = i > 0 ? '🔒 Clear ' + KMA.LEVELS[i - 1].name + ' to open' : '';
      btn.innerHTML = '<span class="num">' + (open ? lv.id : '🔒') + '</span><span class="badge">' + badge + '</span>' +
        '<span class="label"><span class="nm">' + lv.name + '</span>' +
        (open ? '<span class="st" aria-hidden="true">' + starText(progress.stars[i]) + '</span>' : '<span class="sr-only">' + lockText + '</span>') + '</span>';
      btn.setAttribute('aria-label', 'Stage ' + lv.id + ', ' + lv.name + (open ? ', ' + progress.stars[i] + ' of 3 stars' : ', locked. ' + lockText.slice(3)));
      if (!open) btn.setAttribute('aria-disabled', 'true');
      btn.addEventListener('click', function () {
        Sound.init(); Sound.click();
        if (!open) {
          btn.classList.remove('shake'); void btn.offsetWidth; btn.classList.add('shake');
          mapInfo(lockText + ' ' + lv.name + '.');
          return;
        }
        mapAt = i;
        playStage(i);
      });
      list.appendChild(btn);
    });
    var cape = CAPE_CSS[progress.gear.cape] || '#b3261e';
    $('mapKnight').innerHTML = knightSVG(cape);
    placeKnight(mapAt, 0);
  }

  // A little knight seen from the side: helmet, armour, cape in the colour he wears.
  function knightSVG(cape) {
    return '<svg viewBox="0 0 40 52" aria-hidden="true">' +
      '<ellipse cx="20" cy="50" rx="11" ry="2.5" fill="#000" opacity=".25"/>' +
      '<g class="legs"><rect class="leg l1" x="13" y="34" width="5" height="14" rx="2" fill="#5d6470"/><rect class="leg l2" x="22" y="34" width="5" height="14" rx="2" fill="#4a505b"/></g>' +
      '<path d="M12 18 Q4 34 8 44 L20 40 Z" fill="' + cape + '" stroke="#3a1a10" stroke-width=".8"/>' +
      '<rect x="11" y="18" width="18" height="18" rx="5" fill="#c9ced6" stroke="#5d6470"/>' +
      '<rect x="11" y="27" width="18" height="3" fill="#8a6a3c"/>' +
      '<circle cx="20" cy="12" r="9" fill="#d9dde3" stroke="#5d6470"/>' +
      '<rect x="20" y="10" width="9" height="3" rx="1" fill="#2b2f36"/>' +
      '<path d="M20 3 Q24 -2 27 3" stroke="' + cape + '" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<g class="sword"><rect x="30" y="8" width="3" height="20" rx="1" fill="#e6e9ee" stroke="#6b7280" stroke-width=".6"/><rect x="27" y="26" width="9" height="3" rx="1" fill="#8a6a3c"/></g>' +
      '<path d="M4 22 h10 v8 q-5 6 -10 0 Z" fill="#2563c9" stroke="#183c80"/>' +
      '</svg>';
  }

  // Knight at a point on the map. lift: 0 = standing on the stage marker, 1 = down on the road.
  function placeKnight(spot, lift, xy) {
    var k = $('mapKnight');
    if (!mapLayout) return;
    var p = xy || mapLayout.pts[Math.max(0, Math.min(mapLayout.pts.length - 1, spot))];
    var at = pct(p);
    k.style.left = at.left; k.style.top = at.top;
    k.style.setProperty('--lift', (1 - lift).toFixed(3));
    k.setAttribute('data-at', xy ? 'road' : spot);
  }

  async function walkKnight(from, to) {
    var id = runId, k = $('mapKnight'), n = KMA.LEVELS.length;
    var trail = document.querySelector('#mapArt .trail[data-seg="' + from + '"]');
    // a hidden copy of this stretch of road to measure the walk along
    var tmp = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    tmp.setAttribute('d', mapSegs[from]); tmp.setAttribute('fill', 'none'); tmp.setAttribute('stroke', 'none');
    $('mapArt').appendChild(tmp);
    var len = tmp.getTotalLength();
    var destPin = to < n ? document.querySelector('.stage-pin[data-stage="' + to + '"]') : null;
    if (destPin) destPin.classList.add('waiting');
    await wait(0.5);
    if (id !== runId) { tmp.remove(); return; }
    k.classList.add('walking');
    var dur = 2.2;
    await tween(dur, function (t) {
      if (id !== runId) return;
      var d = len * t, pt = tmp.getPointAtLength(d), ahead = tmp.getPointAtLength(Math.min(len, d + 1));
      var lift = Math.min(1, t * 5, (1 - t) * 5);
      placeKnight(-1, lift, [pt.x, pt.y]);
      k.classList.toggle('left', ahead.x < pt.x - 0.01);
      if (trail) trail.setAttribute('stroke-dasharray', (d).toFixed(1) + ' 999');
    });
    tmp.remove();
    if (id !== runId) return;
    k.classList.remove('walking', 'left');
    if (trail) { trail.removeAttribute('stroke-dasharray'); trail.classList.add('done'); }
    mapAt = to;
    placeKnight(to, 0);
    if (destPin) { destPin.classList.remove('waiting'); destPin.classList.add('arrive'); }
    Sound.correct();
    mapInfo(to < n ? 'Your Knight reached ' + KMA.LEVELS[to].name + '! Tap it to fight.' : 'Your Knight sits on the throne. The kingdom is safe! 👑');
  }

  function showArmoury() {
    resetRun();
    mode = 'armoury';
    hideScreens();
    World.reset();
    World.snapCamera();
    renderArmoury();
    show('armouryScreen');
  }
  function renderArmoury() {
    var list = $('armouryList'), names = { cape: 'Capes', shield: 'Shields', sword: 'Weapons' };
    list.innerHTML = '';
    KMA.SLOTS.forEach(function (slot) {
      var h = document.createElement('h3'); h.textContent = names[slot]; list.appendChild(h);
      var row = document.createElement('div'); row.className = 'gear-row'; list.appendChild(row);
      KMA.GEAR.filter(function (g) { return g.slot === slot; }).forEach(function (g) {
        var earned = KMA.gearEarned(progress, g), on = progress.gear[slot] === g.id;
        var btn = document.createElement('button');
        btn.className = 'gear' + (earned ? '' : ' locked') + (on ? ' on' : '');
        btn.setAttribute('data-gear', g.id);
        btn.innerHTML = (g.color ? '<span class="swatch" style="background:#' + ('00000' + g.color.toString(16)).slice(-6) + '"></span>' : '') +
          '<span class="gname">' + (earned ? '' : '🔒 ') + g.name + (on ? ' ✓' : '') + '</span><span class="how">' + g.how + '</span>';
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (!earned) btn.setAttribute('aria-disabled', 'true');
        btn.addEventListener('click', function () {
          Sound.init(); Sound.click();
          if (!KMA.equip(progress, g.id)) return;
          saveProgress(); World.equip(progress.gear); renderArmoury();
        });
        row.appendChild(btn);
      });
    });
  }

  // ---------------------------------------------------------------- guided first fight
  function tq(a, b, op, choices) {
    var answer = op === '+' ? a + b : a - b, s = op === '+' ? '+' : KMA.MINUS;
    return { kind: op === '+' ? 'add' : 'sub', level: 1, text: a + ' ' + s + ' ' + b + ' = ?', answer: answer, choices: choices,
      explain: KMA.jumpExplain(a, b, op), slip: -1, alt: op === '+' ? Math.abs(a - b) : a + b,
      altWhy: op === '+' ? 'That is taking away. This sum is adding.' : 'That is ' + a + ' + ' + b + '. This sum is taking away, not adding.' };
  }
  var TUTORIAL = { first: tq(6, 3, '+', [8, 9, 3, 10]), wrong: tq(8, 5, '-', [3, 13, 4, 2]), timed: tq(5, 7, '+', [11, 2, 12, 13]) };

  async function startTutorial() {
    Sound.init();
    resetRun();
    var id = runId;
    mode = 'tutorial';
    game.startStage(0); game.phase = 'tutorial'; game.paused = false;
    World.reset(); World.setStage(0); World.showDummy(); World.snapCamera();
    hideScreens(); show('hud'); hide('camCtrls');
    updateHUD(); layoutCamCtrls();
    document.body.setAttribute('data-stage', 'forest');
    hideFeedback(); showPanel();

    // 1. tap the right answer
    var q = TUTORIAL.first;
    coach('A skeleton brings a sum. Tap the right answer to strike!');
    var a;
    while (true) {
      var p = ask(q); pointAt(q.choices.indexOf(q.answer));
      a = await p;
      if (id !== runId) return;
      if (a.value === q.answer) break;
      Sound.wrong();
      coach('Not that one. Count on from 6: 7, 8, 9.');
    }
    pointAt(-1); coach(null);
    markAnswers(q, q.answer, -1); fillBlank(q.answer);
    Sound.correct(); popup('Great!', 'sub');
    await World.knightStrike(1, 'wobble');
    if (id !== runId) return;

    // 2. see what a wrong answer does
    q = TUTORIAL.wrong;
    coach('Now see what happens with a wrong answer. Tap 13.');
    while (true) {
      var p2 = ask(q); pointAt(q.choices.indexOf(13));
      a = await p2;
      if (id !== runId) return;
      if (a.value === 13) break;
      coach('Tap 13 this time, so you can see what a mistake does.');
    }
    pointAt(-1); coach(null);
    markAnswers(q, q.answer, a.index);
    Sound.wrong(); flashHurt(); popup('Practice: no heart lost', 'sub');
    await World.skeletonStrike(false);
    if (id !== runId) return;
    showFeedback({ question: q, given: 13, answer: q.answer, reason: KMA.mistakeReason(q, 13), timedOut: false, gameOver: false });
    coach('A wrong answer costs a heart in a real fight. The card shows why, and how to work it out.');
    await waitContinue();
    if (id !== runId) return;
    hideFeedback(); coach('Then you get one like it to try, with no heart at risk.');
    await practiceRound(q);
    if (id !== runId) return;

    // 3. the timer
    q = TUTORIAL.timed;
    coach('In a real fight the bar shows the skeleton walking up. Answer before it arrives!');
    while (true) {
      a = await ask(q, { timer: 20 });
      if (id !== runId) return;
      if (a.value === q.answer) break;
      Sound.wrong(); coach('Close! Make a ten: 5 + 5 = 10, then 2 more.');
    }
    coach(null);
    markAnswers(q, q.answer, -1); fillBlank(q.answer);
    Sound.correct(); popup('Training complete!', 'sub');
    await World.knightStrike(3, 'wobble');
    if (id !== runId) return;
    progress.tutorial = true; saveProgress();
    hidePanel();
    $('endKicker').textContent = 'Training complete';
    $('endTitle').textContent = 'You are ready to fight!';
    $('endStars').classList.add('hidden');
    $('endMsg').textContent = 'Clear each stage, beat its Captain, and collect up to 3 stars. Stars are for right answers, not speed.';
    $('endUnlocks').innerHTML = '';
    hide('endStats'); hide('endNewBest'); hide('btn-again');
    $('btn-next').textContent = '🗺 To the map'; show('btn-next');
    $('btn-end-map').classList.add('hidden');
    show('endScreen');
    if (!TEST) $('btn-next').focus({ preventScroll: true });
  }

  function inPlay() { return visible('hud') && !visible('endScreen') && !visible('pauseScreen'); }
  function pause() {
    if (!inPlay()) return;
    game.paused = true;
    show('pauseScreen');
    if (!TEST) $('btn-resume').focus({ preventScroll: true });
  }
  function resume() { game.paused = false; hide('pauseScreen'); }

  var lastUnlocks = null;
  function showEnd() {
    var won = game.phase === 'won', i = game.levelIndex, last = game.isLastStage;
    var stars = game.stars(), prevBest = progress.best[i];
    lastUnlocks = null;
    if (won) {
      lastUnlocks = KMA.recordStage(progress, i, { stars: stars, flawlessBoss: game.bossMistakes === 0, score: game.score });
      mapWalk = { from: i, to: i + 1 };
      saveProgress();
    }
    hidePanel();
    if (won) { Sound.level(); World.victory(); } else { Sound.lose(); World.defeat(); }
    $('endKicker').textContent = won ? (last ? 'Victory!' : 'Stage clear!') : 'Game over';
    $('endTitle').textContent = won ? (last ? 'You defeated the Skeleton King!' : 'You beat ' + KMA.BOSSES[i].name + '!') : 'The skeletons won this time';
    var s = '';
    for (var k = 0; k < 3; k++) s += '<span class="' + (k < stars ? '' : 'off') + '">⭐</span>';
    $('endStars').innerHTML = s;
    $('endStars').classList.toggle('hidden', !won);
    $('endMsg').textContent = won
      ? (stars === 3 ? 'Perfect: no mistakes! ' : 'Replay with no mistakes for 3 stars. ') + (last ? 'The kingdom is safe. 👑' : '')
      : 'Your map is saved. Try ' + game.level.name + ' again: you start with 5 hearts.';
    var un = [];
    if (lastUnlocks) {
      if (lastUnlocks.opened >= 0) un.push('🗺 New stage open: ' + KMA.LEVELS[lastUnlocks.opened].name);
      lastUnlocks.gear.forEach(function (g) { un.push('🛡 New in the Armoury: ' + g.name); });
    }
    $('endUnlocks').innerHTML = un.map(function (t) { return '<li>' + t + '</li>'; }).join('');
    $('stScore').textContent = game.score;
    $('stBest').textContent = Math.max(prevBest, won ? game.score : 0);
    $('stAcc').textContent = Math.round(game.accuracy() * 100) + '%';
    $('stStreak').textContent = game.bestStreak;
    show('endStats');
    $('endNewBest').classList.toggle('hidden', !(won && game.score > prevBest && prevBest > 0));
    var canNext = won && !last;
    $('btn-next').textContent = 'Next stage ➜';
    $('btn-next').classList.toggle('hidden', !canNext);
    $('btn-again').textContent = won ? '↻ Replay stage' : '↻ Try again';
    show('btn-again'); show('btn-end-map');
    show('endScreen');
    if (!TEST) $(canNext ? 'btn-next' : 'btn-again').focus({ preventScroll: true });
  }

  function setRelaxed(on) {
    settings.relaxed = on; store.set('relaxed', on);
    $('t-normal').classList.toggle('on', !on); $('t-relaxed').classList.toggle('on', on);
  }
  function setMuted(on) {
    settings.muted = on; store.set('muted', on);
    $('btn-mute').innerHTML = on ? '&#128263;' : '&#128266;';
  }
  function play() {
    Sound.init(); Sound.click();
    if (!progress.tutorial) startTutorial(); else showMap();
  }

  // ---------------------------------------------------------------- input
  answerBtns.forEach(function (b, i) { b.addEventListener('click', function () { onAnswer(i); }); });
  $('btn-continue').addEventListener('click', function () { Sound.click(); if (continueResolver) { var r = continueResolver; continueResolver = null; r(); } });
  $('btn-play').addEventListener('click', play);
  $('btn-help').addEventListener('click', startTutorial);
  $('btn-fight').addEventListener('click', beginLevel);
  $('btn-pause').addEventListener('click', function () { Sound.click(); pause(); });
  $('btn-resume').addEventListener('click', function () { Sound.click(); resume(); });
  $('btn-restart').addEventListener('click', function () { if (mode === 'tutorial') startTutorial(); else playStage(game.levelIndex, true); });
  $('btn-menu').addEventListener('click', showMap);
  $('btn-again').addEventListener('click', function () { playStage(game.levelIndex, true); });
  $('btn-next').addEventListener('click', function () {
    if (mode === 'tutorial') { showMap(); return; }
    if (!playStage(game.levelIndex + 1)) showMap();
  });
  $('btn-end-map').addEventListener('click', showMap);
  $('btn-map-back').addEventListener('click', function () { Sound.click(); goToMenu(); });
  $('btn-armoury').addEventListener('click', function () { Sound.click(); showArmoury(); });
  $('btn-armoury-back').addEventListener('click', function () { Sound.click(); showMap(); });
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
    if (n >= 0 && (game.phase === 'question' || pendingAsk) && visible('answers')) { e.preventDefault(); onAnswer(n); return; }
    if (k === 'Enter' || k === ' ') {
      var target = visible('feedback') && visible('panel') ? 'btn-continue'
        : visible('levelScreen') ? 'btn-fight'
        : visible('endScreen') ? (visible('btn-next') ? 'btn-next' : 'btn-again')
        : visible('intro') ? 'btn-play' : null;
      if (target && document.activeElement && document.activeElement.tagName === 'BUTTON' && document.activeElement.id !== target) return; // let the focused button work
      if (target) { e.preventDefault(); $(target).click(); }
    }
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden && (game.phase === 'question' || pendingAsk)) pause(); });
  window.addEventListener('resize', function () { World.resize(); layoutCamCtrls(); if (visible('panel')) fitQuestion(); placeOverlays(); if (visible('mapScreen') && !$('mapKnight').classList.contains('walking')) renderMap(); });
  window.addEventListener('orientationchange', function () { setTimeout(function () { World.resize(); fitQuestion(); placeOverlays(); }, 200); });

  // ---------------------------------------------------------------- main loop
  function step(dt) {
    if (!game.paused) {
      updateSchedule(dt);
      if (game.phase === 'question') {
        var r = game.tick(dt);
        updateTimerUI();
        World.setApproach(1 - game.timeLeft / game.timeLimit);
        if (r) { chosenIndex = -1; handleResult(r); }
      } else if (pendingAsk && pendingAsk.limit) {
        pendingAsk.left -= dt;
        if (pendingAsk.left <= 0) pendingAsk.left = pendingAsk.limit; // training: the timer just starts again
        updateTimerUI(pendingAsk.left, pendingAsk.limit);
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
    game: game, step: step, startGame: function (i) { return playStage(i || 0, true); }, playStage: playStage, goToMenu: goToMenu,
    showMap: showMap, mapAt: function () { return mapAt; }, showArmoury: showArmoury, startTutorial: startTutorial, pause: pause, resume: resume,
    world: World, cam: cam, visible: visible, init3D: init3D, showCamHint: showCamHint, freeRegion: freeRegion,
    get progress() { return progress; }, set progress(p) { progress = p; saveProgress(); },
    get mode() { return mode; }, get pending() { return pendingAsk; }, get lastUnlocks() { return lastUnlocks; },
    get runId() { return runId; }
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
    var dw = /demowalk(\d)/.exec(location.hash); // #demowalk2: the Knight marches from stage 2 to stage 3 on the map
    if (dw) { mapWalk = { from: +dw[1] - 1, to: +dw[1] }; showMap(); }
    else if (/demo/.test(location.hash)) { // used for screenshots: #demo, #demo3 (stage 3), #demo3boss
      var m = /demo(\d)/.exec(location.hash);
      progress.tutorial = true;
      playStage(m ? +m[1] - 1 : 0, true);
      if (/boss/.test(location.hash)) { game.correctInLevel = game.level.goal; game.phase = 'resolving'; game.advance(); hide('levelScreen'); updateHUD(); bossIntro(); }
      else beginLevel();
    }
  }
  boot();
})();
