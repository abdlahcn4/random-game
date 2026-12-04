// ============================================================
// rig.js — procedural humanoid/creature rigs + animation system.
// All characters are built from stylized primitives and animated
// procedurally (no skeletal assets). Used by player, enemies, NPCs.
// ============================================================
import * as THREE from 'three';
import { clamp, lerp, damp, dampAngle, rand, TAU, easeOutCubic, easeInCubic } from './util.js';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color, roughness: opts.rough ?? .82, metalness: opts.metal ?? .05,
    flatShading: opts.flat ?? true, emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1, transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1, side: opts.side ?? THREE.FrontSide,
  });
}

function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z); mesh.castShadow = true; return mesh;
}
function cyl(rt, rb, h, seg, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z); mesh.castShadow = true; return mesh;
}
function sphere(r, m, x = 0, y = 0, z = 0, seg = 8) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), m);
  mesh.position.set(x, y, z); mesh.castShadow = true; return mesh;
}

// ============================================================
// Pose definition: bone -> [rx, ry, rz] (Euler radians)
// ============================================================
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
const P = (o) => o; // identity helper for readability

const POSE_IDLE = P({
  hips: [0, 0, 0], spine: [.03, 0, 0], chest: [.02, 0, 0], neck: [0, 0, 0], head: [0, 0, 0],
  shoulderL: [.1, 0, .14], shoulderR: [.1, 0, -.14], elbowL: [-.25, 0, 0], elbowR: [-.25, 0, 0],
  thighL: [0, 0, .03], thighR: [0, 0, -.03], shinL: [.06, 0, 0], shinR: [.06, 0, 0], footL: [-.05, 0, 0], footR: [-.05, 0, 0],
});
const POSE_COMBAT = P({
  hips: [0, .25, 0], spine: [.06, .1, 0], chest: [.05, .18, 0], neck: [0, -.2, 0], head: [-.04, -.15, 0],
  shoulderL: [.35, .25, .5], shoulderR: [.5, -.3, -.45], elbowL: [-1.1, 0, 0], elbowR: [-1.5, 0, 0],
  thighL: [.15, 0, .12], thighR: [-.2, 0, -.12], shinL: [.2, 0, 0], shinR: [.35, 0, 0], footL: [-.15, 0, 0], footR: [.1, 0, 0],
});
const POSE_BLOCK = P({
  hips: [0, .3, 0], spine: [.05, .12, 0], chest: [.04, .2, 0], neck: [0, -.25, 0], head: [0, -.2, 0],
  shoulderL: [.2, .3, .9], shoulderR: [.6, -.5, -.6], elbowL: [-2.0, .3, 0], elbowR: [-1.9, -.3, 0],
  thighL: [.2, 0, .15], thighR: [-.25, 0, -.15], shinL: [.25, 0, 0], shinR: [.4, 0, 0], footL: [-.2, 0, 0], footR: [.15, 0, 0],
});
const POSE_CAST = P({
  hips: [0, 0, 0], spine: [-.08, 0, 0], chest: [-.06, 0, 0], neck: [.1, 0, 0], head: [.12, 0, 0],
  shoulderL: [-.4, 0, .8], shoulderR: [-.4, 0, -.8], elbowL: [-.7, 0, 0], elbowR: [-.7, 0, 0],
  thighL: [.05, 0, .06], thighR: [.05, 0, -.06], shinL: [.1, 0, 0], shinR: [.1, 0, 0], footL: [0, 0, 0], footR: [0, 0, 0],
});
const POSE_HIT = P({
  hips: [-.15, 0, 0], spine: [-.2, .1, 0], chest: [-.12, .05, 0], neck: [.2, 0, 0], head: [.3, 0, 0],
  shoulderL: [.5, 0, .6], shoulderR: [.5, 0, -.6], elbowL: [-.8, 0, 0], elbowR: [-.8, 0, 0],
  thighL: [.2, 0, .05], thighR: [-.1, 0, -.05], shinL: [.3, 0, 0], shinR: [.15, 0, 0], footL: [-.2, 0, 0], footR: [-.1, 0, 0],
});
const POSE_STAGGER = P({
  hips: [.1, .3, 0], spine: [.3, .15, .1], chest: [.2, .1, .05], neck: [.25, -.3, 0], head: [.35, -.2, .1],
  shoulderL: [.8, .3, .8], shoulderR: [.7, -.3, -.9], elbowL: [-.4, 0, .3], elbowR: [-.5, 0, -.3],
  thighL: [.35, 0, .1], thighR: [-.35, 0, -.1], shinL: [.5, 0, 0], shinR: [.2, 0, 0], footL: [-.3, 0, 0], footR: [.3, 0, 0],
});
const POSE_BOW = P({
  hips: [0, 0, 0], spine: [.5, 0, 0], chest: [.25, 0, 0], neck: [.3, 0, 0], head: [.25, 0, 0],
  shoulderL: [.15, 0, .1], shoulderR: [.15, 0, -.1], elbowL: [-.2, 0, 0], elbowR: [-.2, 0, 0],
  thighL: [0, 0, .02], thighR: [0, 0, -.02], shinL: [.02, 0, 0], shinR: [.02, 0, 0], footL: [0, 0, 0], footR: [0, 0, 0],
});
const POSE_ROLL = P({
  hips: [.4, 0, 0], spine: [.6, 0, 0], chest: [.4, 0, 0], neck: [.5, 0, 0], head: [.6, 0, 0],
  shoulderL: [-1.2, 0, .3], shoulderR: [-1.2, 0, -.3], elbowL: [-2.2, 0, 0], elbowR: [-2.2, 0, 0],
  thighL: [-1.6, 0, 0], thighR: [-1.6, 0, 0], shinL: [2.4, 0, 0], shinR: [2.4, 0, 0], footL: [.5, 0, 0], footR: [.5, 0, 0],
});
const POSE_JUMP = P({
  hips: [0, 0, 0], spine: [.05, 0, 0], chest: [.05, 0, 0], neck: [0, 0, 0], head: [-.1, 0, 0],
  shoulderL: [.3, 0, .7], shoulderR: [.3, 0, -.7], elbowL: [-.6, 0, 0], elbowR: [-.6, 0, 0],
  thighL: [-.9, 0, .1], thighR: [-.5, 0, -.1], shinL: [1.4, 0, 0], shinR: [.9, 0, 0], footL: [-.4, 0, 0], footR: [-.3, 0, 0],
});
const POSE_SWIM = P({
  hips: [-.9, 0, 0], spine: [-.2, .3, 0], chest: [-.1, .2, 0], neck: [.4, 0, 0], head: [.3, -.2, 0],
  shoulderL: [-2.2, 0, .6], shoulderR: [-1.2, 0, -.6], elbowL: [-.5, 0, 0], elbowR: [-1.2, 0, 0],
  thighL: [.3, 0, .1], thighR: [-.3, 0, -.1], shinL: [.6, 0, 0], shinR: [.2, 0, 0], footL: [0, 0, 0], footR: [0, 0, 0],
});

