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
    boom: function () { this.tone(55, 0.45, 'sine', 0.28); this.tone(90, 0.2, 'square', 0.06, 0.03); },
    zap: function () { var s = this; [880, 1175, 1568].forEach(function (f, i) { s.tone(f, 0.12, 'sine', 0.07, i * 0.04); }); },
    twang: function () { this.tone(520, 0.09, 'triangle', 0.09); this.tone(260, 0.12, 'sine', 0.05, 0.02); },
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
    reset: function () {}, victory: function () {}, defeat: function () {}, equip: function () {}, gearPicture: function () { return null; }, heroPicture: function () { return null; },
    setHero: function (id) { return id; }, hero: function () { return 'knight'; },
    setStage: function (i) { World.stage = i; }, snapCamera: function () {},
    showMap: function () {}, mapPlace: function () {}, mapWalk: function () { return wait(2.4); }, mapScreen: function () { return null; }, mapKnightScreen: function () { return null; },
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
      leaveMap();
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
    ['animGeneral', 'animCombat', 'animMove', 'animRanged'].forEach(function (k) {
      if (!got[k]) return;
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

    // ---------- heroes: the Knight and the other heroes the player can choose (see KMA.HEROES)
    // Each hero is its own model with its own weapons; the one in play is "the hero" (knightRoot, knight, ...).
    var heroRecs = {};
    function heroRec(h) {
      if (!h) return null;
      if (heroRecs[h.id]) return heroRecs[h.id];
      var src = got[h.model]; if (!src) return null;
      var root = shadows(src.scene); root.visible = false; scene.add(root);
      var rec = { hero: h, root: root, actor: new Actor(root), rh: findNode(root, 'handslot.r'), lh: findNode(root, 'handslot.l'), cape: null, capeMats: {} };
      root.traverse(function (o) { if (o.isMesh && /Cape/i.test(o.name)) rec.cape = o; });
      rec.capeOriginal = rec.cape ? rec.cape.material : null;
      [['rh', h.right], ['lh', h.left]].forEach(function (p) {
        if (!p[1] || !rec[p[0]] || !got[p[1]]) return;
        var w = shadows(got[p[1]].scene.clone(true));
        rec[p[0]].add(w);
        if (p[1] === 'w_wand') { var bs = new THREE.Box3().setFromObject(w); rec.wand = w; rec.tipLocal = new THREE.Vector3(0, bs.max.y, 0); }
        if (p[1] === 'w_bow') rec.bow = w;
      });
      heroRecs[h.id] = rec;
      return rec;
    }
    var heroNow = heroRec(KMA.heroById('knight'));
    heroNow.root.visible = true;
    var knightRoot = heroNow.root, knight = heroNow.actor;
    var knightRH = heroNow.rh, knightLH = heroNow.lh;
    var capeMesh = heroNow.cape, capeOriginal = heroNow.capeOriginal;
    var heldModels = {}, lastGear = null;
    function held(key) {
      if (!heldModels[key] && got[key]) heldModels[key] = shadows(got[key].scene);
      return heldModels[key];
    }

    // Armoury: swap what the Knight carries, and the colour of the cape (on every hero who wears one).
    World.equip = function (gear) {
      lastGear = gear;
      var kr = heroRecs.knight;
      var sword = KMA.gearById(gear.sword), shield = KMA.gearById(gear.shield), cape = KMA.gearById(gear.cape);
      [[kr.rh, sword], [kr.lh, shield]].forEach(function (pair) {
        var slot = pair[0]; if (!slot || !pair[1]) return;
        slot.children.slice().forEach(function (c) { slot.remove(c); });
        var m = held(pair[1].model); if (m) slot.add(m);
      });
      if (cape) Object.keys(heroRecs).forEach(function (k) { var r = heroRecs[k]; if (r.cape) r.cape.material = capeMaterial(cape, r); });
    };
    function capeMaterial(cape, rec) {
      rec = rec || heroNow;
      if (cape.id === 'cape_red') return rec.capeOriginal;
      if (!rec.capeMats[cape.id]) {
        var mat = rec.capeOriginal.clone(); mat.map = null; mat.color = new THREE.Color(cape.color).convertSRGBToLinear(); mat.needsUpdate = true;
        rec.capeMats[cape.id] = mat;
      }
      return rec.capeMats[cape.id];
    }
    // Swap the hero in play. The new hero takes the old one's place, pose and size.
    World.setHero = function (id) {
      var rec = heroRec(KMA.heroById(id)) || heroRecs.knight;
      if (rec === heroNow) return heroNow.hero.id;
      var old = heroNow.root;
      rec.root.position.copy(old.position); rec.root.rotation.copy(old.rotation); rec.root.scale.copy(old.scale);
      old.visible = false; rec.root.visible = true;
      heroNow = rec; knightRoot = rec.root; knight = rec.actor; knightRH = rec.rh; knightLH = rec.lh;
      capeMesh = rec.cape; capeOriginal = rec.capeOriginal;
      knight.play('Idle_A', { fade: 0 }); knight.mixer.update(0);
      if (lastGear) World.equip(lastGear);
      return rec.hero.id;
    };
    World.hero = function () { return heroNow.hero.id; };
    function guard() { var g = { barbarian: 'Melee_2H_Idle', ranger: 'Ranged_Bow_Idle', mage: 'Ranged_Magic_Raise' }[heroNow.hero.id]; return knight.play(g || 'Melee_Blocking'); }

    // Armoury pictures: each item is drawn in 3D in a corner of the game canvas and copied into a small image.
    // (Drawing on the game's own canvas keeps the colours exactly as they look in the game.)
    var THUMB = 160, thumbScene = new THREE.Scene(), thumbCam = new THREE.PerspectiveCamera(28, 1, 0.05, 60);
    thumbScene.background = new THREE.Color(0xf6ead0);
    thumbScene.add(new THREE.HemisphereLight(0xfffaf0, 0x8d7652, 0.8));
    var thumbSun = new THREE.DirectionalLight(0xfff1dc, 1.0); thumbSun.position.set(2.5, 4, 3.5); thumbScene.add(thumbSun);
    var thumbBox = new THREE.Box3(), thumbSphere = new THREE.Sphere(), thumbPics = {}, thumbCopies = {};
    function thumbFrame(obj, pitch, fill) {
      obj.updateMatrixWorld(true);
      thumbBox.setFromObject(obj).getBoundingSphere(thumbSphere);
      var d = thumbSphere.radius / Math.sin(THREE.MathUtils.degToRad(thumbCam.fov / 2)) * (fill || 1);
      thumbCam.position.set(thumbSphere.center.x, thumbSphere.center.y + d * Math.sin(pitch), thumbSphere.center.z + d * Math.cos(pitch));
      thumbCam.lookAt(thumbSphere.center);
    }
    function thumbShot() {
      var size = new THREE.Vector2(), cv = renderer.domElement, px = Math.round(THUMB * renderer.getPixelRatio());
      renderer.getSize(size);
      if (cv.width < px || cv.height < px) return null;
      renderer.setViewport(0, 0, THUMB, THUMB); renderer.setScissor(0, 0, THUMB, THUMB); renderer.setScissorTest(true);
      renderer.render(thumbScene, thumbCam);
      renderer.setScissorTest(false); renderer.setViewport(0, 0, size.x, size.y);
      var c = document.createElement('canvas'); c.width = c.height = px;
      c.getContext('2d').drawImage(cv, 0, cv.height - px, px, px, 0, 0, px, px);
      return c.toDataURL('image/png');
    }
    function thumbItem(g) {
      var o = thumbCopies[g.model];
      if (!o) {
        if (!got[g.model]) return null;
        o = thumbCopies[g.model] = got[g.model].scene.clone(true);
        o.position.set(0, 0, 0); o.scale.setScalar(1);
        // weapons lean across the picture; shields turn a little to show they are solid
        if (g.slot === 'sword') o.rotation.set(0.25, 0.5, -Math.PI / 4); else o.rotation.set(0.1, -0.55, 0);
      }
      thumbScene.add(o); thumbFrame(o, 0.15, g.slot === 'sword' ? 0.72 : 0.9);
      var pic = thumbShot(); thumbScene.remove(o);
      return pic;
    }
    // Draws one hero model into the picture corner: yaw turns it (0 faces the camera), cam/look frame it.
    function thumbHero(rec, yaw, cam, look, cape) {
      var root = rec.root, parent = root.parent, vis = root.visible;
      var pos = root.position.clone(), rot = root.rotation.clone(), sc = root.scale.clone();
      var was = rec.cape ? rec.cape.material : null;
      if (rec.cape && cape) rec.cape.material = capeMaterial(cape, rec);
      root.position.set(0, 0, 0); root.rotation.set(0, yaw, 0); root.scale.setScalar(1); root.visible = true;
      if (rec !== heroNow) { rec.actor.play('Idle_A', { fade: 0 }); }
      rec.actor.mixer.update(0); thumbScene.add(root);
      thumbCam.position.set(cam[0], cam[1], cam[2]); thumbCam.lookAt(look[0], look[1], look[2]);
      var pic;
      try { pic = thumbShot(); } finally {
        if (parent) parent.add(root); else thumbScene.remove(root);
        root.position.copy(pos); root.rotation.copy(rot); root.scale.copy(sc); root.visible = vis;
        if (rec.cape) rec.cape.material = was;
      }
      return pic;
    }
    function capeWearer() { return heroNow.cape ? heroNow : heroRecs.knight; }
    function thumbCape(g) {
      // the hero in play (or the Knight, for a hero with no cape), seen from behind so the cape shows
      return thumbHero(capeWearer(), Math.PI + 0.4, [0, 2.1, 5.3], [0, 1.0, 0], g);
    }
    // A picture of each hero for the hero choice: a three-quarter view from the front.
    World.heroPicture = function (id) {
      var key = 'hero|' + id;
      if (!thumbPics[key]) {
        try { var rec = heroRec(KMA.heroById(id)); thumbPics[key] = rec ? thumbHero(rec, 0.45, [0, 1.75, 4.6], [0, 1.0, 0], null) : null; } catch (e) { thumbPics[key] = null; }
      }
      return thumbPics[key];
    };
    // A picture (data URL) of one Armoury item. Capes are shown on the hero, with what the Knight carries now.
    World.gearPicture = function (id, gear) {
      var g = KMA.gearById(id); if (!g) return null;
      var key = g.slot === 'cape' ? g.id + '|' + capeWearer().hero.id + '|' + gear.sword + '|' + gear.shield : g.id;
      if (!thumbPics[key]) {
        try { thumbPics[key] = g.slot === 'cape' ? thumbCape(g) : thumbItem(g); } catch (e) { thumbPics[key] = null; }
      }
      return thumbPics[key];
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
      if (mapMode) fitMapCamera();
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
      if (mapMode) { placeMapCamera(mapDist); return; }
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
      clearFx();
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
      guard();
      return skel.play('Spawn_Ground', { loop: false, fade: 0 });
    };
    World.spawnBoss = function (king) {
      setFoe(king ? 'king' : 'captain');
      skelRoot.visible = true; skelRoot.position.set(0, 0, SPAWN_Z); skelRoot.rotation.set(0, 0, 0);
      approach = 0; shake = 0.4;
      burst(0, 1.5, SPAWN_Z, king ? 0xb37bff : 0xff9a3c);
      guard();
      return Math.max(1.2, skel.play('Spawn_Ground', { loop: false, fade: 0, speed: 0.8 }));
    };
    World.bossReady = function () {
      skelRoot.visible = true; skelRoot.rotation.set(0, 0, 0); approach = 0; skelRoot.position.z = SPAWN_Z;
      guard();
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

    // ---------- attack effects: each hero's strike shows its own effect at the foe
    var fxList = [], fxGeo = {
      arc: new THREE.RingGeometry(0.78, 1.15, 28, 1, 0, Math.PI * 0.95),
      ring: new THREE.RingGeometry(0.55, 0.8, 40),
      ball: new THREE.SphereGeometry(1, 16, 12),
      bit: new THREE.OctahedronGeometry(1, 0)
    };
    function glowMat(color, opacity, add) {
      return new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: opacity === undefined ? 1 : opacity, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    }
    // fn(k, dt) runs every frame with k going 0 to 1 over life seconds; the object is removed at the end
    function addFx(obj, life, fn) { scene.add(obj); var f = { o: obj, t: 0, life: life, fn: fn }; fxList.push(f); fn(0, 0); return f; }
    function dropFx(f) {
      scene.remove(f.o);
      f.o.traverse(function (c) { if (c.material) c.material.dispose(); });
    }
    function updateFx(dt) {
      if (!fxList.length || World.fxFrozen) return;
      fxList = fxList.filter(function (f) {
        f.t += dt; var k = Math.min(1, f.t / f.life);
        f.fn(k, dt);
        if (k >= 1) { dropFx(f); return false; }
        return true;
      });
    }
    function clearFx() { fxList.forEach(dropFx); fxList = []; }
    var fxTmp = new THREE.Vector3();
    // a bright curved slash that faces the camera
    function slashFx(at, color, tilt, size) {
      var m = new THREE.Mesh(fxGeo.arc, glowMat(color));
      m.position.copy(at); m.lookAt(camera.position); m.rotateZ(tilt);
      return addFx(m, 0.32, function (k) {
        m.scale.setScalar((size || 1) * 1.3 * (0.55 + 0.75 * k));
        m.rotateZ(0.06);
        m.material.opacity = 1 - k * k;
      });
    }
    // a ring that spreads over the ground
    function shockFx(x, z, color, size) {
      var m = new THREE.Mesh(fxGeo.ring, glowMat(color));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.06, z);
      return addFx(m, 0.55, function (k) { m.scale.setScalar(0.4 + (size || 5) * k); m.material.opacity = 0.95 * (1 - k); });
    }
    // a quick round flash
    function flashFx(at, color, size) {
      var m = new THREE.Mesh(fxGeo.ball, glowMat(color, 0.8, color === 0xffffff));
      m.position.copy(at);
      return addFx(m, 0.3, function (k) { m.scale.setScalar((size || 0.8) * (0.3 + k)); m.material.opacity = 0.8 * (1 - k); });
    }
    // little glowing bits that fly out and fall
    function bitsFx(at, color, n, speed) {
      for (var i = 0; i < n; i++) (function () {
        var m = new THREE.Mesh(fxGeo.bit, glowMat(color)), v = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.6, (Math.random() - 0.5) * 2).multiplyScalar(speed || 3);
        m.position.copy(at); m.scale.setScalar(0.06 + Math.random() * 0.06);
        addFx(m, 0.45 + Math.random() * 0.3, function (k, dt) { v.y -= 7 * dt; m.position.addScaledVector(v, dt); m.rotation.x += dt * 9; m.material.opacity = 1 - k; });
      })();
    }
    // the hit effect of each hero at the foe (at = the foe's chest)
    function hitFx(kind, at, big) {
      var fx = KMA.heroById(heroNow.hero.id);
      kind = kind || fx.fx;
      if (kind === 'slash') {
        slashFx(at, 0xffd34d, -0.6 + Math.random() * 0.3, big ? 1.4 : 1);
        if (big) slashFx(at, 0xfff0a0, 0.9, 1.2);
        bitsFx(at, 0xffd34d, 8, 3);
      } else if (kind === 'dagger') {
        slashFx(at, 0x46f08c, Math.PI / 4, 0.85); slashFx(at, 0x46f08c, -Math.PI * 3 / 4, 0.85);
        if (big) slashFx(at, 0xb8ffd4, 0, 1.15);
        bitsFx(at, 0x46f08c, 8, 3.5);
      } else if (kind === 'smash') {
        shockFx(at.x, at.z, 0xffb347, big ? 7 : 5); shockFx(at.x, at.z, 0xfff0c0, big ? 4 : 3);
        bitsFx(fxTmp.set(at.x, 0.3, at.z), 0xc08a4a, 12, 4);
        flashFx(at, 0xffb347, 1);
        shake = Math.max(shake, big ? 0.6 : 0.45);
      } else if (kind === 'magic') {
        flashFx(at, 0xb06cff, big ? 1.6 : 1.1); flashFx(at, 0xffffff, 0.5);
        shockFx(at.x, at.z, 0xb06cff, big ? 5 : 3.5);
        bitsFx(at, 0xd9b8ff, 12, 3.5);
      } else if (kind === 'arrow') {
        flashFx(at, 0xfff2b0, 0.6);
        bitsFx(at, 0xffe08a, 8, 3);
      }
    }
    // a magic bolt or an arrow flying from the hero to the foe; resolves when it arrives
    function projectileFx(kind, from, to, big) {
      return new Promise(function (resolve) {
        var dist = from.distanceTo(to), life = Math.max(kind === 'arrow' ? 0.26 : 0.32, Math.min(0.55, dist / (kind === 'arrow' ? 20 : 14)));
        var g = new THREE.Group(), dir = to.clone().sub(from).normalize(), lift = kind === 'arrow' ? dist * 0.04 : dist * 0.1;
        if (kind === 'magic') {
          g.add(new THREE.Mesh(fxGeo.ball, glowMat(0xffffff, 1, true)));
          g.children[0].scale.setScalar(big ? 0.22 : 0.16);
          var halo = new THREE.Mesh(fxGeo.ball, glowMat(0x9d4dff, 0.75)); halo.scale.setScalar(big ? 0.55 : 0.4); g.add(halo);
          g.add(new THREE.PointLight(0xb06cff, 2.2, 6));
        } else {
          var arrow = got.w_arrow ? got.w_arrow.scene.clone(true) : new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8), glowMat(0xffffff));
          // the arrow model lies along its own Z axis; point that along the flight
          arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
          arrow.scale.setScalar(1.4); g.add(arrow);
          var streakM = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.0, 1.4, 6), glowMat(0xfff6d0, 0.55));
          streakM.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); streakM.position.copy(dir).multiplyScalar(-0.75); g.add(streakM);
        }
        var trailT = 0;
        addFx(g, life, function (k, dt) {
          g.position.lerpVectors(from, to, k); g.position.y += Math.sin(k * Math.PI) * lift;
          if (kind === 'magic') {
            g.children[1].scale.setScalar((big ? 0.55 : 0.4) * (1 + 0.25 * Math.sin(k * 40)));
            trailT += dt;
            if (trailT > 0.012) { // a sparkly trail behind the bolt
              trailT = 0;
              var s = new THREE.Mesh(fxGeo.bit, glowMat(Math.random() < 0.5 ? 0xc89bff : 0x7a2dff)), sp = g.position.clone();
              s.position.copy(sp).add(new THREE.Vector3((Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25)); s.scale.setScalar(0.07 + Math.random() * 0.08);
              addFx(s, 0.4, function (kk) { s.material.opacity = 1 - kk; s.position.y += 0.01; s.rotation.y += 0.2; });
            }
          }
          if (k >= 1) resolve();
        });
      });
    }
    // where a ranged hero's attack starts: the tip of the wand, or the bow
    var tipV = new THREE.Vector3();
    function castPoint() {
      if (heroNow.wand) { heroNow.root.updateMatrixWorld(true); return heroNow.wand.localToWorld(tipV.copy(heroNow.tipLocal)); }
      var o = heroNow.bow || heroNow.lh || heroNow.root;
      o.updateMatrixWorld(true); o.getWorldPosition(tipV);
      if (!heroNow.bow) tipV.y += 1.2;
      return tipV;
    }
    // a glow that grows on the wand while the spell is cast
    function wandGlow(dur) {
      if (!heroNow.wand) return;
      var m = new THREE.Mesh(fxGeo.ball, glowMat(0xc28cff, 0.9));
      addFx(m, dur, function (k) { m.position.copy(castPoint()); m.scale.setScalar(0.05 + 0.2 * k); m.material.opacity = 0.5 + 0.5 * k; });
    }

    // How the foe takes a hit. outcome: 'die' (sinks away), 'stagger' (a boss takes the hit and backs off) or 'wobble' (training target).
    function foeHit(outcome) {
      if (outcome === 'die') { skel.play('Death_A', { loop: false, fade: 0.08 }); if (foe !== foes.minion) shake = Math.max(shake, 0.5); }
      else if (outcome === 'stagger') { skel.play('Hit_A', { loop: false, fade: 0.06 }); shake = Math.max(shake, 0.25); }
      else tween(0.5, function (k) { skelRoot.rotation.x = Math.sin(k * Math.PI * 3) * 0.25 * (1 - k); });
    }
    function foeAfter(outcome, jobs) {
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
    }
    function foeDone(outcome) {
      if (outcome === 'die') { skelRoot.visible = false; skelRoot.position.y = 0; }
      if (outcome === 'stagger') approach = 0;
      knight.play('Idle_A');
    }
    function foeChest() { return new THREE.Vector3(skelRoot.position.x, 1.2 * foe.h / 2.1, skelRoot.position.z); }
    var MELEE_MOVES = {
      knight: { moves: ['Melee_1H_Attack_Chop', 'Melee_1H_Attack_Slice_Diagonal', 'Melee_1H_Attack_Slice_Horizontal', 'Melee_1H_Attack_Stab'], big: 'Melee_1H_Attack_Jump_Chop' },
      barbarian: { moves: ['Melee_2H_Attack_Chop', 'Melee_2H_Attack_Slice'], big: 'Melee_2H_Attack_Spin' },
      rogue: { moves: ['Melee_Dualwield_Attack_Chop', 'Melee_Dualwield_Attack_Slice', 'Melee_Dualwield_Attack_Stab'], big: 'Melee_Dualwield_Attack_Slice' }
    };
    World.attackMoves = function (id) { return MELEE_MOVES[id] || null; };

    // The hero's attack after a right answer. Melee heroes step to the side of the foe as seen from the camera,
    // so the hit is never hidden behind them; ranged heroes (Mage, Ranger) attack from where they stand.
    World.knightStrike = async function (streak, outcome) {
      outcome = outcome || 'die';
      if (heroNow.hero.style === 'ranged') return rangedStrike(streak, outcome);
      var id = runId, big = streak >= 3;
      var sx = skelRoot.position.x, sz = skelRoot.position.z;
      var cx = camera.position.x - sx, cz = camera.position.z - sz, cl = Math.hypot(cx, cz) || 1;
      cx /= cl; cz /= cl;
      var px = -cz, pz = cx, kx0 = knightRoot.position.x - sx, kz0 = knightRoot.position.z - sz;
      if (px * kx0 + pz * kz0 < 0) { px = -px; pz = -pz; }
      var reach = (foe.dummy ? 1.15 : meet() * 0.95) * (heroNow.hero.id === 'barbarian' ? 1.1 : 1);
      var tx = sx + px * reach, tz = sz + pz * reach;
      World.lastStrike = { knight: { x: tx, z: tz }, foe: { x: sx, z: sz, h: foe.h }, cam: { x: camera.position.x, z: camera.position.z }, hero: heroNow.hero.id };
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
      var set = MELEE_MOVES[heroNow.hero.id] || MELEE_MOVES.knight;
      var move = big ? set.big : set.moves[Math.floor(Math.random() * set.moves.length)];
      var dur = knight.play(move, { loop: false, speed: 1.25 });
      var hitAt = Math.min(heroNow.hero.id === 'barbarian' ? 0.5 : 0.42, dur * 0.45);
      await wait(hitAt);
      if (id !== runId) return;
      Sound.hit(); if (heroNow.hero.fx === 'smash') Sound.boom();
      burst(sx, 1.2 * foe.h / 2.1, sz, outcome === 'stagger' ? 0xff9a3c : 0xffd34d);
      hitFx(null, foeChest(), big);
      foeHit(outcome);
      await wait(Math.max(0.35, dur - hitAt));
      if (id !== runId) return;
      // back to the guard spot
      knight.play('Running_A', { speed: 1.2 });
      var bz = knightRoot.position.z, bx = knightRoot.position.x;
      var jobs = [
        turnTo(knightRoot, faceYaw(bx, bz, 0, KNIGHT_Z), 0.16).then(function () {
          return tween(0.38, function (k) { knightRoot.position.z = lerp(bz, KNIGHT_Z, ease(k)); knightRoot.position.x = lerp(bx, 0, ease(k)); });
        }).then(function () { return turnTo(knightRoot, Math.PI, 0.18); })
      ];
      foeAfter(outcome, jobs);
      await Promise.all(jobs);
      if (id !== runId) return;
      foeDone(outcome);
    };
    async function rangedStrike(streak, outcome) {
      var id = runId, big = streak >= 3, kind = heroNow.hero.fx;
      var sx = skelRoot.position.x, sz = skelRoot.position.z, kx = knightRoot.position.x, kz = knightRoot.position.z;
      World.lastStrike = { knight: { x: kx, z: kz }, foe: { x: sx, z: sz, h: foe.h }, cam: { x: camera.position.x, z: camera.position.z }, hero: heroNow.hero.id, ranged: true };
      if (!foe.dummy) skel.play('Idle_A');
      await turnTo(knightRoot, faceYaw(kx, kz, sx, sz), 0.14);
      if (id !== runId) return;
      var dur, release;
      if (kind === 'magic') {
        dur = knight.play(big ? 'Ranged_Magic_Spellcasting' : 'Ranged_Magic_Shoot', { loop: false, speed: big ? 1.5 : 1.25 });
        release = Math.min(big ? 0.6 : 0.4, dur * 0.42);
        wandGlow(release);
      } else {
        dur = knight.play('Ranged_Bow_Draw', { loop: false, speed: 1.8 });
        release = Math.min(0.5, dur * 0.85);
      }
      await wait(release);
      if (id !== runId) return;
      if (kind === 'arrow') { knight.play('Ranged_Bow_Release', { loop: false, speed: 1.3, fade: 0.05 }); Sound.twang(); } else Sound.zap();
      var from = castPoint().clone(), to = foeChest();
      if (kind === 'arrow') from.y = Math.max(from.y, 1.1);
      await projectileFx(kind, from, to, big);
      if (big && kind === 'arrow' && id === runId) { // a streak sends a second arrow
        hitFx('arrow', to, false); Sound.twang();
        await projectileFx(kind, castPoint().clone(), to, big);
      }
      if (id !== runId) return;
      Sound.hit();
      burst(to.x, to.y, to.z, outcome === 'stagger' ? 0xff9a3c : (kind === 'magic' ? 0xc28cff : 0xffd34d));
      hitFx(kind, to, big);
      foeHit(outcome);
      await wait(0.45);
      if (id !== runId) return;
      var jobs = [turnTo(knightRoot, Math.PI, 0.2)];
      foeAfter(outcome, jobs);
      await Promise.all(jobs);
      if (id !== runId) return;
      foeDone(outcome);
    }
    World.fxCount = function () { return fxList.length; };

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
      if (!fatal) guard();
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
      var win = { mage: 'Ranged_Magic_Summon', ranger: 'Ranged_Bow_Release_Up', barbarian: 'Melee_2H_Attack_Spin', rogue: 'Melee_Dualwield_Attack_Chop' }[heroNow.hero.id];
      knight.play(win || 'Melee_1H_Attack_Jump_Chop', { speed: 0.8 });
      if (heroNow.hero.id === 'mage') { flashFx(new THREE.Vector3(0, 2.2, KNIGHT_Z), 0xb06cff, 1.4); bitsFx(new THREE.Vector3(0, 2.2, KNIGHT_Z), 0xd9b8ff, 16, 4); }
      burst(0, 2, KNIGHT_Z, 0xffd34d);
    };
    World.defeat = function () { /* knight already lying down from the last hit */ };

    var clock = 0;
    World.update = function (dt) {
      clock += dt;
      if (game.phase === 'question' && !foe.dummy) skelRoot.position.z = skelZ();
      knight.mixer.update(dt);
      updateFx(dt);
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
      if (mapMode) { placeMapCamera(mapDist); return; }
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

    // ---------- the kingdom map: a small 3D model of the whole kingdom
    // Six areas, one for each stage, joined by one road that ends at the throne. The Knight walks it.
    var MAP_PTS = [[-18.2, 10.1], [-6.0, 4.8], [6.0, 10.6], [18.2, 4.2], [8.1, -5.3], [-9.1, -6.7], [-20.2, -11.8]];
    var MAP_KNIGHT_SCALE = 2.2, ROAD_SAMPLES = 300;
    var mapGroup = new THREE.Group(); mapGroup.visible = false; scene.add(mapGroup);
    var mapMode = false, mapYaw = 0, mapPitch = 0.98, mapDist = 60, mapTarget = new THREE.Vector3(-0.4, 0, -0.8), mapTrailT = 0;
    var mapCurve = new THREE.CatmullRomCurve3(MAP_PTS.map(function (p) { return new THREE.Vector3(p[0], 0, p[1]); }), false, 'catmullrom', 0.5);
    var mapAreas = [];
    function mapProp(key, x, z, size, ry, fitWidth, parent) {
      if (!got[key]) return null;
      var o = got[key].scene.clone(true), bs = baseSize(key);
      o.scale.setScalar(fitWidth ? size / bs.w : size / bs.h);
      o.position.set(x, 0, z); o.rotation.y = ry || 0;
      shadows(o); (parent || mapGroup).add(o);
      return o;
    }
    // island in the sea
    var sea = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshLambertMaterial({ color: 0x3d8cc8 }));
    sea.rotation.x = -Math.PI / 2; sea.position.y = -0.9; mapGroup.add(sea);
    var cliff = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.06, 1, 72), new THREE.MeshLambertMaterial({ color: 0x9c7a4c }));
    cliff.scale.set(27.4, 1, 19.4); cliff.position.y = -0.55; mapGroup.add(cliff);
    var island = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.3, 72), new THREE.MeshLambertMaterial({ color: 0x5f9a45 }));
    island.scale.set(27, 1, 19); island.position.y = -0.15; island.receiveShadow = true; mapGroup.add(island);
    // the road: a ribbon along the curve; a gold ribbon on top shows how far the Knight has marched
    function ribbon(width, y, mat) {
      var pos = [], L = [], R = [], i;
      for (i = 0; i <= ROAD_SAMPLES; i++) {
        var t = i / ROAD_SAMPLES, p = mapCurve.getPoint(t), tg = mapCurve.getTangent(t);
        var sx = -tg.z * width / 2, sz = tg.x * width / 2;
        L.push([p.x + sx, y, p.z + sz]); R.push([p.x - sx, y, p.z - sz]);
      }
      for (i = 0; i < ROAD_SAMPLES; i++) {
        [L[i], L[i + 1], R[i], R[i], L[i + 1], R[i + 1]].forEach(function (v) { pos.push(v[0], v[1], v[2]); });
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      var m = new THREE.Mesh(g, mat); m.receiveShadow = true; mapGroup.add(m);
      return m;
    }
    ribbon(2.1, 0.04, new THREE.MeshLambertMaterial({ color: 0x9c7a45, side: THREE.DoubleSide }));
    var road = ribbon(1.6, 0.06, new THREE.MeshLambertMaterial({ color: 0xd2b47a, side: THREE.DoubleSide }));
    var trail = ribbon(0.75, 0.08, new THREE.MeshLambertMaterial({ color: 0xf2c94c, emissive: 0x4a3400, side: THREE.DoubleSide }));
    function setTrail(t) { mapTrailT = Math.max(0, Math.min(1, t)); trail.geometry.setDrawRange(0, Math.round(mapTrailT * ROAD_SAMPLES) * 6); }

    // each area: a patch of that stage's ground with some of its own scenery, kept clear of the road
    var AREA_PROPS = {
      forest: [['tree1', 3.4, 3.2], ['tree2', 3.8, 3.6], ['tree3', 3.0, 3.4], ['tree4', 3.4, 3.0], ['bush', 0.9, 2.4], ['rock', 1.1, 3.0], ['tree1', 2.8, 3.8], ['bush2', 0.8, 2.6]],
      village: [['home_a', 3.0, 3.4], ['windmill', 4.6, 3.6], ['home_b', 3.0, 3.4], ['well', 1.5, 2.4], ['tavern', 3.2, 3.6], ['market', 2.0, 2.8], ['tree1', 2.6, 4.0]],
      river: [['watermill', 3.0, 3.6], ['treeS', 2.8, 3.4], ['tree2', 3.0, 3.6], ['bush', 0.9, 2.6], ['rockS', 0.9, 2.8], ['treeS', 2.6, 3.8]],
      graveyard: [['destroyed', 2.4, 3.4], ['bare1', 3.0, 3.4], ['bare2', 3.0, 3.6], ['lantern', 0.8, 2.4], ['chunks', 0.8, 2.6], ['rock3', 1.0, 3.0], ['sk_shield', 0.6, 2.4]],
      castle: [['towerA', 4.4, 3.6], ['wall', 2.4, 3.4], ['corner', 2.4, 3.4], ['wallgate', 2.8, 3.6], ['bricks', 0.8, 2.4], ['rock2', 1.1, 3.0]],
      night: [['castle', 6.0, 4.6], ['towerB', 4.2, 3.4], ['towerB', 4.2, 3.4], ['flag', 2.0, 2.4], ['torch', 1.2, 2.2], ['bare2', 3.0, 3.8]]
    };
    function angleTo(a, b) { return Math.atan2(b[1] - a[1], b[0] - a[0]); }
    function angGap(a, b) { var d = Math.abs(a - b) % (Math.PI * 2); return d > Math.PI ? Math.PI * 2 - d : d; }
    W.STAGES.forEach(function (st, i) {
      var c = MAP_PTS[i], area = new THREE.Group(); area.position.set(c[0], 0, c[1]); mapGroup.add(area);
      var patch = new THREE.Mesh(new THREE.CircleGeometry(4.8, 40), new THREE.MeshLambertMaterial({ color: st.ground }));
      patch.rotation.x = -Math.PI / 2; patch.position.y = 0.02 + i * 0.002; patch.receiveShadow = true; area.add(patch);
      var roads = [];
      if (i > 0) roads.push(angleTo(c, MAP_PTS[i - 1]));
      roads.push(angleTo(c, MAP_PTS[i + 1]));
      var tangent = mapCurve.getTangent(i / (MAP_PTS.length - 1));
      if (st.water) { // the river crosses the road under a bridge
        var river = new THREE.Group(); river.rotation.y = -Math.atan2(tangent.z, tangent.x); area.add(river);
        var wg = new THREE.PlaneGeometry(2.6, 15); wg.rotateX(-Math.PI / 2);
        var water = new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ color: st.water.color })); water.position.y = 0.09; river.add(water);
        mapProp('bridge', 0, 0, 4.4, 0, true, river);
        roads.push(angleTo([0, 0], [-tangent.z, tangent.x]), angleTo([0, 0], [tangent.z, -tangent.x]));
      }
      var slots = [];
      for (var k = 0; k < 12; k++) {
        var a = k / 12 * Math.PI * 2 + 0.26;
        if (roads.every(function (r) { return angGap(a, r) > 0.62; })) slots.push(a);
      }
      // big things first, on the side away from the camera when we can
      slots.sort(function (a, b) { return Math.sin(a) - Math.sin(b); });
      AREA_PROPS[st.theme].forEach(function (p, j) {
        if (j >= slots.length) return;
        var a = slots[j];
        mapProp(p[0], Math.cos(a) * p[2], Math.sin(a) * p[2], p[1], a * 1.7 + j, false, area);
      });
      mapAreas.push(area);
    });
    // the throne at the end of the road
    var throne = new THREE.Group(), tp = MAP_PTS[MAP_PTS.length - 1]; throne.position.set(tp[0], 0, tp[1]); mapGroup.add(throne);
    var dais = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.1, 0.6, 24), new THREE.MeshLambertMaterial({ color: 0xbfb7a6 }));
    dais.position.y = 0.3; dais.castShadow = dais.receiveShadow = true; throne.add(dais);
    var bigCrown = crown.clone(true); bigCrown.scale.setScalar(4.2); bigCrown.position.set(0, 1.35, 0); throne.add(bigCrown);
    mapProp('flag', -2.4, -1.2, 2.4, 0, false, throne); mapProp('flag', 2.4, -1.2, 2.4, 0, false, throne);

    // The camera looks down on the island; on tall screens the island turns so the road runs up the screen.
    var mapCorners = [];
    MAP_PTS.forEach(function (p) { mapCorners.push(new THREE.Vector3(p[0], 0, p[1]), new THREE.Vector3(p[0], 5.2, p[1])); });
    var pv = new THREE.Vector3();
    function toScreen(v) { pv.copy(v).project(camera); return { x: (pv.x + 1) / 2 * innerWidth, y: (1 - pv.y) / 2 * innerHeight }; }
    function placeMapCamera(d) {
      camera.position.set(mapTarget.x + d * Math.cos(mapPitch) * Math.sin(mapYaw), mapTarget.y + d * Math.sin(mapPitch), mapTarget.z + d * Math.cos(mapPitch) * Math.cos(mapYaw));
      camera.lookAt(mapTarget); camera.updateMatrixWorld();
    }
    function mapFits(d) {
      placeMapCamera(d);
      var mx = Math.min(64, region.vw * 0.12), bottom = region.top + region.vh - 92, top = region.top + 6;
      return mapCorners.every(function (v, j) {
        var s = toScreen(v);
        if (s.x < mx || s.x > region.vw - mx) return false;
        return j % 2 ? s.y >= top : s.y <= bottom;
      });
    }
    function fitMapCamera() {
      // turn the island whichever way shows it biggest in the space between the bars
      var best = null;
      [region.vw < region.vh * 0.95 ? -Math.PI / 2 : 0, region.vw < region.vh * 0.95 ? 0 : -Math.PI / 2].forEach(function (yaw) {
        mapYaw = yaw;
        var lo = 8, hi = 400;
        for (var it = 0; it < 30; it++) { var mid = (lo + hi) / 2; if (mapFits(mid)) hi = mid; else lo = mid; }
        if (!best || hi < best.d * 0.97) best = { yaw: yaw, d: hi };
      });
      mapYaw = best.yaw; mapDist = best.d; placeMapCamera(mapDist);
      if (mapMode) faceCamera();
    }
    function faceCamera() { knightRoot.rotation.set(0, mapYaw, 0); }

    World.showMap = function (at, walked) {
      mapMode = true;
      stageGroups.forEach(function (g) { g.visible = false; });
      ground.visible = path.visible = ring.visible = false; mapGroup.visible = true;
      Object.keys(foes).forEach(function (k) { foes[k].root.visible = false; });
      scene.background.set(0x9fd0ea); scene.fog.color.set(0x9fd0ea); scene.fog.near = 120; scene.fog.far = 400;
      hemi.color.set(0xe3efff); hemi.groundColor.set(0x4a6a3a); hemi.intensity = 0.7;
      sun.color.set(0xffefd6); sun.intensity = 1.05; sun.position.set(-16, 36, 24); sun.target.position.set(0, 0, 0);
      sc.left = -32; sc.right = 32; sc.top = 32; sc.bottom = -32; sc.far = 120; sc.updateProjectionMatrix();
      knightRoot.scale.setScalar(MAP_KNIGHT_SCALE);
      setTrail(walked / (MAP_PTS.length - 1));
      World.mapPlace(at);
      fitMapCamera();
    };
    World.mapPlace = function (at) {
      var p = MAP_PTS[Math.max(0, Math.min(MAP_PTS.length - 1, at))];
      knightRoot.position.set(p[0], 0, p[1]); faceCamera();
      knight.play('Idle_A', { fade: 0 });
    };
    World.mapWalk = function (from, to, onStep) {
      var n = MAP_PTS.length - 1, t0 = from / n, t1 = to / n, base = mapTrailT;
      knight.play('Walking_A', { speed: 1.25 });
      return tween(2.4, function (k) {
        var t = t0 + (t1 - t0) * k, p = mapCurve.getPoint(t), tg = mapCurve.getTangent(t);
        knightRoot.position.set(p.x, 0, p.z);
        knightRoot.rotation.set(0, Math.atan2(tg.x, tg.z), 0);
        setTrail(Math.max(base, t));
        if (onStep) onStep(k);
      }).then(function () {
        if (!mapMode) return;
        faceCamera();
        knight.play('Idle_A');
      });
    };
    World.mapScreen = function (i) { var p = MAP_PTS[i]; return toScreen(pv.set(p[0], 0, p[1]).clone()); };
    World.mapKnightScreen = function () { return toScreen(pv.set(knightRoot.position.x, 0, knightRoot.position.z).clone()); };
    function leaveMap() {
      if (!mapMode) return;
      mapMode = false; mapGroup.visible = false;
      ground.visible = path.visible = ring.visible = true;
      sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.far = 60; sc.updateProjectionMatrix();
      sun.target.position.set(0, 0, -3);
      knightRoot.scale.setScalar(1);
    }

    // for the self-tests
    World.debug = {
      THREE: THREE, camera: camera, get knight() { return knightRoot; }, heroRecs: heroRecs, fx: { projectile: projectileFx, hit: hitFx, castPoint: castPoint, foeChest: foeChest }, get skeleton() { return skelRoot; }, foes: foes, stageGroups: stageGroups,
      props: function (i) { return stageProps[i === undefined ? World.stage : i]; },
      region: function () { return region; }, scene: scene, groundColor: function () { return groundMat.color.getHex(); },
      setApproach: function (k) { approach = k; skelRoot.position.z = skelZ(); },
      setFoe: setFoe, foeHeight: function () { return foe.h; }, crown: crown,
      held: function () { return { sword: knightRH && knightRH.children[0], shield: knightLH && knightLH.children[0], cape: capeMesh }; },
      heldModel: function (key) { return heldModels[key]; },
      mapGroup: mapGroup, mapAreas: mapAreas, road: road, mapMode: function () { return mapMode; }, mapTrail: function () { return mapTrailT; },
      mapYaw: function () { return mapYaw; }, knightAnim: function () { return knight.current ? knight.current.getClip().name : ''; }
    };

    World.ok = true;
    World.resize();
    World.reset();
    World.equip(progress.gear);
    World.setHero(progress.hero);
    World.setStage(0);
    World.snapCamera();
  };

  // ---------------------------------------------------------------- game + UI
  game = new KMA.Game({ relaxed: settings.relaxed });
  var answerBtns = Array.prototype.slice.call(document.querySelectorAll('.answer'));
  var continueResolver = null, chosenIndex = -1, pendingAsk = null;
  var mode = 'menu'; // menu, map, armoury, heroes, stage, tutorial

  var HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ff4d5e" stroke="#7a1020" stroke-width="1.5" d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.6 4.5c2.1 0 3.8 1.2 5.4 3.1 1.6-1.9 3.3-3.1 5.4-3.1 3.6 0 5.7 3.8 4.2 7.2C19.5 16.4 12 21 12 21z"/></svg>';
  var SCREENS = ['intro', 'mapScreen', 'armouryScreen', 'heroScreen', 'levelScreen', 'pauseScreen', 'endScreen', 'loading'];

  function show(id) { $(id).classList.remove('hidden'); }
  function hide(id) { $(id).classList.add('hidden'); }
  function visible(id) { return !$(id).classList.contains('hidden'); }
  function hideScreens() { SCREENS.forEach(hide); }
  function onMenu() { return visible('intro') || visible('mapScreen') || visible('armouryScreen'); }
  function heroName() { return (KMA.heroById(progress.hero) || KMA.HEROES[0]).name; }
  function starText(n) { var s = ''; for (var i = 0; i < 3; i++) s += i < n ? '★' : '☆'; return s; }

  // The part of the screen the top bar and question panel leave free for the 3D view.
  function freeRegion() {
    var w = window.innerWidth, h = window.innerHeight;
    var top = 0, vw = w, vh = h, panel = $('panel'), hud = $('hud');
    if (!hud.classList.contains('hidden')) top = Math.max(0, Math.min(h * 0.3, hud.getBoundingClientRect().bottom - 12));
    if (!$('mapScreen').classList.contains('hidden')) { // the 3D map fills the space between its top and bottom bars
      var tb = $('mapTop').getBoundingClientRect(), bb = $('mapBottom').getBoundingClientRect();
      if (bb.left > w * 0.4) return { vw: Math.max(200, Math.min(tb.left, bb.left) - 6), vh: h, top: 0, w: w, h: h }; // bars at the side
      top = tb.bottom;
      return { vw: w, vh: Math.max(120, bb.top - top), top: top, w: w, h: h };
    }
    var sideCard = document.querySelector('.screen.side:not(.hidden) .card');
    if (sideCard) { // keep the hero in the space beside or above the Armoury or hero card
      var ac = sideCard.getBoundingClientRect();
      if (ac.left > w * 0.4) return { vw: Math.max(200, ac.left - 8), vh: h, top: 0, w: w, h: h };
      return { vw: w, vh: Math.max(160, ac.top - 4), top: 0, w: w, h: h };
    }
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
  // A small 3D model of the kingdom: six areas joined by one road. The Knight stands at the stage he
  // last fought at, and after a stage is cleared he walks along the road to the next one.
  var mapAt = -1;          // where the Knight stands: a stage index, or 6 for the throne after the King
  var mapWalk = null;      // { from, to } set when a stage is won; the walk plays on the next map visit
  var mapWalking = false;

  function restingSpot() { return progress.bosses[KMA.LEVELS.length - 1] ? KMA.LEVELS.length : Math.min(progress.unlocked, KMA.LEVELS.length) - 1; }
  function walkedCount() { var w = 0; while (w < KMA.LEVELS.length && progress.bosses[w]) w++; return w; }

  function showMap() {
    resetRun();
    mode = 'map';
    game.phase = 'menu'; game.paused = false;
    World.reset();
    var st = Math.min(progress.unlocked, KMA.LEVELS.length) - 1;
    hideScreens(); hide('hud'); hide('camCtrls'); hidePanel();
    document.body.setAttribute('data-stage', W.STAGES[st].theme);
    if (mapAt < 0) mapAt = restingSpot();
    var walk = mapWalk; mapWalk = null;
    if (walk) mapAt = walk.from;
    mapWalking = false;
    show('mapScreen');
    renderMap();
    World.resize();
    var done = walkedCount();
    World.showMap(mapAt, walk && done <= walk.from + 1 ? walk.from : done);
    World.snapCamera();
    placePins();
    mapInfo(walk ? 'Stage clear! Your ' + heroName() + ' marches on…' : 'Tap a stage to fight. Clear it and your ' + heroName() + ' marches to the next one.');
    if (walk) walkKnight(walk.from, walk.to);
  }

  function mapInfo(t) { $('mapInfo').textContent = t; }

  function renderMap() {
    var n = KMA.LEVELS.length;
    $('mapStars').textContent = '★ ' + KMA.totalStars(progress) + ' / ' + n * 3 + ' stars';
    var list = $('mapList');
    list.innerHTML = '';
    list.classList.toggle('flat', !World.ok); pinKey = '';
    KMA.LEVELS.forEach(function (lv, i) {
      var open = KMA.stageOpen(progress, i), b = KMA.BOSSES[i];
      var btn = document.createElement('button');
      btn.className = 'stage-pin' + (open ? '' : ' locked') + (progress.bosses[i] ? ' cleared' : '');
      btn.setAttribute('data-stage', i);
      btn.setAttribute('data-theme', W.STAGES[i].theme);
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
  }

  // Stage markers sit just under each area of the 3D map, wherever the camera puts it.
  var PIN_DROP = 34;
  var pinKey = '';
  function placePins() {
    if (!World.ok) return;
    var list = $('mapList'), pins = list.children, key = innerWidth + 'x' + innerHeight;
    for (var i = 0; i < pins.length; i++) {
      var s = World.mapScreen(i); if (!s) continue;
      pins[i].style.left = Math.round(s.x) + 'px';
      pins[i].style.top = Math.round(s.y + PIN_DROP) + 'px';
      key += '|' + Math.round(s.x) + ',' + Math.round(s.y);
    }
    if (key !== pinKey) { pinKey = key; fitLabels(); }
  }
  // On small screens the names would bump into each other: show only the stars, or just the markers.
  function boxesClash(els) {
    var r = els.map(function (e) { return e.getBoundingClientRect(); });
    var bars = [$('mapTop').getBoundingClientRect(), $('mapBottom').getBoundingClientRect()];
    function hit(a, b) { return a.width > 0 && b.width > 0 && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top); }
    for (var i = 0; i < r.length; i++) {
      if (bars.some(function (b) { return hit(r[i], b); })) return true;
      if (r[i].width > 0 && (r[i].left < 0 || r[i].right > innerWidth || r[i].bottom > innerHeight)) return true;
      for (var j = i + 1; j < r.length; j++) if (hit(r[i], r[j])) return true;
    }
    return false;
  }
  function fitLabels() {
    var list = $('mapList'), pins = Array.prototype.slice.call(list.children);
    var els = pins.concat(pins.map(function (p) { return p.querySelector('.label'); }));
    var levels = ['', 'tight', 'tighter'];
    for (var l = 0; l < levels.length; l++) {
      list.classList.remove('tight', 'tighter');
      if (levels[l]) list.classList.add(levels[l]);
      if (!boxesClash(els)) return;
    }
  }

  async function walkKnight(from, to) {
    var id = runId, n = KMA.LEVELS.length;
    var destPin = to < n ? document.querySelector('.stage-pin[data-stage="' + to + '"]') : null;
    if (destPin) destPin.classList.add('waiting');
    await wait(0.5);
    if (id !== runId) return;
    mapWalking = true;
    await World.mapWalk(from, to);
    if (id !== runId) return;
    mapWalking = false;
    mapAt = to;
    if (destPin) { destPin.classList.remove('waiting'); destPin.classList.add('arrive'); }
    Sound.correct();
    mapInfo(to < n ? 'Your ' + heroName() + ' reached ' + KMA.LEVELS[to].name + '! Tap it to fight.' : 'Your ' + heroName() + ' sits on the throne. The kingdom is safe! 👑');
  }

  function showArmoury() {
    resetRun();
    mode = 'armoury';
    hideScreens();
    World.reset();
    renderArmoury();
    show('armouryScreen');
    World.resize();
    World.snapCamera();
  }
  function renderArmoury() {
    var list = $('armouryList'), names = { cape: 'Capes', shield: 'Shields', sword: 'Weapons' };
    list.innerHTML = '';
    var hero = KMA.heroById(progress.hero) || KMA.HEROES[0], knightOnly = hero.id !== 'knight';
    $('armouryTitle').textContent = 'Dress your ' + hero.name;
    KMA.SLOTS.forEach(function (slot) {
      var h = document.createElement('h3'); h.textContent = names[slot]; list.appendChild(h);
      // capes go on any hero who wears one; shields and weapons are the Knight's
      var note = slot === 'cape' ? (hero.id === 'barbarian' ? 'The Barbarian wears no cape. Capes show on the Knight.' : '') : (knightOnly ? 'Carried by the Knight' : '');
      if (note) { var p = document.createElement('p'); p.className = 'gear-note'; p.textContent = note; list.appendChild(p); }
      var row = document.createElement('div'); row.className = 'gear-row' + (World.ok ? ' pics' : ''); list.appendChild(row);
      KMA.GEAR.filter(function (g) { return g.slot === slot; }).forEach(function (g) {
        var earned = KMA.gearEarned(progress, g), on = progress.gear[slot] === g.id;
        var btn = document.createElement('button');
        btn.className = 'gear' + (earned ? '' : ' locked') + (on ? ' on' : '');
        btn.setAttribute('data-gear', g.id);
        var pic = World.ok ? World.gearPicture(g.id, progress.gear) : null;
        if (pic) btn.classList.add('pic');
        btn.innerHTML = (pic ? '<img class="gimg" alt="" src="' + pic + '">' : '') +
          (g.color && !pic ? '<span class="swatch" style="background:#' + ('00000' + g.color.toString(16)).slice(-6) + '"></span>' : '') +
          '<span class="gtext"><span class="gname">' + (earned ? '' : '🔒 ') + g.name + (on ? ' ✓' : '') + '</span><span class="how">' + g.how + '</span></span>';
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

  // ---------------------------------------------------------------- choosing a hero
  // Shown before the first adventure, and from the map. Tapping a hero swaps the 3D hero and shows the attack
  // on a training target, effect and all.
  var heroNext = null;
  function showHeroes(next) {
    resetRun();
    mode = 'heroes';
    heroNext = next || showMap;
    hideScreens();
    World.reset();
    World.setStage(0);
    World.setHero(progress.hero);
    World.showDummy();
    cam.reset(); cam.rotate(0.75, 0); // from the side, so the attack crosses the screen
    renderHeroes();
    show('heroScreen');
    World.resize();
    World.snapCamera();
  }
  function renderHeroes() {
    var list = $('heroList'), cur = KMA.heroById(progress.hero) || KMA.HEROES[0];
    list.innerHTML = '';
    KMA.HEROES.forEach(function (h) {
      var on = cur.id === h.id, pic = World.ok ? World.heroPicture(h.id) : null;
      var b = document.createElement('button');
      b.className = 'hero' + (on ? ' on' : '') + (pic ? ' pic' : '');
      b.setAttribute('data-hero', h.id);
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.innerHTML = (pic ? '<img class="himg" alt="" src="' + pic + '">' : '') +
        '<span class="hname">' + h.name + (on ? ' ✓' : '') + '</span><span class="hpower">' + h.power + '</span>';
      b.addEventListener('click', function () { pickHero(h.id); });
      list.appendChild(b);
    });
    $('heroInfo').innerHTML = '<b>' + cur.name + ':</b> ' + cur.blurb;
    $('btn-hero-go').textContent = (progress.heroChosen ? '✓ Play as the ' : '⚔ Start as the ') + cur.name;
  }
  function pickHero(id) {
    if (!KMA.heroById(id)) return;
    Sound.init(); Sound.click();
    resetRun();
    progress.hero = id; saveProgress();
    World.reset(); World.setHero(id); World.showDummy();
    renderHeroes();
    // show what the hero can do on the training target
    var rid = runId;
    wait(0.25).then(function () { if (rid === runId && mode === 'heroes') return World.knightStrike(1, 'wobble'); });
  }
  function chooseHero() {
    Sound.init(); Sound.click();
    progress.heroChosen = true; saveProgress();
    var next = heroNext || showMap; heroNext = null;
    next();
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
    var next = progress.tutorial ? showMap : startTutorial;
    if (!progress.heroChosen) showHeroes(next); else next();
  }
  function training() {
    Sound.init(); Sound.click();
    if (!progress.heroChosen) showHeroes(startTutorial); else startTutorial();
  }

  // ---------------------------------------------------------------- input
  answerBtns.forEach(function (b, i) { b.addEventListener('click', function () { onAnswer(i); }); });
  $('btn-continue').addEventListener('click', function () { Sound.click(); if (continueResolver) { var r = continueResolver; continueResolver = null; r(); } });
  $('btn-play').addEventListener('click', play);
  $('btn-help').addEventListener('click', training);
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
  $('btn-hero').addEventListener('click', function () { Sound.click(); showHeroes(showMap); });
  $('btn-hero-go').addEventListener('click', chooseHero);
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
  window.addEventListener('resize', function () { World.resize(); layoutCamCtrls(); if (visible('panel')) fitQuestion(); placeOverlays(); });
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
    if (mode === 'map') placePins();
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
    showMap: showMap, mapAt: function () { return mapAt; }, walkNext: function (from) { mapWalk = { from: from, to: from + 1 }; }, showArmoury: showArmoury, showHeroes: showHeroes, pickHero: pickHero, chooseHero: chooseHero, startTutorial: startTutorial, pause: pause, resume: resume,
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
