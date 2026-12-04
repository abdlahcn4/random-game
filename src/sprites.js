// ============================================================
// sprites.js — procedural SIDE-VIEW pixel-art bakery.
// Every character is painted frame-by-frame into sprite sheets on
// offscreen canvases at load time. No 3D, no external assets.
// Art scale: 16 art-px = 1 world unit. Characters face RIGHT;
// the renderer mirrors for left.
// ============================================================
import { shadeHex, css, mixHex } from './vec.js';
import { TAU } from './util.js';

export const CELL_W = 40;
export const CELL_H = 44;
export const ART_PER_UNIT = 16;

function P(ctx, x, y, w, h, c) { ctx.fillStyle = css(c); ctx.fillRect(x | 0, y | 0, Math.max(1, w | 0), Math.max(1, h | 0)); }
function ellipsePx(ctx, cx, cy, rx, ry, c) {
  ctx.fillStyle = css(c);
  for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
    const t = 1 - (y * y) / (ry * ry);
    if (t <= 0) continue;
    const w = Math.ceil(rx * Math.sqrt(t));
    ctx.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2, 1);
  }
}
function linePx(ctx, x0, y0, x1, y1, c, w = 1) {
  const dx = x1 - x0, dy = y1 - y0;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  ctx.fillStyle = css(c);
  for (let i = 0; i <= n; i++) ctx.fillRect((x0 + dx * i / n) | 0, (y0 + dy * i / n) | 0, w, w);
}

// ------------------------------------------------------------
// animation states & frame counts
// ------------------------------------------------------------
export const FRAMES = {
  idle: 4, walk: 6, run: 6, jump: 2, fall: 2, land: 2, roll: 4,
  atk1: 3, atk2: 3, atk3: 4, heavy: 4, block: 1, parry: 2,
  special: 4, hit: 2, death: 5, victory: 3, bow: 2,
};
export const QUAD_STATES = { idle: 2, walk: 4, run: 4, atk1: 3, atk2: 2, hit: 1, death: 3, roll: 2 };
export const SHADOW_STATES = { idle: 3, walk: 4, run: 4, atk1: 3, atk2: 3, special: 3, hit: 2, death: 4 };

// weapon blade angles per state/frame (deg; 0 = forward, + = up)
export const SWORD_ANGLES = {
  idle: [28, 30, 26, 30], walk: [30, 32, 30, 28, 30, 32], run: [34, 36, 34, 32, 34, 36],
  jump: [45, 50], fall: [50, 40], land: [20, 25], roll: [10, 10, 10, 10],
  atk1: [115, -5, -55], atk2: [-25, 65, 25], atk3: [95, 145, -45, -15],
  heavy: [140, 152, -72, -62], special: [0, 35, 65, 95], victory: [82, 102, 96],
  block: [72], parry: [86, 80], hit: [-55], death: [-80], bow: [40, 42],
};

export const WEAPON_ART = {
  katana: { len: 21, curve: .16, hilt: 0x2a1c14, guard: 0xd4a94e, blade: 0xd8dce2 },
  odachi: { len: 27, curve: .2, hilt: 0x1c1410, guard: 0x8a7a5a, blade: 0xc8ccd8 },
  dual: { len: 14, curve: .1, hilt: 0x241812, guard: 0x8a8f98, blade: 0xd8dce2 },
  spear: { len: 32, curve: 0, hilt: 0x6a4e30, guard: 0x4a4a48, blade: 0xd8dce2, shaft: true },
  club: { len: 17, curve: 0, hilt: 0x3a3226, guard: 0x3a3226, blade: 0x8a7a62, blunt: true },
  fists: { len: 0, curve: 0, hilt: 0, guard: 0, blade: 0 },
};