// one-shot attack tracks: t in [0,1] -> partial pose
function attackTrack(kind) {
  // returns {dur, fn(t, out)} writing into `out` pose object
  return {
    slashDown: { dur: .62, fn: (t, o) => {
      const a = t < .38 ? easeInCubic(t / .38) : 1; // anticipation up
      const s = t < .38 ? 0 : easeOutCubic(Math.min(1, (t - .38) / .16)); // strike
      const f = clamp((t - .55) / .45, 0, 1); // recovery
      mix(o, POSE_COMBAT, 1 - f * .4);
      o.shoulderR[0] = lerp(-2.6, 1.4, s) * (1 - f) + lerp(1.4, .5, f) * f;
      o.shoulderR[1] = lerp(.4, -.2, s);
      o.elbowR[0] = lerp(-.4, -1.1, s) + f * -.3;
      o.chest[1] = lerp(.5, -.55, s) * (1 - f * .5);
      o.hips[1] = lerp(.35, -.35, s);
      o.spine[0] = lerp(-.25, .3, s);
      o.head[0] = lerp(-.2, .25, s);
      o.thighL[0] = lerp(.1, .55, s); o.shinL[0] = lerp(.2, .1, s);
      o.thighR[0] = lerp(-.2, -.7, s); o.shinR[0] = lerp(.4, .9, s);
      o.shoulderL[0] = lerp(.3, -.5, s); o.elbowL[0] = lerp(-1.2, -.4, s);
      void a;
    }},
    slashSide: { dur: .55, fn: (t, o) => {
      const s = t < .35 ? 0 : easeOutCubic(Math.min(1, (t - .35) / .18));
      const f = clamp((t - .55) / .45, 0, 1);
      mix(o, POSE_COMBAT, 1 - f * .5);
      o.shoulderR[0] = lerp(.2, 1.5, s) * (1 - f) + .5 * f;
      o.shoulderR[2] = lerp(-1.6, .3, s);
      o.elbowR[0] = lerp(-1.8, -.2, s);
      o.chest[1] = lerp(.8, -.9, s) * (1 - f * .4);
      o.hips[1] = lerp(.5, -.6, s);
      o.spine[2] = lerp(0, .25, s) * (1 - f);
      o.thighL[0] = lerp(.2, .4, s);
      o.shoulderL[0] = lerp(.4, -1.2, s); o.elbowL[0] = lerp(-1, -1.4, s);
    }},
    thrust: { dur: .6, fn: (t, o) => {
      const w = t < .4 ? easeInCubic(t / .4) : 0; // withdraw
      const s = t < .4 ? 0 : easeOutCubic(Math.min(1, (t - .4) / .12));
      const f = clamp((t - .55) / .45, 0, 1);
      mix(o, POSE_COMBAT, 1 - f * .5);
      const ext = w > 0 ? -w : s; // negative = pulled back, positive = extended
      o.shoulderR[0] = lerp(-.2, 1.55, Math.max(0, ext)) * (1 - f);
      o.elbowR[0] = lerp(-1.4, -.05, Math.max(0, ext)) - Math.max(0, -ext) * -.9;
      o.chest[1] = lerp(.45, -.15, Math.max(0, ext)) * (1 - f * .5);
      o.hips[1] = lerp(.3, -.1, Math.max(0, ext));
      o.spine[0] = lerp(-.1, .18, Math.max(0, ext));
      o.thighR[0] = lerp(-.2, -.55, Math.max(0, ext)); o.shinR[0] = lerp(.4, .75, Math.max(0, ext));
      o.thighL[0] = lerp(.15, .45, Math.max(0, ext));
      void s;
    }},
    smash: { dur: .9, fn: (t, o) => {
      const s = t < .55 ? easeInCubic(t / .55) * -.9 : 0;
      const h = t < .55 ? 0 : easeOutCubic(Math.min(1, (t - .55) / .15));
      const f = clamp((t - .72) / .28, 0, 1);
      mix(o, POSE_COMBAT, .6 - f * .3);
      o.shoulderR[0] = lerp(-2.9, 1.2, h) + s;
      o.shoulderR[2] = -.3;
      o.elbowR[0] = lerp(-.6, -.15, h) + s * .5;
      o.spine[0] = lerp(-.4, .55, h) + s * .5;
      o.chest[1] = lerp(.3, 0, h);
      o.hips[1] = lerp(.2, 0, h);
      o.head[0] = lerp(-.35, .4, h);
      o.thighL[0] = lerp(.15, .7, h); o.shinL[0] = lerp(.15, .3, h);
      o.thighR[0] = lerp(-.15, -.5, h); o.shinR[0] = lerp(.3, .8, h);
      o.shoulderL[0] = lerp(.2, .9, h); o.elbowL[0] = lerp(-1.4, -.9, h);
      void f;
    }},
    spin: { dur: .8, fn: (t, o) => {
      mix(o, POSE_COMBAT, 1);
      o.shoulderR[2] = -1.35; o.shoulderR[0] = 1.2; o.elbowR[0] = -.1;
      o.shoulderL[2] = 1.35; o.shoulderL[0] = 1.2; o.elbowL[0] = -.1;
      o.chest[0] = .15; o.spine[0] = .1; o.head[0] = -.1;
      void t;
    }},
    overhead: { dur: .75, fn: (t, o) => {
      const w = t < .45 ? easeInCubic(t / .45) : 0;
      const s = t < .45 ? 0 : easeOutCubic(Math.min(1, (t - .45) / .14));
      const f = clamp((t - .62) / .38, 0, 1);
      mix(o, POSE_COMBAT, 1 - f * .4);
      o.shoulderR[0] = lerp(-2.8, 1.3, s) - w * 2.4;
      o.elbowR[0] = lerp(-1.9, -.1, Math.max(s, w * .5));
      o.spine[0] = lerp(-.3, .35, s) - w * .3;
      o.chest[1] = lerp(.35, -.2, s);
      o.head[0] = lerp(-.3, .3, s);
      o.thighL[0] = lerp(.1, .5, s); o.shinL[0] = lerp(.2, .15, s);
      o.thighR[0] = lerp(-.1, -.4, s); o.shinR[0] = lerp(.3, .6, s);
    }},
  }[kind] || null;
}

