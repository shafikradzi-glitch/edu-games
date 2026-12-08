/* Knight Math Arena - the six stage environments and the camera rig.
   Plain data and maths only (no three.js), so selftest.js can check it without 3D. */
var KMA_WORLD = (function () {
  'use strict';

  // The fight happens on this strip: the Knight stands at z = KNIGHT_Z and skeletons walk in from SPAWN_Z.
  // No scenery is placed inside FIGHT_ZONE, so nothing can stand on the path.
  var KNIGHT_Z = 2.2, SPAWN_Z = -8.5;
  var FIGHT_ZONE = { xMin: -3.4, xMax: 3.4, zMin: -11.5, zMax: 5.5 };
  var CLEAR_RADIUS = 7.5; // scattered scenery keeps at least this far from the middle of the path

  // A prop: [assetKey, x, z, height, rotationY]. Height is in metres (the Knight is about 2 m tall).
  // "fitWidth" props use the 4th number as their width instead of their height.
  // "scatter" adds props in a ring around the arena, placed the same way every time.
  var STAGES = [
    {
      id: 1, theme: 'forest', title: 'Forest Gate', scene: 'A quiet forest at the edge of the kingdom.',
      sky: 0xa7cbe4, fog: [0xa7cbe4, 28, 75], ground: 0x6aa84f, path: 0xbfa46a, ring: 0xc9b07a,
      hemi: [0xe8f3ff, 0x56703e, 0.85], sun: [0xfff1dc, 1.25, [-6.4, 15.3, 11.1]],
      props: [
        ['target', -5, -11.5, 1.6, 0.3], ['barrel', 6, -10, 1.1], ['crate', 7.3, -8.6, 1.0, 0.4], ['rack', -6.2, -9.6, 1.3, 0.2],
        ['cloud', -14, -34, 5, 0], ['cloud', 16, -38, 4, 1]
      ],
      scatter: [
        { keys: ['tree1', 'tree2', 'tree3', 'tree4'], n: 26, r: [9, 24], h: [4.5, 7.5] },
        { keys: ['bush', 'bush2'], n: 16, r: [7.5, 18], h: [0.8, 1.4] },
        { keys: ['rock', 'rock2'], n: 6, r: [10, 20], h: [1.2, 2.4] },
        { keys: ['grass'], n: 22, r: [7.5, 16], h: [0.4, 0.7] }
      ]
    },
    {
      id: 2, theme: 'village', title: 'Village Square', scene: 'The skeletons have reached the village. Protect the houses!',
      sky: 0xbfd9ee, fog: [0xd6e4ee, 30, 80], ground: 0x7fae55, path: 0xc9ab73, ring: 0xd2bb86,
      hemi: [0xfff4e0, 0x6b7f45, 0.9], sun: [0xffe6c4, 1.3, [9, 14, 8]],
      props: [
        ['home_a', -10, -6, 5, 0.6], ['home_b', 10.5, -4, 5, -0.7], ['tavern', -11, 5, 6, 1.4], ['market', 11, 6, 4, -1.4],
        ['well', -6.5, -15, 3, 0], ['windmill', 13, -17, 9, -0.4], ['grain', -15, -16, 5, 0.3, 'fitWidth'],
        ['fence', -5, 1, 1.0, 1.57], ['fence', -5, -3, 1.0, 1.57], ['fence', 5, 1, 1.0, 1.57], ['fence', 5, -3, 1.0, 1.57],
        ['wheelbarrow', 5.6, -9, 1.0, 0.8], ['sack', -5.2, -8.5, 0.8, 0], ['sack', -5.6, -7.6, 0.7, 1], ['barrel', 6, 3.5, 1.1, 0],
        ['cloud', -12, -36, 5, 0], ['cloud', 18, -30, 4, 2]
      ],
      scatter: [
        { keys: ['treesM', 'tree1'], n: 14, r: [17, 26], h: [4, 6.5] },
        { keys: ['bush', 'bush2'], n: 10, r: [8, 16], h: [0.8, 1.2] }
      ]
    },
    {
      id: 3, theme: 'river', title: 'Old Bridge', scene: 'The skeletons cross the old bridge over the river.',
      sky: 0x9fd0ea, fog: [0xb5dcee, 30, 80], ground: 0x5f9f4c, path: 0xb39a68, ring: 0xbea676,
      hemi: [0xe5f6ff, 0x4f7a45, 0.9], sun: [0xfff3df, 1.2, [-8, 15, 6]],
      water: { z: -15, width: 7, color: 0x3d8fc6 },
      props: [
        ['bridge', 0, -15, 9, 1.5708, 'fitWidth'], ['watermill', -13, -11, 6, 0.6],
        ['lily', -5, -14, 0.6, 0], ['lily', 6, -16, 0.6, 1], ['lily', 10, -14.5, 0.6, 2], ['lily', -9, -16.5, 0.6, 0.5],
        ['wplant', -6.5, -12.2, 1.0, 0], ['wplant', 5.5, -12.3, 1.0, 1], ['wplant', 12, -12.5, 1.0, 2],
        ['crate', 7, -7, 1.0, 0.4], ['rockS', -6, -4, 1.0, 0], ['rockS', 8, 1, 1.2, 1]
      ],
      scatter: [
        { keys: ['treeS', 'tree2', 'tree3'], n: 20, r: [9, 25], h: [4, 7], avoidWater: true },
        { keys: ['bush', 'bush2', 'grass'], n: 18, r: [7.5, 15], h: [0.6, 1.2], avoidWater: true },
        { keys: ['rock2', 'rockS'], n: 6, r: [9, 18], h: [1, 2], avoidWater: true }
      ]
    },
    {
      id: 4, theme: 'graveyard', title: 'Bone Yard', scene: 'An old graveyard where the skeletons sleep. It is getting dark…',
      sky: 0x6d6a8f, fog: [0x5d5878, 18, 55], ground: 0x5d6b4a, path: 0x8a7e66, ring: 0x938670,
      hemi: [0xb9b3e0, 0x3c3a2e, 0.7], sun: [0xc9b8ff, 0.8, [-10, 12, -6]],
      props: [
        ['destroyed', -11, -12, 4, 0.5], ['destroyed', 12, 3, 4, 2.2],
        ['stonefence', -6, -6, 1.0, 1.57], ['stonefence', -6, -1, 1.0, 1.57], ['stonefence', 6, -6, 1.0, 1.57], ['stonefence', 6, -1, 1.0, 1.57],
        ['sk_shield', -5, -10, 1.0, 0.4], ['sk_axe', 5.2, -11, 1.0, 1.2], ['sk_arrow', 4.8, -3, 0.6, 0.3], ['sk_arrow', -5, 2, 0.6, 2],
        ['chunks', 7, -13, 1.0, 0], ['chunks', -8, 3, 1.0, 1], ['lantern', -4.4, 4.6, 0.8, 0], ['lantern', 4.4, 4.6, 0.8, 0]
      ],
      scatter: [
        { keys: ['bare1', 'bare2'], n: 18, r: [9, 24], h: [4, 6.5] },
        { keys: ['rock3', 'chunks'], n: 14, r: [7.5, 18], h: [0.8, 2] },
        { keys: ['sk_arrow', 'sk_shield'], n: 8, r: [7.5, 14], h: [0.5, 0.9] }
      ],
      lights: [{ x: -4.4, y: 1.2, z: 4.6, color: 0x9fd4ff, intensity: 1.2, dist: 8 }, { x: 4.4, y: 1.2, z: 4.6, color: 0x9fd4ff, intensity: 1.2, dist: 8 }]
    },
    {
      id: 5, theme: 'castle', title: 'Castle Ruins', scene: 'The broken walls of a castle, high in the mountains.',
      sky: 0xe7b98a, fog: [0xe0b08a, 26, 80], ground: 0x8f8a76, path: 0xa79a80, ring: 0xb4a78c,
      hemi: [0xffe3c4, 0x5d5648, 0.8], sun: [0xffc58f, 1.3, [12, 9, -6]],
      props: [
        ['wall', -9, -12, 4, 0.3], ['wallgate', 0, -17, 4.5, 0], ['wall', 9, -12, 4, -0.3], ['corner', -13, -4, 4, 1.2], ['corner', 13, -4, 4, -1.2],
        ['towerA', -15, -17, 8, 0.4], ['towerA', 15, -16, 7, -0.4], ['bricks', 6, -5, 1.2, 0.5], ['bricks', -6.5, -7, 1.2, 1.1],
        ['chunks', -5.5, 1, 1.0, 0], ['chunks', 6, 3, 1.0, 1], ['destroyed', 12, 8, 4, 1.8],
        ['mountain', -30, -40, 16, 0], ['mountainB', 8, -46, 20, 1], ['mountain', 34, -30, 14, 2], ['mountainB', -38, 6, 14, 0.5]
      ],
      scatter: [
        { keys: ['rock2', 'rock3', 'chunks'], n: 16, r: [8, 22], h: [1, 2.5] },
        { keys: ['bare2', 'treeS'], n: 8, r: [14, 26], h: [4, 6] }
      ]
    },
    {
      id: 6, theme: 'night', title: "Skeleton King's Hall", scene: 'The Skeleton King waits in his castle. This is the final battle!',
      sky: 0x1d1733, fog: [0x2a1d3d, 16, 60], ground: 0x3e3a4a, path: 0x6b5a4a, ring: 0x7a2f2f,
      hemi: [0x8c7bd1, 0x1b1622, 0.55], sun: [0x9f8cff, 0.55, [-6, 14, 8]],
      props: [
        ['castle', 0, -26, 14, 0], ['towerB', -14, -18, 9, 0.5], ['towerB', 14, -18, 9, -0.5],
        ['flag', -4.6, -12, 3, 0], ['flag', 4.6, -12, 3, 0],
        ['torch', -4.4, -6, 1.8, 0], ['torch', 4.4, -6, 1.8, 0], ['torch', -4.4, 1, 1.8, 0], ['torch', 4.4, 1, 1.8, 0],
        ['crate', -7, -10, 1.0, 0.5], ['barrel', 7.5, -9, 1.1, 2], ['sk_shield', -6, -2, 1.0, 0.4], ['wall', -10, 4, 4, 1.57], ['wall', 10, 4, 4, 1.57]
      ],
      scatter: [
        { keys: ['bare1', 'bare2'], n: 12, r: [12, 26], h: [4, 6] },
        { keys: ['rock3', 'chunks'], n: 10, r: [8, 18], h: [1, 2] }
      ],
      lights: [
        { x: -4.4, y: 2.0, z: -6, color: 0xff8a3d, intensity: 1.6, dist: 10, flicker: true },
        { x: 4.4, y: 2.0, z: -6, color: 0xff8a3d, intensity: 1.6, dist: 10, flicker: true },
        { x: -4.4, y: 2.0, z: 1, color: 0xff8a3d, intensity: 1.6, dist: 10, flicker: true },
        { x: 4.4, y: 2.0, z: 1, color: 0xff8a3d, intensity: 1.6, dist: 10, flicker: true }
      ]
    }
  ];

  function inFightZone(x, z, margin) {
    var m = margin || 0;
    return x > FIGHT_ZONE.xMin - m && x < FIGHT_ZONE.xMax + m && z > FIGHT_ZONE.zMin - m && z < FIGHT_ZONE.zMax + m;
  }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Every prop of a stage as {key, x, z, size, ry, fitWidth}. Same result every time.
  function layout(stage) {
    var out = stage.props.map(function (p) { return { key: p[0], x: p[1], z: p[2], size: p[3], ry: p[4] || 0, fitWidth: p[5] === 'fitWidth' }; });
    var rng = mulberry32(stage.id * 7919);
    var centreZ = (KNIGHT_Z + SPAWN_Z) / 2;
    (stage.scatter || []).forEach(function (s) {
      var placed = 0, tries = 0;
      while (placed < s.n && tries++ < s.n * 40) {
        var ang = rng() * Math.PI * 2, rad = s.r[0] + rng() * (s.r[1] - s.r[0]);
        var x = Math.sin(ang) * rad, z = centreZ + Math.cos(ang) * rad;
        if (inFightZone(x, z, 2.5)) continue;
        if (Math.hypot(x, z - centreZ) < CLEAR_RADIUS) continue;
        if (s.avoidWater && stage.water && Math.abs(z - stage.water.z) < stage.water.width / 2 + 1.5) continue;
        out.push({ key: s.keys[Math.floor(rng() * s.keys.length)], x: x, z: z, size: s.h[0] + rng() * (s.h[1] - s.h[0]), ry: rng() * Math.PI * 2, fitWidth: false });
        placed++;
      }
    });
    return out;
  }

  // ---------------------------------------------------------------- camera rig
  // The camera circles the fighters. yaw = angle around them, pitch = how high, zoom = 1 is "both fighters fit".
  var CAM = { yaw: 0.31, pitch: 0.5, zoom: 1, pitchMin: 0.16, pitchMax: 1.3, zoomMin: 0.7, zoomMax: 1.8, minDist: 5, maxDist: 34 };

  function CameraRig() { this.reset(); }
  CameraRig.prototype.reset = function () { this.yaw = CAM.yaw; this.pitch = CAM.pitch; this.zoom = CAM.zoom; return this; };
  CameraRig.prototype.rotate = function (dYaw, dPitch) {
    var y = this.yaw + (dYaw || 0), twoPi = Math.PI * 2;
    this.yaw = ((y % twoPi) + twoPi) % twoPi;
    this.pitch = Math.max(CAM.pitchMin, Math.min(CAM.pitchMax, this.pitch + (dPitch || 0)));
  };
  CameraRig.prototype.zoomBy = function (f) { this.zoom = Math.max(CAM.zoomMin, Math.min(CAM.zoomMax, this.zoom * f)); };
  CameraRig.prototype.isDefault = function () {
    return Math.abs(this.yaw - CAM.yaw) < 1e-9 && Math.abs(this.pitch - CAM.pitch) < 1e-9 && Math.abs(this.zoom - CAM.zoom) < 1e-9;
  };

  // Where to look and how far back to stand so both fighters fit, whichever way the camera faces:
  // fit a sphere around both of them inside the narrower of the two view angles.
  // A foe can be taller than the Knight (bosses): give it an "h" (height in metres, normal is 2.1).
  CameraRig.frame = function (knight, skeleton, aspect, fovDeg) {
    var a = knight, b = skeleton || { x: knight.x, z: knight.z - 4 };
    var h = Math.max(2.1, (skeleton && skeleton.h) || 2.1);
    var half = Math.hypot(a.x - b.x, a.z - b.z) / 2;
    var radius = Math.sqrt(half * half + Math.pow(h / 2 + 0.25, 2)) + 0.9;
    var vf = fovDeg * Math.PI / 180;
    var hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
    var dist = radius / Math.sin(Math.min(vf, hf) / 2);
    return { target: { x: (a.x + b.x) / 2, y: h / 2 - 0.05, z: (a.z + b.z) / 2 }, dist: dist, radius: radius };
  };
  CameraRig.prototype.position = function (target, dist) {
    var d = Math.max(CAM.minDist, Math.min(CAM.maxDist, dist * this.zoom));
    return {
      x: target.x + d * Math.cos(this.pitch) * Math.sin(this.yaw),
      y: target.y + d * Math.sin(this.pitch),
      z: target.z + d * Math.cos(this.pitch) * Math.cos(this.yaw)
    };
  };

  return {
    STAGES: STAGES, KNIGHT_Z: KNIGHT_Z, SPAWN_Z: SPAWN_Z, FIGHT_ZONE: FIGHT_ZONE, CLEAR_RADIUS: CLEAR_RADIUS,
    CAM: CAM, CameraRig: CameraRig, layout: layout, inFightZone: inFightZone
  };
})();