// ------------------------------------------------------------
// pose parameters per (state, frame)
// ------------------------------------------------------------
function poseFor(state, f, nf) {
  const t = nf > 1 ? f / nf : 0;
  const p = { bob: 0, crouch: 0, lean: 0, legPhase: 0, armF: 0, armB: 0, tuck: 0, rot: 0, lie: 0, glow: 0 };
  switch (state) {
    case 'idle': p.bob = Math.sin(t * TAU) * .8; p.legPhase = 0; p.armF = .1; break;
    case 'walk': {
      const s = Math.sin(t * TAU);
      p.legPhase = s; p.bob = Math.abs(Math.cos(t * TAU)) * .7; p.lean = .06; p.armB = -s * .5; p.armF = s * .35; break;
    }
    case 'run': {
      const s = Math.sin(t * TAU);
      p.legPhase = s * 1.5; p.bob = Math.abs(Math.cos(t * TAU)) * 1.4; p.lean = .22; p.crouch = .12; p.armB = -s * .9; p.armF = s * .7; break;
    }
    case 'jump': p.legPhase = .5; p.crouch = .1; p.lean = .12; p.armF = .5; break;
    case 'fall': p.legPhase = -.4; p.lean = -.06; p.armF = .8; p.armB = .5; break;
    case 'land': p.crouch = .55; p.lean = .18; break;
    case 'roll': p.tuck = 1; p.rot = t * TAU; break;
    case 'atk1': p.lean = .1 + f * .12; p.crouch = .15 - f * .1; p.armF = 1; break;
    case 'atk2': p.lean = -.05 + f * .15; p.crouch = .3 - f * .15; break;
    case 'atk3': p.lean = .15; p.rot = f >= 1 && f <= 2 ? (f - 1) * TAU * .5 : 0; p.tuck = f === 1 || f === 2 ? .6 : 0; break;
    case 'heavy': p.lean = -.1 + f * .3; p.crouch = .35 - f * .12; break;
    case 'block': p.crouch = .2; p.armF = .8; break;
    case 'parry': p.lean = -.08; p.armF = 1; break;
    case 'special': p.lean = .05; p.glow = .4 + f * .2; p.armF = .8; p.crouch = .2 - f * .1; break;
    case 'hit': p.lean = -.3; p.crouch = .25; p.armF = -.4; break;
    case 'death': p.lie = f; break;
    case 'victory': p.armF = 1; p.bob = -f * .5; break;
    case 'bow': p.crouch = .5 + f * .2; p.lean = .3; break;
  }
  return p;
}

function swordAngle(state, f) {
  const a = SWORD_ANGLES[state];
  if (!a) return 30;
  return a[Math.min(f, a.length - 1)];
}