function mix(out, base, w) {
  for (const b of BONES) {
    const bp = base[b]; if (!bp) continue;
    const op = out[b] || (out[b] = [0, 0, 0]);
    op[0] = lerp(op[0], bp[0], w); op[1] = lerp(op[1], bp[1], w); op[2] = lerp(op[2], bp[2], w);
  }
}
function copyPose(dst, src, w = 1) {
  for (const b of BONES) {
    const sp = src[b]; if (!sp) continue;
    const dp = dst[b] || (dst[b] = [0, 0, 0]);
    dp[0] = lerp(dp[0], sp[0], w); dp[1] = lerp(dp[1], sp[1], w); dp[2] = lerp(dp[2], sp[2], w);
  }
}

// ============================================================
// Weapons
// ============================================================
export function makeWeapon(type, opts = {}) {
  const g = new THREE.Group();
  const steel = mat(opts.steel ?? 0xd8dce2, { rough: .25, metal: .85, flat: false });
  const dark = mat(0x1a1614, { rough: .6 });
  const wrap = mat(opts.wrap ?? 0x5a1810, { rough: .9 });
  const gold = mat(0xd4a94e, { rough: .3, metal: .7 });
  let bladeTip = null, bladeMesh = null, length = 1;

  const mkKatana = (len, curve) => {
    const grip = cyl(.028, .032, len * .3, 6, wrap);
    grip.position.y = len * .15;
    const tsuba = cyl(.07, .07, .02, 8, gold); tsuba.position.y = len * .31;
    // curved blade: several segments
    const segs = 5; const blade = new THREE.Group();
    for (let i = 0; i < segs; i++) {
      const t = i / segs;
      const s = box(.016, len * .62 / segs + .01, .05 - t * .012, steel, 0, len * .32 + len * .62 * (t + .5 / segs), 0);
      s.rotation.z = curve * t * t * .5;
      s.position.x = curve * len * .62 * t * t * .35;
      blade.add(s);
    }
    bladeMesh = blade.children[0];
    bladeTip = new THREE.Object3D(); bladeTip.position.set(curve * len * .25, len * .95, 0);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(.02, .09, 4), steel);
    tip.position.copy(bladeTip.position); tip.rotation.z = curve * .3;
    blade.add(tip);
    g.add(grip, tsuba, blade, bladeTip);
    length = len;
  };

  switch (type) {
    case 'katana': mkKatana(opts.len || 1.05, .12); break;
    case 'dual': mkKatana(opts.len || .72, .08); break;
    case 'odachi': mkKatana(opts.len || 1.5, .1); break;
    case 'spear': {
      const shaft = cyl(.022, .026, 2.2, 6, mat(0x4a3524, { rough: .8 }));
      shaft.position.y = 1.1;
      const tipMesh = new THREE.Mesh(new THREE.ConeGeometry(.045, .3, 6), steel);
      tipMesh.position.y = 2.32;
      const ring = cyl(.03, .03, .04, 6, gold); ring.position.y = 2.16;
      bladeTip = new THREE.Object3D(); bladeTip.position.y = 2.45;
      bladeMesh = tipMesh;
      g.add(shaft, tipMesh, ring, bladeTip);
      length = 2.3;
      break;
    }
    case 'club': {
      const shaft = cyl(.035, .05, 1.1, 7, dark); shaft.position.y = .55;
      const head = cyl(.13, .1, .55, 8, mat(0x3a3a3a, { metal: .5, rough: .4 })); head.position.y = 1.3;
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(.025, .1, 4), steel);
        spike.position.set(Math.cos(a) * .12, 1.35, Math.sin(a) * .12);
        spike.rotation.z = -Math.cos(a) * Math.PI / 2; spike.rotation.x = Math.sin(a) * Math.PI / 2;
        g.add(spike);
      }
      bladeTip = new THREE.Object3D(); bladeTip.position.y = 1.6;
      bladeMesh = head;
      g.add(shaft, head, bladeTip);
      length = 1.6;
      break;
    }
    case 'fists': length = .3; break;
    default: mkKatana(.9, .1);
  }
  g.userData = { bladeTip, bladeMesh, length, type };
  return g;
}

// ============================================================
// Character builds
// ============================================================
function skinParts(o) {
  return {
    skin: mat(o.skin ?? 0xc99a6a, { rough: .75 }),
    hair: mat(o.hairColor ?? 0x181210, { rough: .9 }),
    armor: mat(o.armor ?? 0x2c3a4a, { rough: .55, metal: .25 }),
    trim: mat(o.trim ?? 0xc8321e, { rough: .6 }),
    cloth: mat(o.cloth ?? 0x33405a, { rough: .9 }),
    gold: mat(0xd4a94e, { rough: .3, metal: .7 }),
  };
}

export class Rig {
  constructor(build, opts = {}) {
    this.build = build;
    this.opts = opts;
    this.scale = opts.scale || 1;
    this.root = new THREE.Group();          // world placement (position + yaw)
    this.pivot = new THREE.Group();         // inner body (roll/death rotations)
    this.root.add(this.pivot);
    this.bones = {};
    this.weaponMeshes = { R: null, L: null };
    this.currentWeapon = null;
    this.move = { speed: 0, maxSpeed: 1, moving: false, grounded: true, swim: false };
    this.mode = 'locomotion';
    this.oneshot = null;
    this.special = null; // 'block','cast','parry','bow','idleCombat'
    this.pose = {}; for (const b of BONES) this.pose[b] = [0, 0, 0];
    this.target = {}; for (const b of BONES) this.target[b] = [0, 0, 0];
    this.time = rand(0, 10);
    this.breathe = rand(0, TAU);
    this.deathT = 0;
    this.dissolveMats = [];
    this._track = attackTrack('slashDown');
    this._build();
  }

  _build() {
    const o = this.opts, s = this.scale;
    const M = skinParts(o);
    this.mats = M;
    this.dissolveMats = Object.values(M);
    const p = this.pivot;

    if (this.build === 'wolf') { this._buildWolf(M); return; }
    if (this.build === 'golem') { this._buildGolem(M); return; }

    // humanoid base (human/skeleton/oni/spirit variants share skeleton)
    const bulky = this.build === 'oni';
    const skinny = this.build === 'skeleton';
    const floaty = this.build === 'spirit';
    const w = bulky ? 1.7 : skinny ? .75 : 1;
    const hipY = floaty ? 1.0 : .95;

    const hips = new THREE.Group(); hips.position.y = hipY * s; p.add(hips);
    this.bones.hips = hips;
    // pelvis / robe skirt
    const pelvis = box(.42 * w * s, .22 * s, .26 * w * s, M.cloth, 0, 0, 0);
    hips.add(pelvis);
    if (!skinny && !floaty) {
      const skirt = cyl(.3 * w * s, .42 * w * s, .5 * s, 7, M.cloth, 0, -.3 * s, 0);
      hips.add(skirt);
    }

    const spine = new THREE.Group(); spine.position.y = .12 * s; hips.add(spine);
    this.bones.spine = spine;
    const chest = new THREE.Group(); chest.position.y = .2 * s; spine.add(chest);
    this.bones.chest = chest;
    // torso
    const torso = box(.4 * w * s, .46 * s, .24 * w * s, M.armor, 0, .16 * s, 0);
    chest.add(torso);
    const sash = box(.42 * w * s, .07 * s, .26 * w * s, M.trim, 0, -.04 * s, 0);
    chest.add(sash);
    if (bulky) {
      // oni shoulder plates + belly
      const belly = sphere(.34 * s, M.skin, 0, .02 * s, .04 * s); belly.scale.set(1.2, .9, 1); chest.add(belly);
      for (const sd of [-1, 1]) {
        const plate = box(.24 * s, .12 * s, .3 * s, M.armor, sd * .3 * s, .36 * s, 0);
        plate.rotation.z = sd * .3; chest.add(plate);
      }
    }
    if (skinny) { // ribs
      for (let i = 0; i < 3; i++) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(.14 * s, .018 * s, 4, 10, Math.PI * 1.4), M.bone);
        rib.position.set(0, .26 * s - i * .11 * s, .02 * s); rib.rotation.x = Math.PI / 2;
        chest.add(rib);
      }
      chest.remove(torso);
      chest.add(box(.1 * s, .4 * s, .08 * s, M.bone, 0, .14 * s, 0)); // spine visible
    }

    // neck + head
    const neck = new THREE.Group(); neck.position.y = .4 * s; chest.add(neck);
    this.bones.neck = neck;
    const head = new THREE.Group(); head.position.y = .1 * s; neck.add(head);
    this.bones.head = head;
    const hs = (bulky ? 1.25 : skinny ? .9 : 1) * s;
    const skull = box(.2 * hs, .24 * hs, .21 * hs, skinny ? M.bone : M.skin, 0, .12 * hs, 0);
    head.add(skull);
    if (skinny) {
      const jaw = box(.14 * hs, .06 * hs, .16 * hs, M.bone, 0, .01 * hs, .02 * hs); head.add(jaw);
      const glowMat = mat(o.glow ?? 0x9955ff, { emissive: o.glow ?? 0x9955ff, emissiveIntensity: 2.2, rough: .3 });
      for (const sd of [-1, 1]) { const e = sphere(.028 * hs, glowMat, sd * .05 * hs, .14 * hs, .1 * hs, 6); head.add(e); }
    } else {
      // hair
      if (o.hair !== false && o.hairStyle !== 'bald') {
        const hairMat = M.hair;
        const hair = box(.22 * hs, .1 * hs, .23 * hs, hairMat, 0, .26 * hs, -.01 * hs);
        head.add(hair);
        if (o.hairStyle === 'topknot') {
          const knot = sphere(.05 * hs, hairMat, 0, .34 * hs, -.02 * hs, 6); head.add(knot);
        } else if (o.hairStyle === 'long') {
          const long = box(.2 * hs, .3 * hs, .08 * hs, hairMat, 0, .06 * hs, -.13 * hs); head.add(long);
        } else if (o.hairStyle === 'ponytail') {
          const tail = box(.06 * hs, .26 * hs, .06 * hs, hairMat, 0, .12 * hs, -.16 * hs); tail.rotation.x = .4; head.add(tail);
        }
      }
      if (o.face === 'mask') { // fox mask
        const mask = box(.19 * hs, .2 * hs, .04 * hs, mat(0xf0e8d8, { rough: .5 }), 0, .12 * hs, .11 * hs);
        head.add(mask);
        const earL = new THREE.Mesh(new THREE.ConeGeometry(.05 * hs, .12 * hs, 4), mat(0xf0e8d8));
        earL.position.set(-.07 * hs, .28 * hs, .08 * hs); earL.rotation.z = .3; head.add(earL);
        const earR = earL.clone(); earR.position.x = .07 * hs; earR.rotation.z = -.3; head.add(earR);
        const mark = box(.05 * hs, .05 * hs, .01 * hs, M.trim, 0, .14 * hs, .135 * hs); head.add(mark);
      } else if (o.face === 'scar') {
        const scar = box(.015 * hs, .12 * hs, .01 * hs, mat(0x8a4030), .05 * hs, .14 * hs, .11 * hs); head.add(scar);
      }
      // eyes
      const eyeM = mat(0x120e0a, { rough: .3 });
      for (const sd of [-1, 1]) { const e = box(.03 * hs, .02 * hs, .01 * hs, eyeM, sd * .045 * hs, .13 * hs, .107 * hs); head.add(e); }
    }
    if (o.aura) {
      const auraMat = new THREE.MeshBasicMaterial({ color: o.aura, transparent: true, opacity: .18 });
      const aura = new THREE.Mesh(new THREE.SphereGeometry(.75 * s, 10, 10), auraMat);
      aura.position.y = .1 * s; head.parent.add(aura);
      this.auraMesh = aura;
    }

    // helmet / hat
    if (o.helmet === 'kabuto') {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(.15 * hs, 10, 8, 0, TAU, 0, Math.PI / 2), M.armor);
      dome.position.y = .2 * hs; head.add(dome);
      const crest = box(.02 * hs, .22 * hs, .1 * hs, M.gold, 0, .38 * hs, 0); head.add(crest);
      const shikoro = cyl(.19 * hs, .24 * hs, .1 * hs, 8, M.trim, 0, .16 * hs, 0); head.add(shikoro);
      const maedate = new THREE.Mesh(new THREE.TorusGeometry(.07 * hs, .015 * hs, 4, 10, Math.PI), M.gold);
      maedate.position.set(0, .27 * hs, .1 * hs); head.add(maedate);
    } else if (o.helmet === 'hood') {
      const hood = new THREE.Mesh(new THREE.SphereGeometry(.155 * hs, 8, 8), M.armor);
      hood.position.y = .14 * hs; hood.scale.set(1, .9, 1.1); head.add(hood);
      const scarfM = mat(o.scarf ?? 0x18181c, { rough: .9 });
      const wrapS = box(.2 * hs, .1 * hs, .22 * hs, scarfM, 0, .04 * hs, .02 * hs); head.add(wrapS);
    } else if (o.helmet === 'kasa') {
      const kasa = new THREE.Mesh(new THREE.ConeGeometry(.3 * hs, .12 * hs, 10), mat(o.kasaColor ?? 0x9a8248, { rough: .95 }));
      kasa.position.y = .28 * hs; head.add(kasa);
    } else if (o.helmet === 'oni') {
      const hornM = mat(o.horn ?? 0xe8d8b0, { rough: .5 });
      for (const sd of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(.035 * hs, .3 * hs, 5), hornM);
        horn.position.set(sd * .1 * hs, .34 * hs, 0); horn.rotation.z = sd * -.4; head.add(horn);
      }
      const fangs = new THREE.Mesh(new THREE.ConeGeometry(.02, .06, 4), mat(0xf5f0e0));
      fangs.position.set(.05 * hs, .03 * hs, .1 * hs); fangs.rotation.x = Math.PI; head.add(fangs);
    } else if (o.helmet === 'crown') {
      const crown = new THREE.Mesh(new THREE.TorusGeometry(.12 * hs, .02 * hs, 4, 10), mat(0x9fc8e8, { emissive: 0x6699cc, emissiveIntensity: .8, metal: .6, rough: .3 }));
      crown.position.y = .28 * hs; crown.rotation.x = Math.PI / 2; head.add(crown);
    }
    if (o.foxEars) {
      const earM = mat(o.robe ?? 0xe8622a, { rough: .8 });
      for (const sd of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(.05 * hs, .16 * hs, 4), earM);
        ear.position.set(sd * .07 * hs, .3 * hs, -.02 * hs); ear.rotation.z = sd * .25; head.add(ear);
      }
    }
    if (o.shrineMaiden) {
      const veil = box(.26 * hs, .1 * hs, .28 * hs, mat(0xf0ead8, { rough: .7, transparent: true, opacity: .9 }), 0, .3 * hs, 0);
      head.add(veil);
    }

    // arms
    const armY = .34 * s, armX = .26 * w * s;
    for (const sd of [-1, 1]) {
      const side = sd < 0 ? 'L' : 'R';
      const shoulder = new THREE.Group(); shoulder.position.set(sd * armX, armY, 0); chest.add(shoulder);
      this.bones['shoulder' + side] = shoulder;
      const upper = box(.11 * s, .3 * s, .11 * s, skinny ? M.bone : (bulky ? M.skin : M.armor), 0, -.15 * s, 0);
      shoulder.add(upper);
      if (bulky) shoulder.add(sphere(.1 * s, M.skin, 0, -.02 * s, 0, 6));
      const elbow = new THREE.Group(); elbow.position.y = -.3 * s; shoulder.add(elbow);
      this.bones['elbow' + side] = elbow;
      const fore = box(.09 * s, .28 * s, .09 * s, skinny ? M.bone : M.skin, 0, -.14 * s, 0);
      elbow.add(fore);
      const hand = new THREE.Group(); hand.position.y = -.3 * s; elbow.add(hand);
      this.bones['hand' + side] = hand;
      const handM = box(.08 * s, .1 * s, .07 * s, skinny ? M.bone : M.skin, 0, -.04 * s, 0);
      hand.add(handM);
      // sleeves for kimono/spirit builds
      if (this.build === 'spirit' || o.kimonoSleeves) {
        const sleeve = cyl(.09 * s, .16 * s, .3 * s, 6, M.robe ?? M.cloth, 0, -.16 * s, 0);
        elbow.add(sleeve);
      }
    }

    // legs
    for (const sd of [-1, 1]) {
      const side = sd < 0 ? 'L' : 'R';
      const thigh = new THREE.Group(); thigh.position.set(sd * .12 * w * s, -.08 * s, 0); hips.add(thigh);
      this.bones['thigh' + side] = thigh;
      const thighM = box(.14 * s, .38 * s, .14 * s, skinny ? M.bone : M.cloth, 0, -.19 * s, 0);
      thigh.add(thighM);
      const shin = new THREE.Group(); shin.position.y = -.38 * s; thigh.add(shin);
      this.bones['shin' + side] = shin;
      const shinM = box(.11 * s, .36 * s, .11 * s, skinny ? M.bone : M.armor, 0, -.18 * s, 0);
      shin.add(shinM);
      const foot = new THREE.Group(); foot.position.y = -.38 * s; shin.add(foot);
      this.bones['foot' + side] = foot;
      const footM = box(.12 * s, .07 * s, .22 * s, mat(0x241c14, { rough: .9 }), 0, -.03 * s, .04 * s);
      foot.add(footM);
    }

    // spirit float: robe cone + no legs animation
    if (floaty) {
      const robeM = mat(o.robe ?? 0xf0ead8, { rough: .8, transparent: true, opacity: .96 });
      const robe = new THREE.Mesh(new THREE.ConeGeometry(.5 * s, 1.5 * s, 9), robeM);
      robe.position.y = .35 * s; robe.castShadow = true;
      hips.add(robe);
      this.robeMesh = robe;
      // hide lower legs
      this.bones.thighL.visible = false; this.bones.thighR.visible = false;
      this.bones.shinL.visible = false; this.bones.shinR.visible = false;
      this.bones.footL.visible = false; this.bones.footR.visible = false;
      if (o.longHair) {
        const hairM = mat(0x141014, { rough: .9 });
        const longHair = box(.22 * s, .8 * s, .1 * s, hairM, 0, .9 * s, -.16 * s);
        p.add(longHair); this.hairTail = longHair;
      }
      this.floatPhase = rand(0, TAU);
    }
    if (this.build === 'oni') {
      this.bones.helmetDone = true;
    }
    // cloak
    if (o.cloakColor) {
      const cloakM = mat(o.cloakColor, { rough: .9, side: THREE.DoubleSide });
      const cloak = box(.5 * s, .8 * s, .04 * s, cloakM, 0, .1 * s, -.16 * s);
      chest.add(cloak); this.cloakMesh = cloak;
    }
    if (o.sashScarf) {
      const sc = mat(o.sashScarf, { rough: .9 });
      const trail = box(.1 * s, .5 * s, .02 * s, sc, 0, -.1 * s, -.14 * s);
      neck.add(trail); this.scarfTrail = trail;
    }
  }

  _buildWolf(M) {
    const s = this.scale, o = this.opts;
    const fur = mat(o.fur ?? 0x8a8f96, { rough: .95 });
    const maneM = mat(o.mane ?? 0xc8ccd2, { rough: .9 });
    const body = new THREE.Group(); body.position.y = .62 * s; this.pivot.add(body);
    this.bones.hips = body;
    const torso = box(.34 * s, .34 * s, .8 * s, fur, 0, 0, 0); body.add(torso);
    const mane = box(.3 * s, .3 * s, .3 * s, maneM, 0, .06 * s, .3 * s); body.add(mane);
    const neckG = new THREE.Group(); neckG.position.set(0, .12 * s, .42 * s); body.add(neckG);
    this.bones.neck = neckG;
    const head = new THREE.Group(); head.position.y = .06 * s; neckG.add(head);
    this.bones.head = head;
    const skull = box(.22 * s, .2 * s, .3 * s, fur, 0, 0, .06 * s); head.add(skull);
    const snout = box(.12 * s, .1 * s, .16 * s, fur, 0, -.04 * s, .24 * s); head.add(snout);
    const nose = box(.05 * s, .04 * s, .03 * s, mat(0x181410), 0, -.02 * s, .33 * s); head.add(nose);
    const glowM = mat(o.glow ?? 0x66ccff, { emissive: o.glow ?? 0x66ccff, emissiveIntensity: 2.5, rough: .3 });
    for (const sd of [-1, 1]) {
      const eye = sphere(.025 * s, glowM, sd * .07 * s, .03 * s, .18 * s, 6); head.add(eye);
      const ear = new THREE.Mesh(new THREE.ConeGeometry(.05 * s, .14 * s, 4), fur);
      ear.position.set(sd * .07 * s, .14 * s, -.02 * s); head.add(ear);
    }
    // tail
    const tail = new THREE.Group(); tail.position.set(0, .1 * s, -.42 * s); body.add(tail);
    this.bones.spine = tail;
    const tailM = box(.08 * s, .08 * s, .4 * s, maneM, 0, .05 * s, -.18 * s); tail.add(tailM);
    // legs (4): thighL/R front, thighR back reuse naming
    const legDefs = [
      ['thighL', -.13 * s, .3 * s], ['footL', .13 * s, .3 * s],
      ['thighR', -.13 * s, -.3 * s], ['shinL', .13 * s, -.3 * s],
    ];
    for (const [bone, x, z] of legDefs) {
      const upper = new THREE.Group(); upper.position.set(x, -.1 * s, z); body.add(upper);
      this.bones[bone] = upper;
      const um = box(.1 * s, .3 * s, .1 * s, fur, 0, -.15 * s, 0); upper.add(um);
      const lower = new THREE.Group(); lower.position.y = -.3 * s; upper.add(lower);
      const lowerBone = bone === 'thighR' ? 'shinR' : 'footR';
      this.bones[lowerBone] = lower;
      const lm = box(.08 * s, .26 * s, .08 * s, fur, 0, -.13 * s, 0); lower.add(lm);
      const paw = box(.1 * s, .06 * s, .14 * s, maneM, 0, -.28 * s, .02 * s); lower.add(paw);
    }
    this.legPhase = 0;
    this.root.scale.setScalar(1);
  }

  _buildGolem(M) {
    const s = this.scale * (this.opts.scale || 1.6);
    const stone = mat(this.opts.stone ?? 0x5a5f52, { rough: .95 });
    const mossM = mat(this.opts.moss ?? 0x3a5230, { rough: 1 });
    const glowM = mat(this.opts.glow ?? 0x55ffaa, { emissive: this.opts.glow ?? 0x55ffaa, emissiveIntensity: 1.8, rough: .4 });
    const body = new THREE.Group(); body.position.y = 1.05 * s; this.pivot.add(body);
    this.bones.hips = body;
    const torso = box(.8 * s, .9 * s, .5 * s, stone, 0, 0, 0); body.add(torso);
    const moss = box(.82 * s, .2 * s, .52 * s, mossM, 0, -.3 * s, 0); body.add(moss);
    for (const sd of [-1, 1]) {
      const rune = box(.08 * s, .4 * s, .02 * s, glowM, sd * .22 * s, .1 * s, .26 * s); body.add(rune);
    }
    const chest = new THREE.Group(); chest.position.y = .45 * s; body.add(chest);
    this.bones.chest = chest;
    const head = new THREE.Group(); head.position.y = .3 * s; chest.add(head);
    this.bones.head = head;
    const skull = box(.4 * s, .34 * s, .36 * s, stone, 0, 0, 0); head.add(skull);
    const eye = box(.3 * s, .05 * s, .02 * s, glowM, 0, .04 * s, .19 * s); head.add(eye);
    const jaw = box(.3 * s, .1 * s, .3 * s, stone, 0, -.16 * s, .02 * s); head.add(jaw);
    for (const sd of [-1, 1]) {
      const side = sd < 0 ? 'L' : 'R';
      const shoulder = new THREE.Group(); shoulder.position.set(sd * .5 * s, .1 * s, 0); chest.add(shoulder);
      this.bones['shoulder' + side] = shoulder;
      const pauldron = box(.34 * s, .3 * s, .4 * s, stone, sd * .08 * s, 0, 0); shoulder.add(pauldron);
      const upper = box(.22 * s, .5 * s, .24 * s, stone, 0, -.35 * s, 0); shoulder.add(upper);
      const elbow = new THREE.Group(); elbow.position.y = -.62 * s; shoulder.add(elbow);
      this.bones['elbow' + side] = elbow;
      const fore = box(.2 * s, .55 * s, .22 * s, stone, 0, -.3 * s, 0); elbow.add(fore);
      const hand = new THREE.Group(); hand.position.y = -.6 * s; elbow.add(hand);
      this.bones['hand' + side] = hand;
      const fist = box(.24 * s, .24 * s, .26 * s, stone, 0, -.1 * s, 0); hand.add(fist);
      // legs
      const thigh = new THREE.Group(); thigh.position.set(sd * .26 * s, -.45 * s, 0); body.add(thigh);
      this.bones[sd < 0 ? 'thighL' : 'thighR'] = thigh;
      const thighM = box(.26 * s, .5 * s, .28 * s, stone, 0, -.25 * s, 0); thigh.add(thighM);
      const shin = new THREE.Group(); shin.position.y = -.5 * s; thigh.add(shin);
      this.bones[sd < 0 ? 'shinL' : 'shinR'] = shin;
      const shinM = box(.24 * s, .46 * s, .26 * s, stone, 0, -.23 * s, 0); shin.add(shinM);
      const foot = new THREE.Group(); foot.position.y = -.48 * s; shin.add(foot);
      this.bones[sd < 0 ? 'footL' : 'footR'] = foot;
      const footM = box(.28 * s, .14 * s, .4 * s, stone, 0, -.05 * s, .06 * s); foot.add(footM);
    }
    this.bones.spine = body;
  }

  // ---------- weapons ----------
  setWeapon(weaponObj, hand = 'R', second = null) {
    if (this.weaponMeshes.R) { this.bones['hand' + 'R']?.remove(this.weaponMeshes.R); }
    if (this.weaponMeshes.L) { this.bones['hand' + 'L']?.remove(this.weaponMeshes.L); }
    this.weaponMeshes = { R: null, L: null };
    this.currentWeapon = weaponObj;
    if (weaponObj) {
      const holder = new THREE.Group();
      holder.add(weaponObj);
      weaponObj.position.set(0, -.06, .02);
      weaponObj.rotation.x = this.build === 'spirit' ? .2 : -.15;
      if (weaponObj.userData.type === 'spear') weaponObj.rotation.x = -.35;
      // beasts (wolf) have no hand bones — fall back to the hips so nothing crashes
      (this.bones['hand' + hand] || this.bones.hips || this.pivot).add(holder);
      this.weaponMeshes[hand] = holder;
      this._gripOffset = { x: 0, y: -.06 };
    }
    if (second) {
      const holder2 = new THREE.Group();
      second.position.set(0, -.05, .02);
      second.rotation.x = -.1;
      holder2.add(second);
      (this.bones.handL || this.bones.hips || this.pivot).add(holder2);
      this.weaponMeshes.L = holder2;
    }
  }
  get bladeTip() { return this.currentWeapon?.userData?.bladeTip || null; }
  get weaponType() { return this.currentWeapon?.userData?.type || 'fists'; }

  // ---------- animation API ----------
  play(name, dur) {
    const track = attackTrack(name);
    if (track) {
      this._track = track;
      this.oneshot = { t: 0, dur: dur || track.dur / this.moveSpeedFactor() };
      this.mode = 'oneshot';
      return true;
    }
    const specials = { roll: POSE_ROLL, hit: POSE_HIT, stagger: POSE_STAGGER, bow: POSE_BOW, cast: POSE_CAST, block: POSE_BLOCK, jump: POSE_JUMP, swim: POSE_SWIM };
    if (specials[name]) {
      this.oneshot = { t: 0, dur: dur || ({ roll: .55, hit: .3, stagger: .9, bow: 1.6, cast: .5, jump: .4, swim: 999 }[name] || .5) };
      this.oneshot.pose = specials[name];
      this.mode = 'oneshot';
      return true;
    }
    if (name === 'death') { this.mode = 'death'; this.deathT = 0; return true; }
    return false;
  }
  moveSpeedFactor() { return this.weaponType === 'odachi' || this.weaponType === 'club' ? .85 : this.weaponType === 'dual' ? 1.15 : 1; }
  isAnimating() { return this.mode === 'oneshot' || this.mode === 'death'; }
  isAttack() { return this.mode === 'oneshot' && this._track && this.oneshot && this.oneshot.pose === undefined; }
  attackProgress() { return this.oneshot ? clamp(this.oneshot.t / this.oneshot.dur, 0, 1) : 0; }
  setSpecial(name) { this.special = name; } // 'block' | 'combat' | 'bow' | null
  clearSpecial() { this.special = null; }

  update(dt, time = (this.time += dt)) {
    this.time = time;
    const sp = this.move;
    // compute target pose
    const tgt = this.target;
    if (this.mode === 'death') {
      this.deathT += dt;
      for (const b of BONES) tgt[b] = this.pose[b].slice();
      // fall: pivot rotates
      const fall = clamp(this.deathT / .8, 0, 1);
      this.pivot.rotation.x = -easeOutCubic(fall) * Math.PI / 2 * (this.build === 'wolf' ? 0 : 1);
      this.pivot.position.y = -easeOutCubic(fall) * .25 * this.scale;
      if (this.build === 'spirit') { // spirits rise and fade
        this.pivot.position.y = easeOutCubic(clamp(this.deathT / 1.6, 0, 1)) * 1.6;
      }
      this._applyPose(dt, 14);
      return;
    }
    if (this.mode === 'oneshot' && this.oneshot) {
      const o = this.oneshot;
      o.t += dt;
      const t = clamp(o.t / o.dur, 0, 1);
      for (const b of BONES) tgt[b] = [0, 0, 0];
      if (o.pose) {
        copyPose(tgt, o.pose, 1);
        if (this.mode === 'oneshot' && o.t >= o.dur && o.dur < 900) { this.mode = 'locomotion'; this.oneshot = null; }
      } else if (this._track) {
        copyPose(tgt, POSE_IDLE, 1);
        this._track.fn(t, tgt);
        if (t >= 1) { this.mode = 'locomotion'; this.oneshot = null; }
      } else { this.mode = 'locomotion'; this.oneshot = null; }
      this._applyPose(dt, this.mode === 'oneshot' ? 30 : 16);
      this._postUpdate(dt, time, sp);
      return;
    }

    // locomotion / special poses
    const speed01 = clamp(sp.speed / Math.max(sp.maxSpeed, .01), 0, 1.3);
    const walkPhase = this.walkPhase = (this.walkPhase || 0) + dt * (4 + speed01 * 8);
    if (sp.swim) {
      copyPose(tgt, POSE_SWIM, 1);
      const arm = Math.sin(time * 5) * .6;
      tgt.shoulderR[0] += arm; tgt.shoulderL[0] -= arm;
    } else if (this.special === 'block') {
      copyPose(tgt, POSE_BLOCK, 1);
      tgt.spine[0] += Math.sin(time * 2) * .015;
    } else if (this.special === 'bow') {
      copyPose(tgt, POSE_BOW, 1);
    } else if (this.special === 'combat') {
      copyPose(tgt, POSE_COMBAT, 1);
      if (speed01 > .05) this._walkInto(tgt, speed01, walkPhase);
      this._breathe(tgt, time);
    } else if (speed01 > .02) {
      copyPose(tgt, POSE_IDLE, 1);
      this._walkInto(tgt, speed01, walkPhase);
    } else {
      copyPose(tgt, POSE_IDLE, 1);
      this._breathe(tgt, time);
      if (sp.grounded && !sp.moving) {
        // subtle idle sway
        tgt.hips[1] += Math.sin(time * .7) * .03;
      }
    }
    if (!sp.grounded && this.mode === 'locomotion') {
      copyPose(tgt, POSE_JUMP, clamp01ish(speed01) * .5 + .5);
    }
    this._applyPose(dt, 12 + speed01 * 6);
    this._postUpdate(dt, time, sp);
  }
  _breathe(tgt, time) {
    const b = Math.sin(time * 1.7 + this.breathe) * .02;
    tgt.chest[0] += b; tgt.shoulderL[0] += b * .5; tgt.shoulderR[0] += b * .5;
    tgt.head[1] += Math.sin(time * .43) * .04;
  }
  _walkInto(tgt, speed01, phase) {
    const run = clamp01ish((speed01 - .55) / .45);
    const amp = lerp(.55, 1.05, run);
    const s1 = Math.sin(phase), s2 = Math.sin(phase + Math.PI), c = Math.cos(phase);
    tgt.thighL[0] = s1 * amp * .8;
    tgt.thighR[0] = s2 * amp * .8;
    tgt.shinL[0] = clamp01ish(-c) * amp * .9 + .05;
    tgt.shinR[0] = clamp01ish(c) * amp * .9 + .05;
    tgt.footL[0] = s1 * .2; tgt.footR[0] = s2 * .2;
    tgt.shoulderL[0] = s2 * amp * (.5 + run * .4);
    tgt.shoulderR[0] = s1 * amp * (.5 + run * .4);
    tgt.elbowL[0] = -.3 - clamp01ish(s1) * .5;
    tgt.elbowR[0] = -.3 - clamp01ish(s2) * .5;
    tgt.spine[1] = s1 * .08 * (1 + run);
    tgt.chest[1] = -s1 * .1 * (1 + run);
    tgt.hips[1] = -s1 * .06;
    tgt.spine[0] = .05 + run * .18;
    // bob
    const bob = Math.abs(Math.sin(phase)) * .035 * (1 + run);
    this.bones.hips.position.y = (this.build === 'spirit' ? 1.0 : .95) * this.scale + bob * this.scale * .5;
  }
  _postUpdate(dt, time, sp) {
    // roll spin
    if (this.mode === 'oneshot' && this.oneshot && this.oneshot.pose === POSE_ROLL) {
      const t = clamp(this.oneshot.t / this.oneshot.dur, 0, 1);
      this.pivot.rotation.x = easeInOutT(t) * TAU;
      this.pivot.position.y = Math.sin(t * Math.PI) * .1;
    } else if (this.pivot.rotation.x !== 0 && this.mode !== 'death') {
      this.pivot.rotation.x = damp(this.pivot.rotation.x, 0, 10, dt);
      this.pivot.position.y = damp(this.pivot.position.y, 0, 10, dt);
    }
    // spirit float bob + hair trail
    if (this.build === 'spirit' && this.robeMesh) {
      const f = Math.sin(time * 1.6 + this.floatPhase);
      this.pivot.position.y = .12 + f * .08;
      this.robeMesh.rotation.x = f * .05;
      if (this.hairTail) this.hairTail.rotation.x = .1 + Math.sin(time * 1.2) * .12;
    }
    if (this.cloakMesh) {
      const flow = clamp(sp.speed / Math.max(sp.maxSpeed, .1), 0, 1);
      this.cloakMesh.rotation.x = .05 + flow * .7 + Math.sin(time * 3) * .04 * (1 + flow);
    }
    if (this.scarfTrail) this.scarfTrail.rotation.x = .2 + Math.sin(time * 4 + 1) * .25 + clamp(sp.speed / 8, 0, .8);
    if (this.auraMesh) {
      const pulse = 1 + Math.sin(time * 3) * .06;
      this.auraMesh.scale.setScalar(pulse);
      this.auraMesh.material.opacity = .14 + Math.sin(time * 5) * .05;
    }
    // wolf gait
    if (this.build === 'wolf') this._wolfGait(dt, time, sp);
  }
  _wolfGait(dt, time, sp) {
    const speed01 = clamp(sp.speed / Math.max(sp.maxSpeed, .01), 0, 1.4);
    this.legPhase += dt * (5 + speed01 * 12);
    const amp = .5 + speed01 * .7;
    const s1 = Math.sin(this.legPhase), s2 = Math.sin(this.legPhase + Math.PI), s3 = Math.sin(this.legPhase + Math.PI * .5), s4 = Math.sin(this.legPhase + Math.PI * 1.5);
    if (this.bones.thighL) this.bones.thighL.rotation.x = s1 * amp;
    if (this.bones.footL) this.bones.footL.rotation.x = s3 * amp * .8;
    if (this.bones.thighR) this.bones.thighR.rotation.x = s2 * amp;
    if (this.bones.shinL) this.bones.shinL.rotation.x = s4 * amp * .8;
    if (this.bones.neck) { this.bones.neck.rotation.x = -this.pivot.rotation.x * .3; }
    if (this.bones.hips) this.bones.hips.position.y = .62 * this.scale + Math.abs(Math.sin(this.legPhase)) * .04 * this.scale * (0.3 + speed01);
    if (this.bones.spine) this.bones.spine.rotation.y = Math.sin(this.legPhase * .5) * .15;
    if (this.mode !== 'oneshot') {
      const tgt = this.target;
      copyPose(tgt, { head: [s1 * .05, Math.sin(time * .6) * .1, 0] }, .2);
      this._applyPose(dt, 8);
    }
  }
  _applyPose(dt, lambda) {
    const k = 1 - Math.exp(-lambda * dt);
    for (const b of BONES) {
      const bone = this.bones[b]; if (!bone) continue;
      const tp = this.target[b], cp = this.pose[b];
      cp[0] = lerp(cp[0], tp[0], k); cp[1] = lerp(cp[1], tp[1], k); cp[2] = lerp(cp[2], tp[2], k);
      bone.rotation.set(cp[0], cp[1], cp[2]);
    }
  }

  // dissolve death effect: collect materials, fade them
  startDissolve(dur = 1.2) {
    const mats = [];
    this.root.traverse(o => { if (o.material && !mats.includes(o.material)) mats.push(o.material); });
    for (const m of mats) { m.transparent = true; m.userData.baseOpacity = m.opacity; mats._f = true; }
    this._dissolve = { t: 0, dur, mats };
  }
  updateDissolve(dt) {
    if (!this._dissolve) return;
    const d = this._dissolve; d.t += dt;
    const k = 1 - clamp(d.t / d.dur, 0, 1);
    for (const m of d.mats) m.opacity = (m.userData.baseOpacity ?? 1) * k;
    this.root.position.y += dt * .3;
    if (d.t >= d.dur) { this._dissolve = null; return false; }
    return true;
  }
}
function clamp01ish(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function easeInOutT(t) { return t * t * (3 - 2 * t); }

export function createRig(build, opts) { return new Rig(build, opts); }

// Map weapon type -> attack track names in order
export const WEAPON_MOVES = {
  katana: ['slashDown', 'slashSide', 'thrust', 'slashDown'],
  dual: ['slashSide', 'slashDown', 'spin', 'thrust'],
  spear: ['thrust', 'thrust', 'slashSide', 'thrust'],
  odachi: ['smash', 'overhead', 'slashSide', 'smash'],
  club: ['smash', 'smash', 'overhead', 'spin'],
  fists: ['slashSide', 'slashDown', 'thrust', 'slashSide'],
};