// ------------------------------------------------------------
// the side-view humanoid painter
// ------------------------------------------------------------
function paintHumanoidSide(ctx, ox, oy, state, f, pl) {
  const nf = FRAMES[state] || 1;
  const pose = poseFor(state, f, nf);
  const S = pl.scale || 1;
  const feetY = oy + CELL_H - 3;
  const cx = ox + CELL_W / 2 - 1;
  const tiny = pl.build === 'tiny', heavy = pl.build === 'heavy';
  const legL = (tiny ? 8 : heavy ? 12 : 11) * S;
  const torL = (tiny ? 8 : heavy ? 12 : 11) * S;
  const bw = (tiny ? 3.4 : heavy ? 5 : 4.2) * S;      // torso half-thickness (side)
  const skin = pl.skin || 0xc99a6a, armor = pl.armor ?? 0x2c3a4a, trim = pl.trim ?? 0xc8321e;
  const cloth = pl.cloth ?? shadeHex(armor, .8), hair = pl.hair ?? 0x18120e;
  const dark = shadeHex(armor, .55), light = shadeHex(armor, 1.3);
  const skinD = shadeHex(skin, .75);

  if (state === 'death' && f >= 3) {
    // lying flat, head to the left (we fell facing right)
    ellipsePx(ctx, cx, feetY - 2, 10 * S, 2.6 * S, dark);
    P(ctx, cx - 9 * S, feetY - 5, 12 * S, 4, cloth);
    ellipsePx(ctx, cx + 8 * S, feetY - 4, 3 * S, 2.6 * S, skinD);
    if (pl.helmet) ellipsePx(ctx, cx + 8 * S, feetY - 5, 3.2 * S, 2 * S, pl.helmetColor || armor);
    linePx(ctx, cx - 12 * S, feetY - 1, cx + 2 * S, feetY - 1, shadeHex(pl.weaponArt?.blade || 0xd8dce2, .8), 1);
    return;
  }

  ctx.save();
  const bobY = -pose.bob - pose.crouch * 3 * S;
  const hipY = feetY - legL + bobY;
  const shoulderY = hipY - torL;
  if (pose.rot) {
    ctx.translate(cx, feetY - 9 * S);
    ctx.rotate(pose.rot);
    ctx.translate(-cx, -(feetY - 9 * S));
  }
  if (pose.lie) { ctx.translate(cx, feetY); ctx.rotate(Math.min(1.5, pose.lie * .5)); ctx.translate(-cx, -feetY); }

  // ---- cloak / scarf behind ----
  if (pl.cloak) {
    const wv = Math.sin((pl.clock || 0) * 3) * 1.5;
    ctx.fillStyle = css(pl.cloak);
    for (let r = 0; r < torL + 5 * S; r++) {
      const w = bw * (.7 + r / (torL + 5) * .9);
      P(ctx, cx - w - 1 - wv * (r / torL) * .6, shoulderY + r * .95, 2.4, 1.2, r % 4 < 2 ? shadeHex(pl.cloak, .9) : pl.cloak);
    }
  }

  // ---- back leg ----
  const lp = pose.legPhase;
  const legSw = lp * 5 * S;
  P(ctx, cx - 1.6 + legSw * .8, hipY, 2.6 * S, legL * .55, shadeHex(cloth, .68));
  P(ctx, cx - 1.6 + legSw * .8 - legSw * .35, hipY + legL * .55, 2.6 * S, legL * .5, shadeHex(cloth, .6));
  P(ctx, cx - 2.4 + legSw, feetY - 1.2, 4 * S, 1.6, 0x221b16);
  // ---- back arm ----
  P(ctx, cx - bw * .4, shoulderY + 1.5, 2.2 * S, 6 * S, shadeHex(cloth, .68));

  // ---- torso ----
  for (let r = 0; r < torL; r++) {
    const t = r / torL;
    const w = bw * (.82 + t * .28);
    let c = armor;
    if (pl.bone) c = r % 3 === 0 ? 0xe8e2d2 : 0xcfc8b6;
    else if (r < torL * .22) c = light;
    else if (r > torL * .74) c = dark;
    P(ctx, cx - w, shoulderY + r, w * 2, 1.15, c);
  }
  if (!pl.bone) P(ctx, cx - bw * .9, shoulderY + torL * .6, bw * 1.8, 1.7, trim);   // sash
  if (heavy || pl.plate) ellipsePx(ctx, cx + bw * .5, shoulderY + torL * .35, bw * .5, torL * .24, shadeHex(armor, 1.15));

  // ---- front leg ----
  P(ctx, cx - 1 + -legSw * .8, hipY, 2.8 * S, legL * .55, cloth);
  P(ctx, cx - 1 + -legSw * .8 + legSw * .4, hipY + legL * .55, 2.8 * S, legL * .5, shadeHex(cloth, .85));
  P(ctx, cx - 1.6 + -legSw, feetY - 1.2, 4.2 * S, 1.6, 0x2a221c);

  // ---- head ----
  const headY = shoulderY - 7.5 * S;
  ellipsePx(ctx, cx + .5, headY + 3.4 * S, 3.4 * S, 3.6 * S, skin);                 // face
  P(ctx, cx - 3.2 * S, headY + 1 * S, 6.4 * S, 3.4 * S, hair);                      // hair mass
  P(ctx, cx + 2.6 * S, headY + 3 * S, 1.2, 1.2, 0x1a1410);                          // eye
  if (pl.beard) P(ctx, cx + 1.5 * S, headY + 5 * S, 2.4, 2.2, hair);
  // helmets / hats
  if (pl.helmet === 'kasa') {
    ctx.fillStyle = css(pl.kasaColor || 0x8a7248);
    ctx.beginPath();
    ctx.moveTo(cx - 7 * S, headY + 1.5); ctx.lineTo(cx + .5, headY - 4.5 * S); ctx.lineTo(cx + 8 * S, headY + 1.5);
    ctx.closePath(); ctx.fill();
    P(ctx, cx - 7 * S, headY + 1.5, 15 * S, 1.2, shadeHex(pl.kasaColor || 0x8a7248, .7));
  } else if (pl.helmet === 'kabuto') {
    ellipsePx(ctx, cx + .5, headY + .5 * S, 4.4 * S, 3 * S, pl.helmetColor || 0x3a3a40);
    P(ctx, cx - 4.6 * S, headY + 2 * S, 9.6 * S, 1.4, shadeHex(pl.helmetColor || 0x3a3a40, .6));
    P(ctx, cx + 3 * S, headY - 2 * S, 1.4, 4 * S, 0xd4a94e);                        // maedate horn
    P(ctx, cx - 1 * S, headY - 3 * S, 1.4, 4 * S, 0xd4a94e);
  } else if (pl.helmet === 'hood') {
    ellipsePx(ctx, cx + .5, headY + 2 * S, 4 * S, 4 * S, pl.helmetColor || cloth);
    P(ctx, cx + 2.4 * S, headY + 2.6 * S, 2.2, 2.6, skin);                          // face opening
    P(ctx, cx + 3 * S, headY + 3.4 * S, 1.1, 1.1, pl.glowEyes ? 0xffe9a0 : 0x1a1410);
  } else if (pl.helmet === 'mask') {
    P(ctx, cx + .5, headY + 2.6 * S, 3.6, 3.4, pl.maskColor || 0xe8e2d2);           //面具
    P(ctx, cx + 1.4 * S, headY + 3.6 * S, 1, 1, 0x8a1a1a);
    P(ctx, cx + 3.2 * S, headY + 3.6 * S, 1, 1, 0x8a1a1a);
  } else if (pl.hairStyle === 'topknot') {
    P(ctx, cx - 1 * S, headY - 2.4 * S, 2.6, 3, hair);
    P(ctx, cx - 3.4 * S, headY - 1 * S, 3, 1.4, hair);
  } else if (pl.hairStyle === 'long') {
    P(ctx, cx - 4 * S, headY + 1 * S, 2.2, 9 * S, hair);
  } else if (pl.hairStyle === 'mohawk') {
    P(ctx, cx - 1.6 * S, headY - 2.6 * S, 3.4, 3.4, pl.hairColor || 0x8a2a1a);
  }
  if (pl.horns) { P(ctx, cx - 2 * S, headY - 3 * S, 1.6, 4 * S, 0xd8d2c2); P(ctx, cx + 2.4 * S, headY - 3 * S, 1.6, 4 * S, 0xd8d2c2); }

  // ---- front arm + weapon ----
  const ang = swordAngle(state, f) * Math.PI / 180;
  const shX = cx + bw * .3, shY = shoulderY + 2.2 * S;
  const w = pl.weaponArt || WEAPON_ART.katana;
  const armLen = 6.5 * S;
  if (pl.weapon === 'fists' || !w.len) {
    P(ctx, shX, shY, armLen, 2.2 * S, skin);
    P(ctx, shX + armLen - 1, shY - .5, 2.4, 2.6, skinD);
  } else {
    const handX = shX + Math.cos(ang) * armLen * .55 + (state === 'idle' || state === 'walk' || state === 'run' ? -1 : 0);
    const handY = shY - Math.sin(ang) * armLen * .55;
    P(ctx, shX - 1, shY, 2.2 * S, armLen * .6, shadeHex(cloth, .9));               // upper arm
    P(ctx, handX - 1, handY - 1, 2.4, 2.4, skin);                                   // hand
    // blade
    const len = w.len * S;
    const tipX = handX + Math.cos(ang) * len, tipY = handY - Math.sin(ang) * len;
    if (w.shaft) {
      linePx(ctx, handX - Math.cos(ang) * len * .35, handY + Math.sin(ang) * len * .35, tipX, tipY, w.hilt, 1.6);
      P(ctx, tipX - 1, tipY - 1, 2.6, 2.6, w.blade);
    } else if (w.blunt) {
      linePx(ctx, handX, handY, tipX, tipY, w.hilt, 2);
      ellipsePx(ctx, tipX, tipY, 2.6, 2.2, w.blade);
    } else {
      // curved katana: two-segment line with curve offset
      const mx = handX + Math.cos(ang) * len * .5 - Math.sin(ang) * len * w.curve;
      const my = handY - Math.sin(ang) * len * .5 - Math.cos(ang) * len * w.curve;
      linePx(ctx, handX, handY, mx, my, w.blade, 1.4);
      linePx(ctx, mx, my, tipX, tipY, shadeHex(w.blade, 1.08), 1.2);
      P(ctx, handX - Math.cos(ang) * 3, handY + Math.sin(ang) * 3, 2, 2, w.hilt);
      P(ctx, handX + Math.cos(ang) * .5, handY - Math.sin(ang) * .5, 1.6, 1.6, w.guard);
    }
    // off-hand (dual wield / bow)
    if (pl.weapon === 'dual') {
      const a2 = ang + .9;
      linePx(ctx, shX - 2, shY + 1, shX - 2 + Math.cos(a2) * 10 * S, shY + 1 - Math.sin(a2) * 10 * S, w.blade, 1.2);
    }
  }

  // ---- special glow runes ----
  if (pose.glow) {
    ctx.globalAlpha = .5 + pose.glow * .3;
    ellipsePx(ctx, cx, shoulderY + torL * .4, bw * 1.6, torL * .8, 0x66d9e8);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// ------------------------------------------------------------
// quadruped beast painter (wolves, boars, frost tusk)
// ------------------------------------------------------------
function paintQuadSide(ctx, ox, oy, state, f, pl) {
  const nf = QUAD_STATES[state] || 1;
  const t = nf > 1 ? f / nf : 0;
  const S = pl.scale || 1;
  const feetY = oy + CELL_H - 3;
  const cx = ox + CELL_W / 2 - 1;
  const bodyY = feetY - 9 * S;
  const bodyL = (pl.big ? 16 : 12) * S, bodyH = (pl.big ? 7 : 5) * S;
  const fur = pl.fur || 0x4a4038, belly = shadeHex(fur, 1.35), dark = shadeHex(fur, .6);
  const gallop = state === 'run' ? Math.sin(t * TAU) : state === 'walk' ? Math.sin(t * TAU) * .6 : 0;

  if (state === 'death' && f >= 2) {
    ellipsePx(ctx, cx, feetY - 2, bodyL * .6, 2.4 * S, dark);
    ellipsePx(ctx, cx + bodyL * .5, feetY - 3, 2.6 * S, 2 * S, fur);
    return;
  }
  // tail
  linePx(ctx, cx - bodyL * .5, bodyY, cx - bodyL * .5 - 4 * S, bodyY - 3 * S + gallop, dark, 1.6);
  // back legs
  P(ctx, cx - bodyL * .35 + gallop * 2, bodyY + bodyH * .4, 2.4 * S, feetY - bodyY - bodyH * .4, dark);
  P(ctx, cx - bodyL * .35 - gallop * 2 + 2, bodyY + bodyH * .4, 2.4 * S, feetY - bodyY - bodyH * .4, fur);
  // body
  for (let r = 0; r < bodyH; r++) {
    const w = bodyL * (.5 - Math.abs(r / bodyH - .45) * .3);
    P(ctx, cx - w, bodyY + r, w * 2, 1.2, r > bodyH * .6 ? belly : fur);
  }
  // front legs
  P(ctx, cx + bodyL * .3 + gallop * 2, bodyY + bodyH * .3, 2.4 * S, feetY - bodyY - bodyH * .3, fur);
  P(ctx, cx + bodyL * .3 - gallop * 2 + 2, bodyY + bodyH * .3, 2.4 * S, feetY - bodyY - bodyH * .3, dark);
  // head
  const hx = cx + bodyL * .52, hy = bodyY - 1.5 * S;
  ellipsePx(ctx, hx, hy + 1.5, 3.4 * S, 2.8 * S, fur);
  P(ctx, hx + 2 * S, hy + 1.6, 2.6 * S, 1.8, shadeHex(fur, .8));                    // snout
  P(ctx, hx + 1.6 * S, hy + .4, 1.2, 1.2, pl.glowEyes ? 0xff5533 : 0x14100c);       // eye
  P(ctx, hx - 1.6 * S, hy - 2.6 * S, 1.6, 2.6, dark);                               // ear
  if (pl.tusks) { P(ctx, hx + 2.4 * S, hy + 3 * S, 1.2, 3 * S, 0xe8e2d2); P(ctx, hx + 4 * S, hy + 3 * S, 1.2, 2.4 * S, 0xe8e2d2); }
  if (pl.mane) { ellipsePx(ctx, hx - 2 * S, hy + 1, 3 * S, 3.4 * S, shadeHex(fur, .8)); }
  // attack lunge
  if (state === 'atk1' && f === 1) { P(ctx, hx + 3 * S, hy + 2.4, 4 * S, 1.2, 0xe8e2d2); }
}

// ------------------------------------------------------------
// shadow creature painter (smoke wisp with eyes)
// ------------------------------------------------------------
function paintShadowSide(ctx, ox, oy, state, f, pl) {
  const nf = SHADOW_STATES[state] || 1;
  const t = nf > 1 ? f / nf : 0;
  const S = pl.scale || 1;
  const feetY = oy + CELL_H - 4;
  const cx = ox + CELL_W / 2 - 1;
  const cy = feetY - 10 * S;
  const core = pl.core || 0x14101e;
  const rim = pl.rim || 0x6a4aaa;
  if (state === 'death') {
    for (let i = 0; i < 4; i++) {
      const a = t * TAU + i * 1.7;
      ellipsePx(ctx, cx + Math.cos(a) * (4 + f * 3), cy + Math.sin(a) * (3 + f * 2), 2 - f * .3, 2 - f * .3, rim);
    }
    return;
  }
  // smoke body: stacked wobbling blobs
  for (let r = 0; r < 9; r++) {
    const w = (5.5 - Math.abs(r - 4) * .8) * S * (1 + Math.sin(t * TAU + r) * .12);
    ellipsePx(ctx, cx + Math.sin(t * TAU * 2 + r * .7) * 1.2, cy + (r - 4) * 1.5 * S, w, 1.6 * S, r % 3 === 0 ? rim : core);
  }
  // tendrils
  for (let i = 0; i < 3; i++) {
    const wx = cx - 4 + i * 4;
    linePx(ctx, wx, cy + 5 * S, wx + Math.sin(t * TAU + i) * 2, feetY - 1, core, 1.2);
  }
  // eyes
  P(ctx, cx - 1.6, cy - 3 * S, 1.6, 1.6, 0xffe9a0);
  P(ctx, cx + 1.6, cy - 3 * S, 1.6, 1.6, 0xffe9a0);
  if (state === 'atk1' && f === 1) { linePx(ctx, cx + 3, cy, cx + 9, cy - 3, rim, 1.6); }
}

// ------------------------------------------------------------
// SpriteSet: bake a sheet for one character id
// ------------------------------------------------------------
const _cache = new Map();

export class SpriteSet {
  constructor(charId, opts = {}) {
    this.charId = charId;
    this.painter = opts.painter || 'human';
    this.pal = opts.pal || {};
    this.scale = opts.scale || 1;
    this.baked = false;
    this.frames = {};
    this.sheet = null;
  }
  _states() {
    if (this.painter === 'quad') return QUAD_STATES;
    if (this.painter === 'shadow') return SHADOW_STATES;
    return FRAMES;
  }
  bake() {
    if (this.baked) return this;
    const key = this.charId + '|' + JSON.stringify(this.pal) + '|' + this.scale + '|' + this.painter;
    const hit = _cache.get(key);
    if (hit) { Object.assign(this, hit); return this; }
    const states = this._states();
    const names = Object.keys(states);
    const cols = 8;
    const rows = Math.ceil(names.reduce((a, n) => a + states[n], 0) / cols) + 1;
    const cv = document.createElement('canvas');
    cv.width = cols * CELL_W; cv.height = rows * CELL_H;
    const ctx = cv.getContext('2d');
    const pal = { ...this.pal, scale: this.scale, weaponArt: WEAPON_ART[this.pal.weapon || 'katana'], weapon: this.pal.weapon || 'katana', clock: 1.3 };
    let col = 0, row = 0;
    for (const name of names) {
      this.frames[name] = { x: col * CELL_W, y: row * CELL_H, w: CELL_W, h: CELL_H, count: states[name] };
      for (let f = 0; f < states[name]; f++) {
        const ox = col * CELL_W, oy = row * CELL_H;
        if (this.painter === 'quad') paintQuadSide(ctx, ox, oy, name, f, pal);
        else if (this.painter === 'shadow') paintShadowSide(ctx, ox, oy, name, f, pal);
        else paintHumanoidSide(ctx, ox, oy, name, f, pal);
        col++;
        if (col >= cols) { col = 0; row++; }
      }
    }
    this.sheet = cv;
    this.baked = true;
    const entry = { sheet: cv, frames: this.frames, baked: true };
    _cache.set(key, entry);
    return this;
  }
  frame(state, f) {
    const fr = this.frames[state] || this.frames.idle;
    if (!fr) return null;
    const i = Math.min(f | 0, fr.count - 1);
    return { sheet: this.sheet, x: fr.x + i * CELL_W, y: fr.y, w: CELL_W, h: CELL_H };
  }
}

export function bakeChar(charId, pal, scale = 1) {
  const def = CHARS[charId] || CHARS.ronin;
  const p = { ...def.pal, ...pal };
  return new SpriteSet(charId, { painter: def.painter, pal: p, scale }).bake();
}

// ------------------------------------------------------------
// character registry (palettes for every creature in the game)
// ------------------------------------------------------------
export const CHARS = {
  ronin: { painter: 'human', pal: { skin: 0xc99a6a, hair: 0x181210, hairStyle: 'topknot', armor: 0x2c3a4a, trim: 0xc8321e, cloth: 0x33404e, cloak: 0x5a1810, helmet: 'kasa', kasaColor: 0x8a7248, weapon: 'katana' } },
  samurai: { painter: 'human', pal: { skin: 0xc99a6a, hair: 0x181210, hairStyle: 'topknot', armor: 0x5a2a22, trim: 0xd4a94e, cloth: 0x6a3226, helmet: 'none', weapon: 'katana' } },
  raider: { painter: 'human', pal: { skin: 0xb98a5a, hair: 0x241812, hairStyle: 'mohawk', hairColor: 0x3a2a1a, armor: 0x4a3a2a, trim: 0x7a5a3a, cloth: 0x54422e, helmet: 'none', weapon: 'club' } },
  ninja: { painter: 'human', pal: { skin: 0xb98a5a, hair: 0x14100c, hairStyle: 'long', armor: 0x1c1c24, trim: 0x3a3a4a, cloth: 0x24242e, helmet: 'hood', helmetColor: 0x1c1c24, glowEyes: true, weapon: 'dual' } },
  armored: { painter: 'human', pal: { skin: 0xb98a5a, hair: 0x181210, armor: 0x3a3a44, trim: 0x8a8f98, cloth: 0x44444e, helmet: 'kabuto', helmetColor: 0x4a4a54, plate: true, build: 'heavy', weapon: 'odachi' } },
  archer: { painter: 'human', pal: { skin: 0xc99a6a, hair: 0x2a1c12, hairStyle: 'long', armor: 0x3a4a34, trim: 0x6a7a54, cloth: 0x44543c, helmet: 'hood', helmetColor: 0x3a4a34, weapon: 'fists' } },
  shadow: { painter: 'shadow', pal: { core: 0x14101e, rim: 0x6a4aaa, scale: 1 } },
  shadowBrute: { painter: 'shadow', pal: { core: 0x1a0c14, rim: 0xaa3a5a, scale: 1.5 } },
  giant: { painter: 'human', pal: { skin: 0x8a9aaa, hair: 0x2a3a4a, armor: 0x5a6a7a, trim: 0x9ab0c0, cloth: 0x6a7a8a, build: 'heavy', plate: true, horns: true, glowEyes: true, weapon: 'club' } },
  captain: { painter: 'human', pal: { skin: 0xc99a6a, hair: 0x181210, armor: 0x2a2a34, trim: 0xc8321e, cloth: 0x34343e, helmet: 'kabuto', helmetColor: 0x2a2a34, plate: true, weapon: 'katana' } },
  wolf: { painter: 'quad', pal: { fur: 0x4a4038, glowEyes: false } },
  direwolf: { painter: 'quad', pal: { fur: 0x2a2a30, glowEyes: true } },
  boar: { painter: 'quad', pal: { fur: 0x5a4432, tusks: true, big: true } },
  frostTusk: { painter: 'quad', pal: { fur: 0x8a9aaa, tusks: true, big: true, glowEyes: true } },
  // ---- bosses ----
  kurohane: { painter: 'human', pal: { skin: 0xb98a5a, hair: 0x14100c, hairStyle: 'long', armor: 0x101018, trim: 0x4a4a6a, cloth: 0x181820, helmet: 'hood', helmetColor: 0x101018, glowEyes: true, weapon: 'dual', scale: 1.15 } },
  crimsonGuard: { painter: 'human', pal: { skin: 0xb05a4a, hair: 0x180c0c, armor: 0x8a1a1a, trim: 0xd4a94e, cloth: 0x6a1414, helmet: 'kabuto', helmetColor: 0x8a1a1a, horns: true, plate: true, build: 'heavy', glowEyes: true, weapon: 'odachi', scale: 1.25 } },
  yukiOnna: { painter: 'human', pal: { skin: 0xd8e4ee, hair: 0xe8f0f8, hairStyle: 'long', armor: 0xbcd0e0, trim: 0x88b0d0, cloth: 0xd0e0ec, cloak: 0xe8f0f8, helmet: 'none', weapon: 'katana', scale: 1.1, glow: true } },
  maskedRival: { painter: 'human', pal: { skin: 0xc99a6a, hair: 0x181210, armor: 0x18181c, trim: 0x8a1a1a, cloth: 0x202026, cloak: 0x3a0c0c, helmet: 'mask', maskColor: 0xe8e2d2, weapon: 'katana', scale: 1.08 } },
  shadowLord: { painter: 'shadow', pal: { core: 0x0c0812, rim: 0xc8321e, scale: 1.9 } },
  // ---- npc looks ----
  elder: { painter: 'human', pal: { skin: 0xc9a07a, hair: 0xd8d2c2, hairStyle: 'long', beard: true, armor: 0x4a4038, trim: 0x6a5a48, cloth: 0x54483c, helmet: 'none', weapon: 'fists' } },
  child: { painter: 'human', pal: { skin: 0xd8a878, hair: 0x241812, hairStyle: 'topknot', armor: 0x6a5a3a, trim: 0x8a7a4a, cloth: 0x74624a, helmet: 'none', build: 'tiny', weapon: 'fists' } },
  monk: { painter: 'human', pal: { skin: 0xc99a6a, hair: 0x181210, armor: 0x6a4a2a, trim: 0x8a6a3a, cloth: 0x74522e, helmet: 'none', weapon: 'fists' } },
  merchant: { painter: 'human', pal: { skin: 0xc99a6a, hair: 0x241812, hairStyle: 'topknot', armor: 0x4a5a3a, trim: 0x8a9a5a, cloth: 0x546244, helmet: 'none', weapon: 'fists' } },
  hunter: { painter: 'human', pal: { skin: 0xb98a5a, hair: 0x2a1c12, armor: 0x4a3a26, trim: 0x6a5a3a, cloth: 0x54422c, helmet: 'hood', helmetColor: 0x4a3a26, weapon: 'spear' } },
  gravedigger: { painter: 'human', pal: { skin: 0xb08a64, hair: 0x3a322a, hairStyle: 'long', beard: true, armor: 0x3a342c, trim: 0x54483a, cloth: 0x423a30, helmet: 'none', weapon: 'club' } },
  guard: { painter: 'human', pal: { skin: 0xc99a6a, hair: 0x181210, armor: 0x3a4a5a, trim: 0x6a7a8a, cloth: 0x44546a, helmet: 'kabuto', helmetColor: 0x3a4a5a, weapon: 'spear' } },
  kitsune: { painter: 'human', pal: { skin: 0xe8d8c8, hair: 0xe8e0d0, hairStyle: 'long', armor: 0xd8c8b0, trim: 0xc8321e, cloth: 0xe0d0b8, helmet: 'none', glow: true, weapon: 'fists' } },
};

// blade-tip helper for sword trails (world units, y up, facing = +1 right / -1 left)
export function bladeTip(state, f, weaponType, scale = 1) {
  const w = WEAPON_ART[weaponType] || WEAPON_ART.katana;
  const ang = swordAngle(state, f) * Math.PI / 180;
  const reach = (w.len / ART_PER_UNIT) * scale;
  return { x: Math.cos(ang) * reach, y: Math.sin(ang) * reach + 1.35 * scale, ang };
}