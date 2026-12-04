// ============================================================
// sprites.js — procedural 2D pixel-art sprite bakery.
// Every character, enemy, boss, NPC and world prop is painted
// pixel-by-pixel into cached sprite sheets at boot. No external
// assets, no 3D — pure canvas2D pixel art in a dark-fantasy
// Japanese palette.
//
// Layout: 1 art pixel = 1/8 world unit. Sheets are per
// (character, direction 0..7); rows are animation states,
// columns are frames. Bodies are baked; weapons are drawn
// live by the actor so swings can be long, smooth and trail-lit.
// ============================================================
import { shadeHex, mixHex, rgba } from './vec.js';
import { TAU } from './util.js';

export const CELL_W = 30, CELL_H = 34;      // humanoid cell (art px)
export const STATES = ['idle', 'walk', 'run', 'atk1', 'atk2', 'atk3', 'heavy', 'parry', 'block', 'roll', 'jump', 'cast', 'death', 'bow', 'swim', 'special'];
export const FRAMES = { idle: 2, walk: 4, run: 4, atk1: 3, atk2: 3, atk3: 4, heavy: 3, parry: 2, block: 1, roll: 4, jump: 3, cast: 3, death: 4, bow: 2, swim: 2, special: 3 };
export const ROW = {}; STATES.forEach((s, i) => ROW[s] = i);
const MAXF = 4;

// direction helpers: yaw 0 = +z (toward viewer / south)
export function dirOf(yaw) { return ((Math.round(yaw / (Math.PI / 4)) % 8) + 8) % 8; }
export function dirVec(d) { const a = d * Math.PI / 4; return { x: Math.sin(a), z: Math.cos(a) }; }

// ---------- low-level pixel helpers ----------
// colors flow through here as 0xRRGGBB numbers (browser and node-canvas
// disagree on numeric fillStyle, so always normalise to a css string)
function css(c) {
  if (typeof c === 'number') return '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6);
  return c;
}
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
function ringPx(ctx, cx, cy, r, c, w = 1) {
  ctx.fillStyle = css(c);
  const n = Math.ceil(r * TAU);
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    ctx.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * .8), w, w);
  }
}
function linePx(ctx, x0, y0, x1, y1, c, w = 1) {
  ctx.fillStyle = c;
  const dx = x1 - x0, dy = y1 - y0;
  const n = Math.max(Math.abs(dx), Math.abs(dy)) | 0;
  for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(x0 + dx * i / (n || 1)), Math.round(y0 + dy * i / (n || 1)), w, w);
}

// ---------- pose system (shared by painter + weapon overlay) ----------
// Returns per-frame pose numbers. armAngle is the weapon swing
// angle in the character's local 2D plane (0 = down-forward).
export function poseFor(state, f) {
  const p = { bob: 0, lean: 0, crouch: 0, legPhase: 0, armAngle: -.4, armBack: false, twoHand: false, thrust: 0, spin: 0, alpha: 1, kneel: 0, headDown: 0, splash: 0 };
  switch (state) {
    case 'idle': p.bob = (f % 2) ? 0 : -1; p.armAngle = -.5; break;
    case 'walk': {
      const ph = f / 4 * TAU;
      p.legPhase = Math.sin(ph); p.bob = -Math.abs(Math.sin(ph)) * 1.4; p.armAngle = -.5 + Math.sin(ph) * .25; break;
    }
    case 'run': {
      const ph = f / 4 * TAU;
      p.legPhase = Math.sin(ph) * 1.5; p.bob = -Math.abs(Math.sin(ph)) * 2.4; p.lean = 2; p.armAngle = -.6 + Math.sin(ph) * .5; break;
    }
    case 'atk1': p.armAngle = [-2.4, -.9, .9][f]; p.lean = [0, 1, 2][f]; p.twoHand = f === 2; break;
    case 'atk2': p.armAngle = [1.2, .2, -1.6][f]; p.lean = [1, 2, 0][f]; break;
    case 'atk3': p.armAngle = [-2.8, -1.2, .6, 1.4][f]; p.spin = f >= 2 ? 1 : 0; p.lean = [0, 1, 2, 1][f]; break;
    case 'heavy': p.armAngle = [-3.0, -3.2, 1.3][f]; p.twoHand = true; p.crouch = [.2, .1, .5][f]; p.lean = [0, -1, 3][f]; break;
    case 'parry': p.armAngle = [-1.4, -1.9][f]; p.lean = [-1, 0][f]; break;
    case 'block': p.armAngle = -1.7; p.crouch = .2; break;
    case 'roll': p.spin = 1; p.crouch = [.4, .8, .8, .3][f]; p.bob = [0, 2, 2, 0][f]; break;
    case 'jump': p.crouch = [.5, 0, .3][f]; p.bob = [0, -4, -1][f]; p.legPhase = [0, .6, -.3][f]; break;
    case 'cast': p.armAngle = [-2.6, -2.9, -2.2][f]; p.headDown = f === 0 ? 1 : 0; break;
    case 'death': p.alpha = [1, .9, .7, .4][f]; p.kneel = [0, .4, .8, 1][f]; p.armAngle = [-.8, -.4, 0, .2][f]; break;
    case 'bow': p.headDown = [1, 1][f]; p.crouch = [.2, .5][f]; p.armAngle = -.3; break;
    case 'swim': p.legPhase = Math.sin(f / 2 * TAU) * .8; p.bob = 2; p.splash = 1; p.armAngle = [-1.2, -2.2][f]; break;
    case 'special': p.armAngle = [-2.9, -1.4, .8][f]; p.twoHand = true; break;
  }
  return p;
}

// ---------- humanoid painter ----------
// P = { skin, hair, armor, trim, cloth, cloak, metal, accent, glow,
//       helmet, mask, hairStyle, build ('slim'|'normal'|'heavy'|'tiny'),
//       robe, kimonoSleeves, foxEars, aura, bone, moss, fur, scarf, eye }
function paintHumanoid(ctx, ox, oy, dir, state, f, pl) {
  const pose = poseFor(state, f);
  const dv = dirVec(dir);
  const fx = dv.x, fz = dv.z;
  const back = fz < -.3;                    // facing away: show back of head
  const side = Math.abs(fx) > .6;
  const S = pl.scale || 1;
  const cx = ox + CELL_W / 2, feetY = oy + CELL_H - 3;
  const tiny = pl.build === 'tiny';
  const heavy = pl.build === 'heavy';
  const bw = (tiny ? 5 : heavy ? 9 : 7) * S;     // body half-width
  const bh = (tiny ? 8 : heavy ? 12 : 11) * S;   // body height
  const bob = pose.bob * S * .5 - pose.kneel * 5 * S;
  const crouch = pose.crouch * 3 * S;
  const bodyTop = feetY - bh + bob + crouch;
  const lean = pose.lean * S * fx * .5 + (state === 'run' ? pose.lean * S * .8 * (fx >= 0 ? 1 : -1) * Math.abs(fx) : 0);
  const skin = pl.skin || 0xc99a6a, armor = pl.armor ?? 0x2c3a4a, trim = pl.trim ?? 0xc8321e;
  const cloth = pl.cloth ?? shadeHex(armor, .8), hair = pl.hair ?? 0x18120e;
  const dark = shadeHex(armor, .55), light = shadeHex(armor, 1.35);
  const skinD = shadeHex(skin, .75);

  if (state === 'death' && f >= 3) {
    // lying on the ground
    ellipsePx(ctx, cx, feetY - 2, 8 * S, 3.4 * S, dark);
    ellipsePx(ctx, cx - fx * 5 * S, feetY - 3, 4 * S, 3 * S, cloth);
    ellipsePx(ctx, cx + fx * 6 * S + (side ? 2 : 0), feetY - 3, 2.6 * S, 2.6 * S, skinD);
    if (pl.helmet) ellipsePx(ctx, cx + fx * 6 * S, feetY - 4, 2.8 * S, 2 * S, pl.metal || armor);
    return;
  }

  // ---- legs (hidden under robe) ----
  if (!pl.robe) {
    const lp = pose.legPhase * 2.4 * S;
    const legC = pl.bone ? 0xd8d2c2 : shadeHex(cloth, .7);
    const spread = heavy ? 3 : 2;
    P(ctx, cx - spread * S + lean * .3, feetY - 5 * S + bob * .3 + Math.max(0, lp), 2.4 * S, 5 * S - Math.max(0, lp) * .4, legC);
    P(ctx, cx + spread * S - 1.4 * S + lean * .3, feetY - 5 * S + bob * .3 + Math.max(0, -lp), 2.4 * S, 5 * S - Math.max(0, -lp) * .4, shadeHex(legC, .85));
    // feet
    P(ctx, cx - spread * S - .5 * S + lean * .3 + lp * .5, feetY - .8 * S, 3 * S, 1.4 * S, 0x2a221c);
    P(ctx, cx + spread * S - 2 * S + lean * .3 - lp * .5, feetY - .8 * S, 3 * S, 1.4 * S, 0x221b16);
  } else {
    // robe: flowing trapezoid to the ground
    const rw = bw + 2 * S;
    for (let r = 0; r < bh + 4 * S; r++) {
      const t = r / (bh + 4 * S);
      const w = rw * (.55 + t * .65);
      const yy = bodyTop + bh - 2 * S + r + bob * .3;
      P(ctx, cx - w + lean * (1 - t) * .6, yy, w * 2, 1.2, r % 3 === 0 ? shadeHex(cloth, .92) : cloth);
    }
    P(ctx, cx - rw * 1.15, feetY - 1.4 * S, rw * 2.3, 1.6 * S, shadeHex(cloth, .6)); // hem shadow
  }

  // ---- torso ----
  const torsoH = bh * (pl.robe ? .75 : 1);
  for (let r = 0; r < torsoH; r++) {
    const t = r / torsoH;
    const w = bw * (pl.robe ? (.8 - t * .25) : (.72 + t * .3)) * (heavy ? 1.12 : 1);
    const yy = bodyTop + r;
    let c = armor;
    if (pl.bone) c = r % 3 === 0 ? 0xe8e2d2 : 0xcfc8b6;                 // ribs
    else if (r < torsoH * .25) c = light;                                // shoulder highlight
    else if (r > torsoH * .72) c = dark;                                 // belt shadow
    P(ctx, cx - w + lean * (1 - t), yy, w * 2, 1.15, c);
  }
  // armor trim / sash
  if (!pl.bone) {
    P(ctx, cx - bw * .8 + lean * .3, bodyTop + torsoH * .62, bw * 1.6, 1.6 * S, trim);
    if (pl.trim2) P(ctx, cx - bw * .8 + lean * .3, bodyTop + torsoH * .62 + 1.6, bw * 1.6, .8, pl.trim2);
  }
  // chest plate hint for heavy/armored
  if (heavy || pl.plate) {
    ellipsePx(ctx, cx + lean * .6, bodyTop + torsoH * .34, bw * .55, torsoH * .26, pl.bone ? 0xe8e2d2 : shadeHex(armor, 1.15));
    if (pl.metal) ellipsePx(ctx, cx + lean * .6, bodyTop + torsoH * .34, bw * .34, torsoH * .16, shadeHex(pl.metal, 1.1));
  }
  // cloak behind (when facing away or wind)
  if (pl.cloak && (back || Math.abs(fz) > .3)) {
    const cw2 = bw * 1.25;
    for (let r = 0; r < torsoH * 1.15; r++) {
      const t = r / (torsoH * 1.15);
      const w = cw2 * (.5 + t * .7);
      P(ctx, cx - w - lean * .5, bodyTop + r * .95, w * 2, 1.2, r % 4 < 2 ? shadeHex(pl.cloak, .9) : pl.cloak);
    }
  }
  // kimono sleeves
  if (pl.kimonoSleeves && !pl.bone) {
    ellipsePx(ctx, cx - bw * .95 + lean, bodyTop + torsoH * .3, 2.6 * S, 3.4 * S, shadeHex(cloth, 1.1));
    ellipsePx(ctx, cx + bw * .95 + lean, bodyTop + torsoH * .3, 2.6 * S, 3.4 * S, cloth);
  }

  // ---- arms ----
  const armC = pl.bone ? 0xd8d2c2 : (pl.robe ? cloth : shadeHex(armor, 1.05));
  const handC = pl.bone ? 0xd8d2c2 : skin;
  const shY = bodyTop + torsoH * .18;
  // back arm (mostly hidden)
  P(ctx, cx - bw * .9 + lean - 1, shY + 1, 2 * S, 4.5 * S, shadeHex(armC, .8));
  // weapon arm: angle from pose (screen-space around shoulder)
  const armLen = 5 * S;
  const aa = pose.armAngle + (fx >= 0 ? 0 : Math.PI);
  const hx = cx + bw * .7 * (fx >= 0 ? 1 : -1) * .6 + Math.cos(aa) * armLen * (side ? 1 : .7) + lean;
  const hy = shY + 2 + Math.sin(aa) * armLen * .55 + (back ? -1 : 1);
  P(ctx, cx + bw * .55 * (fx >= 0 ? 1 : -1) + lean, shY + 1, 2 * S, Math.max(2, hy - shY), armC);
  P(ctx, hx - 1, hy - 1, 2.4 * S, 2.4 * S, handC); // hand

  // ---- head ----
  const headR = (tiny ? 3.2 : heavy ? 3.6 : 3.2) * S;
  const hx2 = cx + lean * 1.4 + fx * 1.6 * S;
  const hy2 = bodyTop - headR * .75 + pose.headDown * 1.6 * S + bob * .3;
  ellipsePx(ctx, hx2, hy2, headR, headR * .95, skin);
  // hair / helmet
  const helm = pl.helmet;
  if (helm === 'kabuto') {
    ellipsePx(ctx, hx2, hy2 - 1.2 * S, headR * 1.15, headR * .8, pl.metal || 0x30343c);
    P(ctx, hx2 - headR * 1.5, hy2 - .6 * S, headR * 3, 1.4 * S, shadeHex(pl.metal || 0x30343c, .7)); // brim
    if (pl.crest) { linePx(ctx, hx2, hy2 - headR * 1.6, hx2 - 2.4 * S, hy2 - headR * 2.6, pl.crest, 1.4); linePx(ctx, hx2, hy2 - headR * 1.6, hx2 + 2.4 * S, hy2 - headR * 2.6, pl.crest, 1.4); }
    if (pl.menpo) P(ctx, hx2 - headR * .7, hy2 + headR * .3, headR * 1.4, 1.6 * S, 0x8a2a1a);
  } else if (helm === 'hood') {
    ellipsePx(ctx, hx2, hy2 - .8 * S, headR * 1.2, headR * 1.05, pl.hoodColor || shadeHex(armor, .9));
    ellipsePx(ctx, hx2 + fx * .8, hy2 + .6 * S, headR * .72, headR * .62, skinD);
  } else if (helm === 'oni') {
    ellipsePx(ctx, hx2, hy2 - .6 * S, headR * 1.05, headR * .8, pl.hornColor || 0xd8cfc0);
    linePx(ctx, hx2 - headR * .8, hy2 - headR * .8, hx2 - headR * 1.5, hy2 - headR * 2.1, pl.hornColor || 0xe8e0d0, 1.6);
    linePx(ctx, hx2 + headR * .8, hy2 - headR * .8, hx2 + headR * 1.5, hy2 - headR * 2.1, pl.hornColor || 0xe8e0d0, 1.6);
  } else if (helm === 'crown') {
    ellipsePx(ctx, hx2, hy2 - .8 * S, headR * 1.1, headR * .7, pl.metal || 0xd4a94e);
    for (let i = -1; i <= 1; i++) P(ctx, hx2 + i * headR * .7 - .7, hy2 - headR * 1.5, 1.4, headR * .8, shadeHex(pl.metal || 0xd4a94e, 1.2));
  } else if (helm === 'kasa') {
    ellipsePx(ctx, hx2, hy2 - 1 * S, headR * 1.7, headR * .62, pl.kasaColor || 0x8a7248);
    ellipsePx(ctx, hx2, hy2 - 1.5 * S, headR * .9, headR * .35, shadeHex(pl.kasaColor || 0x8a7248, 1.25));
    ringPx(ctx, hx2, hy2 - 1 * S, headR * 1.7, shadeHex(pl.kasaColor || 0x8a7248, .6), 1);
  } else if (helm === 'horned') {
    ellipsePx(ctx, hx2, hy2 - .4 * S, headR * 1.05, headR * .75, pl.hair || hair);
    linePx(ctx, hx2 - headR, hy2 - headR * .6, hx2 - headR * 1.7, hy2 - headR * 1.9, 0xe8e0d0, 1.5);
    linePx(ctx, hx2 + headR, hy2 - headR * .6, hx2 + headR * 1.7, hy2 - headR * 1.9, 0xe8e0d0, 1.5);
  } else {
    // plain hair styles
    const hs = pl.hairStyle || 'topknot';
    if (hs !== 'bald') {
      ellipsePx(ctx, hx2 - fx * .4, hy2 - headR * .45, headR * 1.02, headR * .72, hair);
      if (back || Math.abs(fz) > .3) ellipsePx(ctx, hx2, hy2, headR * .95, headR * .9, hair); // back of head covered
      if (hs === 'topknot') { P(ctx, hx2 - .8 * S, hy2 - headR * 1.5, 1.8 * S, 1.8 * S, hair); P(ctx, hx2 - .5 * S, hy2 - headR * 1.9, 1.2 * S, 1 * S, shadeHex(hair, 1.4)); }
      if (hs === 'long' && !back) { P(ctx, hx2 - headR * .9, hy2, 1.6 * S, headR * 2.2, hair); P(ctx, hx2 + headR * .9 - 1.6 * S, hy2, 1.6 * S, headR * 2.2, hair); }
      if (hs === 'long' && back) { for (let r = 0; r < headR * 2.6; r++) P(ctx, hx2 - headR * .5 + Math.sin(r * .5) * .6, hy2 + r * .8, headR, 1.2, r % 3 ? hair : shadeHex(hair, 1.2)); }
      if (hs === 'ponytail') { linePx(ctx, hx2 - fx * headR, hy2 - headR * .3, hx2 - fx * headR * 2.4, hy2 + headR * 1.6 * (fz >= 0 ? .4 : 1), hair, 1.8 * S); }
      if (hs === 'wild') { for (let i = 0; i < 5; i++) { const a = -Math.PI * .8 + i * .4; linePx(ctx, hx2 + Math.cos(a) * headR * .7, hy2 + Math.sin(a) * headR * .6, hx2 + Math.cos(a) * headR * 1.5, hy2 + Math.sin(a) * headR * 1.5, hair, 1.4); } }
    }
  }
  // fox ears
  if (pl.foxEars) {
    linePx(ctx, hx2 - headR * .7, hy2 - headR * .7, hx2 - headR * .95, hy2 - headR * 1.7, 0xf0ece0, 1.6);
    linePx(ctx, hx2 + headR * .7, hy2 - headR * .7, hx2 + headR * .95, hy2 - headR * 1.7, 0xf0ece0, 1.6);
    P(ctx, hx2 - headR * .95, hy2 - headR * 1.5, 1, 1, 0xc8321e);
    P(ctx, hx2 + headR * .85, hy2 - headR * 1.5, 1, 1, 0xc8321e);
  }
  // face
  if (!back && state !== 'death') {
    if (pl.mask === 'kitsune') {
      ellipsePx(ctx, hx2 + fx * .6, hy2 + headR * .1, headR * .82, headR * .8, 0xf2ede2);
      P(ctx, hx2 - 1.6 * S + fx * .8, hy2 - .4 * S, 1.2, 1, 0xc8321e); P(ctx, hx2 + .6 * S + fx * .8, hy2 - .4 * S, 1.2, 1, 0xc8321e);
      linePx(ctx, hx2 - headR * .6, hy2 + headR * .5, hx2 + headR * .6, hy2 + headR * .5, 0xc8321e, .8);
    } else if (pl.mask === 'oni') {
      ellipsePx(ctx, hx2 + fx * .6, hy2 + headR * .15, headR * .8, headR * .72, 0x9a2a1a);
      P(ctx, hx2 - 1.4 * S, hy2, 1.2, 1.4, 0xffd977); P(ctx, hx2 + .6 * S, hy2, 1.2, 1.4, 0xffd977);
    } else if (pl.eye) {
      P(ctx, hx2 - 1.6 * S + fx, hy2 - .2 * S, 1.2, 1.2, pl.eye);
      P(ctx, hx2 + .6 * S + fx, hy2 - .2 * S, 1.2, 1.2, pl.eye);
    } else if (headR > 2.4) {
      P(ctx, hx2 - 1.5 * S + fx * 1.2, hy2, 1, 1.2, 0x241a12);
      P(ctx, hx2 + .8 * S + fx * 1.2, hy2, 1, 1.2, 0x241a12);
    }
    if (pl.scar) linePx(ctx, hx2 - headR * .4, hy2 - headR * .5, hx2 - headR * .1, hy2 + headR * .4, shadeHex(skin, .6), .8);
  }
  // scarf
  if (pl.scarf) {
    P(ctx, hx2 - headR * .9, hy2 + headR * .8, headR * 1.8, 1.6 * S, pl.scarf);
    const sway = Math.sin(f * 1.3) * 1.5;
    linePx(ctx, hx2 - headR * .8, hy2 + headR, hx2 - headR * 1.8 - fx * 2 + sway, hy2 + headR * 2.6, pl.scarf, 1.4);
  }
  // moss / fur accents
  if (pl.moss) { P(ctx, cx - bw * .6, bodyTop + 1, 2 * S, 1.4, pl.moss); P(ctx, cx + bw * .2, bodyTop + torsoH * .5, 2.4 * S, 1.2, shadeHex(pl.moss, .8)); }
  if (pl.fur) { for (let i = 0; i < 4; i++) P(ctx, cx - bw + i * bw * .6, bodyTop + torsoH * .1 + (i % 2), 1.6, 2.2, pl.fur); }
}

// ---------- quadruped painter (wolf / fox) ----------
function paintQuadruped(ctx, ox, oy, dir, state, f, pl) {
  const dv = dirVec(dir);
  const fx = dv.x, fz = dv.z;
  const S = pl.scale || 1;
  const cx = ox + CELL_W / 2, feetY = oy + CELL_H - 4;
  const fur = pl.fur || 0x6a6a72, furD = shadeHex(fur, .6), furL = shadeHex(fur, 1.3);
  const bodyL = 9 * S, bodyH = 4.6 * S;
  const dead = state === 'death';
  const ph = (state === 'walk' || state === 'run') ? f / 4 * TAU : (state === 'idle' ? f * .5 : 0);
  const lunge = state === 'atk1' ? [0, 3, 5, 2][f] * S * Math.sign(fx || 1) : 0;
  const bobY = dead ? 3 * S : -Math.abs(Math.sin(ph)) * (state === 'run' ? 1.6 : .7) * S;
  const y = feetY - bodyH - 2.5 * S + bobY + (dead ? 3 * S : 0);
  const x = cx + lunge;
  if (dead) {
    ellipsePx(ctx, x, feetY - 2 * S, bodyL * .8, bodyH * .8, furD);
    ellipsePx(ctx, x + (fx >= 0 ? bodyL * .7 : -bodyL * .7), feetY - 2.5 * S, 3 * S, 2.4 * S, fur);
    return;
  }
  // legs
  const legC = furD;
  for (let i = 0; i < 4; i++) {
    const lx = x + (i < 2 ? -bodyL * .55 : bodyL * .55) + (i % 2 ? 1.6 * S : -1.6 * S) * (side(fx) ? 1 : .6);
    const sw = Math.sin(ph + i * Math.PI * .5) * 2 * S;
    P(ctx, lx, y + bodyH * .6, 1.8 * S, 5 * S + sw * .4, i % 2 ? legC : shadeHex(legC, .85));
  }
  // body
  ellipsePx(ctx, x, y + bodyH * .4, bodyL * .8, bodyH * .75, fur);
  ellipsePx(ctx, x, y + bodyH * .1, bodyL * .65, bodyH * .4, furL);
  // tail(s)
  const tails = pl.tails || 1;
  for (let t = 0; t < tails; t++) {
    const spread = (t - (tails - 1) / 2) * .5;
    const tx = x - fx * bodyL * .9 + spread * 3 * S, ty = y - 1 + Math.sin(ph + t) * 1.2;
    linePx(ctx, x - fx * bodyL * .6, y + 1, tx - fx * 3 * S, ty - 3 * S - (pl.tails > 1 ? 2 : 0), t % 2 ? pl.tailColor || furL : fur, 2 * S);
    ellipsePx(ctx, tx - fx * 3.4 * S, ty - 3.6 * S, 1.8 * S, 1.6 * S, pl.tailTip || 0xf0ece0);
  }
  // head
  const hx = x + fx * bodyL * .85, hy = y - 1.4 * S + (state === 'atk1' ? [0, 1, 2, 1][f] : 0);
  ellipsePx(ctx, hx, hy, 3.4 * S, 2.8 * S, fur);
  // snout
  ellipsePx(ctx, hx + fx * 3 * S, hy + .8 * S, 1.8 * S, 1.3 * S, furL);
  P(ctx, hx + fx * 4.2 * S - .6, hy + .6 * S, 1.2, 1.2, 0x1a1410);
  // ears
  linePx(ctx, hx - 1.6 * S, hy - 2 * S, hx - 2.2 * S, hy - 4 * S, furD, 1.4);
  linePx(ctx, hx + 1.6 * S, hy - 2 * S, hx + 2.2 * S, hy - 4 * S, furD, 1.4);
  // eyes
  const eyeC = pl.eye || (fz > -.3 ? 0xffcc44 : furD);
  if (fz > -.5) { P(ctx, hx + fx * 1.6 * S - 1.4 * S, hy - .4 * S, 1.2, 1.2, eyeC); P(ctx, hx + fx * 1.6 * S + .6 * S, hy - .4 * S, 1.2, 1.2, eyeC); }
  // mane / frost
  if (pl.mane) { for (let i = 0; i < 5; i++) { const a = Math.PI * .6 + i * .22; linePx(ctx, hx - Math.cos(a) * 3 * S, hy - Math.sin(a) * 3 * S, hx - Math.cos(a) * 5 * S, hy - Math.sin(a) * 5 * S, pl.mane, 1.3); } }
  // open jaw on attack
  if (state === 'atk1' && f >= 1) { P(ctx, hx + fx * 3.4 * S, hy + 1.6 * S, 2.2 * S * Math.abs(fx || 1) + 1, 1 * S, 0x7a2020); P(ctx, hx + fx * 3.8 * S, hy + 1.2 * S, .8, .8, 0xf0ece0); }
}
function side(fx) { return Math.abs(fx) > .6; }

// ---------- golem / stone painter (variant of humanoid, blocky) ----------
function paintGolem(ctx, ox, oy, dir, state, f, pl) {
  // reuse humanoid with heavy build + stone palette; add slab shoulders
  paintHumanoid(ctx, ox, oy, dir, state, f, P);
  const dv = dirVec(dir);
  const cx = ox + CELL_W / 2, feetY = oy + CELL_H - 3;
  const S = pl.scale || 1;
  const stone = pl.stone || 0x6a6a66;
  // shoulder slabs
  P(ctx, cx - 8 * S, feetY - 14 * S, 5 * S, 3 * S, shadeHex(stone, 1.15));
  P(ctx, cx + 3 * S, feetY - 14 * S, 5 * S, 3 * S, shadeHex(stone, 1.05));
  // cracks glow
  if (pl.glow) { linePx(ctx, cx - 2, feetY - 9 * S, cx + 1, feetY - 6 * S, pl.glow, 1); linePx(ctx, cx + 3, feetY - 11 * S, cx + 4, feetY - 8 * S, pl.glow, .8); }
  if (pl.moss) { P(ctx, cx - 6 * S, feetY - 13 * S, 4 * S, 1.4 * S, pl.moss); }
}

// ============================================================
// Character definitions — palette + options per entity
// ============================================================
export const CHARS = {
  // ----- player is built dynamically from appearance (see playerSheet) -----
  raider: { painter: 'human', pal: { skin: 0x9a7050, hair: 0x241a12, armor: 0x4a4038, trim: 0x7a2a1a, cloth: 0x3a322a, helmet: 'kasa', kasaColor: 0x6a5a3a, scarf: 0x5a4a3a }, scale: 1 },
  ronin: { painter: 'human', pal: { skin: 0xb08a62, hair: 0x181208, armor: 0x3a3f4a, trim: 0x8a8f98, cloth: 0x2c3038, cloak: 0x4a3a2a, hairStyle: 'ponytail', scarf: 0x6a6258 }, scale: 1 },
  ninja: { painter: 'human', pal: { skin: 0x8a6a4a, hair: 0x101014, armor: 0x1c1e26, trim: 0x2a2c36, cloth: 0x14161c, helmet: 'hood', hoodColor: 0x1c1e26, scarf: 0x3a2a4a }, scale: .97 },
  skeleton: { painter: 'human', pal: { skin: 0xd8d2c2, bone: true, hair: 0, armor: 0x3a3440, trim: 0x6a4a8a, cloth: 0x2a2430, eye: 0xaa66ff, glow: 0x8855cc }, scale: 1 },
  wolf: { painter: 'quad', pal: { fur: 0x5a5a64, eye: 0xffcc44 }, scale: 1.15 },
  yuki_onna: { painter: 'human', pal: { skin: 0xd8e4ee, hair: 0x101418, hairStyle: 'long', armor: 0xdde8f2, trim: 0x8ab4d8, cloth: 0xe8f0f8, robe: true, eye: 0x6688cc, aura: 0xaaddff }, scale: 1.05 },
  kitsune: { painter: 'quad', pal: { fur: 0xd87830, tails: 3, tailTip: 0xfff0e0, eye: 0xffdd55, mane: 0xf0a050 }, scale: .9 },
  oni: { painter: 'human', pal: { skin: 0x9a3a2a, hair: 0x181010, armor: 0x5a2a1a, trim: 0xd4a94e, cloth: 0x3a2018, helmet: 'oni', hornColor: 0xe8dcc8, build: 'heavy', eye: 0xffcc33 }, scale: 1.5 },
  golem: { painter: 'golem', pal: { skin: 0x6a6a66, stone: 0x6a6a66, moss: 0x4a6a3a, glow: 0x66aaff, armor: 0x5a5a58, trim: 0x4a4a48, cloth: 0x4a4a46, helmet: 'none', build: 'heavy', eye: 0x66ccff }, scale: 1.6 },
  // ----- bosses -----
  kagami: { painter: 'human', pal: { skin: 0xc8ccd8, hair: 0x2a2438, armor: 0x3a3450, trim: 0xbb99ff, cloth: 0x2a2440, cloak: 0x4a3a6a, helmet: 'kabuto', metal: 0x8a8aa8, crest: 0xbb99ff, menpo: true, plate: true, aura: 0x9977ff, eye: 0xbb99ff }, scale: 1.45 },
  ganrin: { painter: 'human', pal: { skin: 0x8a2a1a, hair: 0x180c08, armor: 0x4a1810, trim: 0xff8844, cloth: 0x3a1408, helmet: 'oni', hornColor: 0xf0e8d8, build: 'heavy', plate: true, eye: 0xffaa22, aura: 0xff5522, metal: 0x6a4a3a }, scale: 2.0 },
  fubuki: { painter: 'human', pal: { skin: 0xe0ecf4, hair: 0x141a24, hairStyle: 'long', armor: 0xcfe0ee, trim: 0x7ab4e0, cloth: 0xe4eef8, robe: true, cloak: 0xbcd4e8, aura: 0x99ccff, eye: 0x88bbff, kimonoSleeves: true }, scale: 1.4 },
  shogun: { painter: 'human', pal: { skin: 0xb09070, hair: 0x0c0a08, armor: 0x14121a, trim: 0xd4a94e, cloth: 0x1a1622, cloak: 0x2a0a0a, helmet: 'kabuto', metal: 0x2a2630, crest: 0xd4a94e, menpo: true, plate: true, aura: 0x6633aa, eye: 0xcc44ff }, scale: 1.55 },
  // ----- NPC casts -----
  elder: { painter: 'human', pal: { skin: 0xc0a080, hair: 0xe8e4dc, armor: 0x5a5248, trim: 0x8a7a5a, cloth: 0x6a6258, robe: true, hairStyle: 'long', build: 'slim' }, scale: .95 },
  genzo: { painter: 'human', pal: { skin: 0xa87850, hair: 0x241a10, armor: 0x6a4a30, trim: 0xc87830, cloth: 0x4a3828, build: 'heavy', scarf: 0x8a4a2a }, scale: 1.08 },
  akemi: { painter: 'human', pal: { skin: 0xd0a878, hair: 0x2a1c14, armor: 0x7a5a8a, trim: 0xd4a94e, cloth: 0x8a6a9a, robe: true, kimonoSleeves: true, hairStyle: 'topknot' }, scale: .96 },
  kitsune_spirit: { painter: 'human', pal: { skin: 0xe8dcd0, hair: 0xf0ece4, armor: 0xf4f0e8, trim: 0xc8321e, cloth: 0xf8f4ec, robe: true, foxEars: true, hairStyle: 'long', aura: 0xffcc88, eye: 0xcc6633 }, scale: 1 },
  hunter_chief: { painter: 'human', pal: { skin: 0xa87848, hair: 0x3a2a18, armor: 0x5a4a30, trim: 0x8a6a3a, cloth: 0x4a3a26, fur: 0x8a7a5a, helmet: 'hood', hoodColor: 0x5a4a34, scarf: 0x7a5a3a }, scale: 1.1 },
  gravedigger: { painter: 'human', pal: { skin: 0x9a8a78, hair: 0x4a4438, armor: 0x2a2824, trim: 0x4a4438, cloth: 0x22201c, robe: true, helmet: 'hood', hoodColor: 0x2a2824, scarf: 0x3a3630 }, scale: 1 },
  child: { painter: 'human', pal: { skin: 0xd8b088, hair: 0x241a10, armor: 0x7a6a4a, trim: 0xa89060, cloth: 0x8a7a5a, build: 'tiny' }, scale: .95 },
  monk: { painter: 'human', pal: { skin: 0xb89878, hair: 0, armor: 0x8a6a3a, trim: 0x5a4222, cloth: 0x9a7a4a, robe: true, build: 'slim' }, scale: 1 },
  guard: { painter: 'human', pal: { skin: 0xb08860, hair: 0x201810, armor: 0x4a5a6a, trim: 0xc8b070, cloth: 0x3a4a58, helmet: 'kabuto', metal: 0x5a6a7a, plate: true }, scale: 1.04 },
  hunter: { painter: 'human', pal: { skin: 0xa87850, hair: 0x2a1e12, armor: 0x6a5a3a, trim: 0x9a7a4a, cloth: 0x5a4a30, scarf: 0x8a5a3a, fur: 0x7a6a4a }, scale: 1.05 },
  // trial + quest specials
  ember_champion: { painter: 'human', pal: { skin: 0x8a4a30, hair: 0x180c08, armor: 0x6a2a10, trim: 0xff9944, cloth: 0x4a1c08, helmet: 'horned', build: 'heavy', eye: 0xff8833, aura: 0xff6622, plate: true }, scale: 1.3 },
  mirror_shard: { painter: 'human', pal: { skin: 0xb8c4d8, hair: 0x2a2438, armor: 0x4a4468, trim: 0xbb99ff, cloth: 0x3a3450, eye: 0xbb99ff, aura: 0x9977ff }, scale: .9 },
  wolfspirit: { painter: 'quad', pal: { fur: 0x8899bb, tails: 1, eye: 0xaaddff, mane: 0xaabbdd }, scale: 1 },
  frost_wraith: { painter: 'human', pal: { skin: 0xc8dce8, hair: 0x24303c, armor: 0x9ab8cc, trim: 0x6a99bb, cloth: 0xa8c4d8, robe: true, aura: 0x88bbee, eye: 0x66aadd }, scale: 1.1 },
  oni_brute: { painter: 'human', pal: { skin: 0x6a3a5a, hair: 0x140c10, armor: 0x3a2030, trim: 0x8a4a6a, cloth: 0x2a1622, helmet: 'oni', hornColor: 0xd8c8b0, build: 'heavy', eye: 0xff6688 }, scale: 1.4 },
  raid_captain: { painter: 'human', pal: { skin: 0x9a7050, hair: 0x1c1410, armor: 0x5a3020, trim: 0xd4a94e, cloth: 0x4a2818, helmet: 'kabuto', metal: 0x6a5a4a, scarf: 0x8a2a1a }, scale: 1.12 },
};

// ============================================================
// SpriteSet — bakes and stores one character's sheets
// ============================================================
export class SpriteSet {
  constructor(charId, def) {
    this.charId = charId;
    this.def = def;
    this.scale = def.scale || 1;
    this.cellW = Math.ceil(CELL_W * this.scale);
    this.cellH = Math.ceil(CELL_H * this.scale);
    this.sheets = [];   // per dir: canvas
    this.baked = false;
  }
  bake(painterOverride) {
    if (this.baked) return this;
    const kind = painterOverride || this.def.painter || 'human';
    const W = MAXF * this.cellW, H = STATES.length * this.cellH;
    for (let d = 0; d < 8; d++) {
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      for (let si = 0; si < STATES.length; si++) {
        const st = STATES[si];
        const nf = FRAMES[st];
        for (let f = 0; f < nf; f++) {
          ctx.save();
          // scale for bosses: paint into cell at 1x then transform
          ctx.translate(f * this.cellW, si * this.cellH);
          if (this.scale !== 1) { ctx.scale(this.scale, this.scale); }
          const paint = kind === 'quad' ? paintQuadruped : kind === 'golem' ? paintGolem : paintHumanoid;
          paint(ctx, 0, 0, d, st, f, this.def.pal || {});
          ctx.restore();
        }
      }
      this.sheets.push(cv);
    }
    this.baked = true;
    return this;
  }
  frame(dir, state, f) {
    if (!this.baked) this.bake();
    const d = ((dir % 8) + 8) % 8;
    const nf = FRAMES[state] || 1;
    const fi = ((f % nf) + nf) % nf;
    return { sheet: this.sheets[d], x: fi * this.cellW, y: ROW[state] * this.cellH, w: this.cellW, h: this.cellH };
  }
}

// Player sheets are re-baked whenever the loadout changes.
export function bakePlayer(charId, pal, scale = 1) {
  const set = new SpriteSet(charId, { painter: 'human', pal, scale });
  return set.bake();
}

// ============================================================
// World prop baking — trees, rocks, buildings, decorations
// ============================================================
const propCache = new Map();
function cached(key, w, h, paint) {
  if (propCache.has(key)) return propCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  paint(ctx, w, h);
  const entry = { cv, w, h };
  propCache.set(key, entry);
  return entry;
}

export const PROPS = {
  sakura: () => cached('sakura', 46, 52, (c, w, h) => {
    // trunk
    linePx(c, w / 2, h - 2, w / 2 - 1, h * .45, 0x4a3524, 4);
    linePx(c, w / 2 - 1, h * .6, w / 2 - 8, h * .4, 0x4a3524, 2.4);
    linePx(c, w / 2, h * .55, w / 2 + 9, h * .38, 0x4a3524, 2.4);
    // canopy: layered pink blobs
    const blobs = [[w / 2, h * .3, 15], [w / 2 - 12, h * .38, 10], [w / 2 + 12, h * .36, 11], [w / 2 - 6, h * .2, 9], [w / 2 + 7, h * .19, 8], [w / 2, h * .44, 9]];
    for (const [bx, by, r] of blobs) ellipsePx(c, bx, by, r, r * .78, 0xd98bb0);
    for (const [bx, by, r] of blobs) ellipsePx(c, bx - 2, by - 2, r * .62, r * .5, 0xeaa8c4);
    for (let i = 0; i < 26; i++) { const a = i * 2.4; P(c, w / 2 + Math.cos(a) * (6 + i % 13), h * .3 + Math.sin(a * 1.7) * (4 + i % 9), 1.4, 1.4, i % 3 ? 0xf4c4d8 : 0xc46a94); }
  }),
  pine: () => cached('pine', 34, 56, (c, w, h) => {
    P(c, w / 2 - 2, h - 8, 4, 8, 0x4a3524);
    for (let i = 0; i < 4; i++) {
      const y = h - 8 - i * 11, ww = 15 - i * 3;
      for (let r = 0; r < 12; r++) {
        const t = r / 12, lw = ww * (1 - t * .8);
        P(c, w / 2 - lw, y - r, lw * 2, 1.2, r % 3 ? 0x2a4a34 : 0x1e3a28);
      }
      if (i < 2) { P(c, w / 2 - ww * .6, y - 9, ww * .5, 2, 0xe8eef4); } // snow caps
    }
  }),
  bamboo: (sway = 0) => cached('bamboo' + sway, 26, 60, (c, w, h) => {
    const offs = [0, 1.5, 3][sway] || 0;
    for (let i = 0; i < 3; i++) {
      const x = 5 + i * 8 + (i === 1 ? offs : 0);
      P(c, x, 6, 2.4, h - 8, i === 1 ? 0x7aa05a : 0x6a9450);
      for (let s = 0; s < 5; s++) P(c, x - .6, 10 + s * 11, 3.6, 1.2, 0x4a6a38);
      // leaves
      linePx(c, x + 1, 12, x + 7 + (i === 1 ? offs : 0), 7, 0x8ab468, 1.6);
      linePx(c, x + 1, 22, x - 6, 17, 0x7aa458, 1.6);
      linePx(c, x + 1, 32, x + 8, 27, 0x8ab468, 1.4);
    }
  }),
  deadTree: () => cached('dead', 40, 48, (c, w, h) => {
    linePx(c, w / 2, h - 2, w / 2 + 2, h * .4, 0x3a322a, 4);
    linePx(c, w / 2 + 1, h * .55, w / 2 - 10, h * .3, 0x3a322a, 2.2);
    linePx(c, w / 2 - 5, h * .42, w / 2 - 12, h * .42, 0x3a322a, 1.6);
    linePx(c, w / 2 + 1, h * .5, w / 2 + 12, h * .26, 0x3a322a, 2.2);
    linePx(c, w / 2 + 7, h * .36, w / 2 + 10, h * .18, 0x3a322a, 1.4);
    linePx(c, w / 2 + 2, h * .4, w / 2 + 3, h * .14, 0x3a322a, 2);
  }),
  maple: () => cached('maple', 40, 46, (c, w, h) => {
    linePx(c, w / 2, h - 2, w / 2, h * .5, 0x4a3020, 3.6);
    const blobs = [[w / 2, h * .3, 13], [w / 2 - 10, h * .38, 9], [w / 2 + 10, h * .37, 9], [w / 2, h * .18, 8]];
    for (const [bx, by, r] of blobs) ellipsePx(c, bx, by, r, r * .8, 0xc05a28);
    for (const [bx, by, r] of blobs) ellipsePx(c, bx - 2, by - 2, r * .6, r * .48, 0xe07a38);
  }),
  rock: () => cached('rock', 26, 20, (c, w, h) => {
    ellipsePx(c, w / 2, h - 7, 11, 7, 0x6a6a68);
    ellipsePx(c, w / 2 - 3, h - 10, 7, 4.5, 0x82827e);
    ellipsePx(c, w / 2 + 5, h - 5, 5, 3, 0x55554f);
    P(c, w / 2 - 6, h - 12, 4, 1.4, 0x9a9a94);
  }),
  snowRock: () => cached('snowrock', 26, 20, (c, w, h) => {
    ellipsePx(c, w / 2, h - 7, 11, 7, 0x6a6a70);
    ellipsePx(c, w / 2 - 2, h - 10, 8, 4.5, 0xe8eef6);
    ellipsePx(c, w / 2 + 6, h - 6, 4, 2.6, 0xd4dde8);
  }),
  iceShard: () => cached('ice', 18, 30, (c, w, h) => {
    for (let i = 0; i < 3; i++) {
      const x = 4 + i * 5, hh = 16 + (i === 1 ? 10 : i * 3);
      for (let r = 0; r < hh; r++) { const ww = (hh - r) * .22; P(c, x - ww, h - 4 - r, ww * 2, 1.1, r % 4 ? 0xa8d4ee : 0x88b8dc); }
      P(c, x - .5, h - 4 - hh, 1, 3, 0xd8f0ff);
    }
  }),
  house: (big = false) => cached('house' + big, big ? 92 : 64, big ? 66 : 50, (c, w, h) => {
    const wallC = 0x8a7458, wallD = 0x6a5840, roofC = 0x4a4a52, roofL = 0x5e5e68;
    // walls
    P(c, 4, h * .45, w - 8, h * .55 - 2, wallC);
    P(c, 4, h * .45, w - 8, 3, wallD);
    for (let i = 0; i < (big ? 5 : 3); i++) P(c, 8 + i * (w - 16) / (big ? 4 : 2), h * .62, big ? 7 : 6, big ? 9 : 7, 0x2a2018); // windows/doors
    P(c, w / 2 - (big ? 6 : 5), h * .58, big ? 12 : 10, h * .42 - 2, 0x3a2c1e); // door
    P(c, w / 2 - (big ? 6 : 5), h * .58, big ? 12 : 10, 1.6, 0xd4a94e);
    // roof (pagoda-ish, overhang)
    for (let r = 0; r < h * .45; r++) {
      const t = r / (h * .45);
      const ww = (w * .5 + 6) * (1 - t * .75) + 4;
      P(c, w / 2 - ww, r, ww * 2, 1.2, r % 5 < 2 ? roofL : roofC);
    }
    P(c, 0, h * .43, w, 3, 0x3a3a42);       // eave shadow line
    P(c, w / 2 - 3, 0, 6, 3, roofC);          // ridge
    // moss patches on old roofs
    if (!big) { P(c, w * .25, h * .18, 6, 2, 0x4a6a3a); P(c, w * .68, h * .3, 5, 2, 0x4a6a3a); }
  }),
  shrineHall: () => cached('shrineHall', 84, 62, (c, w, h) => {
    // vermilion shrine hall
    P(c, 6, h * .5, w - 12, h * .5 - 2, 0xa83a24);
    P(c, 6, h * .5, w - 12, 2.6, 0x7a2a18);
    for (let i = 0; i < 4; i++) P(c, 12 + i * (w - 24) / 3 - 2, h * .55, 4, h * .45 - 4, 0xc8492e); // pillars
    P(c, w / 2 - 9, h * .6, 18, h * .4 - 4, 0x2a1c12); // dark interior
    P(c, w / 2 - 9, h * .6, 18, 2, 0xd4a94e);
    for (let r = 0; r < h * .5; r++) { const t = r / (h * .5); const ww = (w * .5 + 8) * (1 - t * .7) + 6; P(c, w / 2 - ww, r, ww * 2, 1.2, r % 6 < 2 ? 0x3a3a44 : 0x2c2c34); }
    P(c, 0, h * .48, w, 3.4, 0x24242c);
    // chigi crosses on ridge
    linePx(c, w / 2 - 5, 6, w / 2 - 9, 0, 0x2c2c34, 2); linePx(c, w / 2 + 5, 6, w / 2 + 9, 0, 0x2c2c34, 2);
    // shimenawa rope
    P(c, w * .18, h * .55, w * .64, 2.4, 0xc8b070);
    for (let i = 0; i < 4; i++) P(c, w * .22 + i * w * .16, h * .55 + 2, 1.6, 4, 0xf0ece0);
  }),
  torii: () => cached('torii', 44, 48, (c, w, h) => {
    const red = 0xc0392b, redD = 0x8a2a1e;
    P(c, 6, 8, 4, h - 10, red); P(c, w - 10, 8, 4, h - 10, red);
    P(c, 6, 8, 4, h - 10, red); // repaint for solidity
    P(c, 2, 4, w - 4, 4, red);       // kasagi
    P(c, 0, 2, w, 3, redD);
    P(c, 5, 12, w - 10, 3, red);     // nuki
    P(c, w / 2 - 2, 6, 4, 7, redD);
    P(c, 4, h - 3, 8, 3, 0x555550); P(c, w - 12, h - 3, 8, 3, 0x555550); // stone bases
  }),
  stoneLantern: (lit = true) => cached('lantern' + lit, 16, 30, (c, w, h) => {
    P(c, w / 2 - 3, h - 4, 6, 4, 0x6a6a64);       // base
    P(c, w / 2 - 1.6, h - 14, 3.2, 10, 0x7a7a74); // pillar
    P(c, w / 2 - 5, h - 17, 10, 3.4, 0x8a8a82);   // platform
    P(c, w / 2 - 4.4, h - 24, 8.8, 7, lit ? 0xffd98a : 0x55554e); // firebox
    if (lit) { P(c, w / 2 - 2.6, h - 22.6, 5.2, 4.4, 0xffb347); P(c, w / 2 - 1, h - 21.6, 2, 2.4, 0xfff0c0); }
    P(c, w / 2 - 6, h - 27, 12, 3, 0x6a6a64);     // roof
    P(c, w / 2 - 2, h - 29.4, 4, 2.6, 0x7a7a74);
  }),
  chest: (open = false) => cached('chest' + open, 20, 16, (c, w, h) => {
    P(c, 1, open ? 6 : 3, w - 2, h - (open ? 6 : 3) - 1, 0x6a4a28);
    P(c, 1, open ? 6 : 3, w - 2, 2, 0x8a6a3a);
    for (let i = 0; i < 3; i++) P(c, 3 + i * 6, open ? 6 : 3, 2, h - (open ? 6 : 3) - 1, 0xd4a94e);
    if (open) {
      P(c, 1, 1, w - 2, 5, 0x5a3a1e); // raised lid
      P(c, 2, 4, w - 4, 2, 0xffd977);  // glow inside
      P(c, 4, 3, 3, 2, 0xfff0c0);
    } else {
      P(c, w / 2 - 2, h - 8, 4, 3, 0xd4a94e); // lock
    }
  }),
  campfire: (f = 0) => cached('fire' + f, 18, 16, (c, w, h) => {
    P(c, 2, h - 3, w - 4, 2.4, 0x4a3a2a);
    linePx(c, 3, h - 3, w / 2, h - 7, 0x3a2c1e, 2); linePx(c, w - 3, h - 3, w / 2, h - 7, 0x3a2c1e, 2);
    const fl = [[0, 7, 0xff7722], [1, 9, 0xff9933], [2, 8, 0xffbb44]][f % 3];
    ellipsePx(c, w / 2, h - 6 - fl[1] * .3, fl[0] + 2.6, fl[1] * .55, fl[2]);
    ellipsePx(c, w / 2, h - 6 - fl[1] * .22, fl[0] * .55 + 1, fl[1] * .34, 0xffe08a);
    ellipsePx(c, w / 2, h - 5.6, 1.6, 1.4, 0xfff4d0);
  }),
  caveMouth: () => cached('cave', 64, 44, (c, w, h) => {
    ellipsePx(c, w / 2, h * .62, w * .48, h * .5, 0x55534e);
    ellipsePx(c, w / 2, h * .66, w * .34, h * .4, 0x3a3834);
    ellipsePx(c, w / 2, h * .7, w * .24, h * .33, 0x14120f);
    for (let i = 0; i < 9; i++) { const a = Math.PI + i * .34; P(c, w / 2 + Math.cos(a) * w * .3, h * .5 + Math.sin(a) * h * .16, 3, 5, 0x6a6862); } // rocks
    P(c, w * .2, h * .3, 6, 3, 0x4a6a3a); P(c, w * .72, h * .34, 7, 3, 0x4a6a3a); // moss
  }),
  castleGate: () => cached('gate', 96, 84, (c, w, h) => {
    // stone walls
    P(c, 0, h * .3, w, h * .7, 0x4a4a48);
    for (let r = 0; r < 8; r++) for (let i = 0; i < 12; i++) P(c, i * 8 + (r % 2) * 4, h * .3 + r * 7, 7, 6, (r + i) % 3 ? 0x52524e : 0x46463f);
    // gate arch
    P(c, w / 2 - 14, h * .45, 28, h * .55, 0x2a2018);
    ellipsePx(c, w / 2, h * .46, 14, 8, 0x2a2018);
    for (let i = 0; i < 5; i++) P(c, w / 2 - 12 + i * 6, h * .5, 4, h * .5, 0x3a2c1e); // door planks
    P(c, w / 2 - 14, h * .62, 28, 2, 0x8a7a5a); P(c, w / 2 - 14, h * .78, 28, 2, 0x8a7a5a); // bands
    // roof over gate
    for (let r = 0; r < h * .3; r++) { const t = r / (h * .3); const ww = (w * .5 + 10) * (1 - t * .55); P(c, w / 2 - ww, r * .9, ww * 2, 1.2, r % 5 < 2 ? 0x3a3a44 : 0x2c2c34); }
    P(c, 0, h * .28, w, 3, 0x24242c);
    // demon masks on walls
    ellipsePx(c, w * .18, h * .42, 5, 5, 0xd8d0c0); P(c, w * .18 - 2.6, h * .42 - 1, 1.6, 1.6, 0x8a2a1a); P(c, w * .18 + 1, h * .42 - 1, 1.6, 1.6, 0x8a2a1a);
    ellipsePx(c, w * .82, h * .42, 5, 5, 0xd8d0c0); P(c, w * .82 - 2.6, h * .42 - 1, 1.6, 1.6, 0x8a2a1a); P(c, w * .82 + 1, h * .42 - 1, 1.6, 1.6, 0x8a2a1a);
  }),
  keep: () => cached('keep', 150, 120, (c, w, h) => {
    // multi-tier castle keep, dark wood + white walls + gold trim
    const tiers = [[w * .86, h * .34], [w * .66, h * .26], [w * .46, h * .2]];
    let y = h;
    for (let i = 0; i < tiers.length; i++) {
      const [tw, th] = tiers[i];
      y -= th;
      P(c, w / 2 - tw / 2 + 6, y + th * .3, tw - 12, th * .7, i % 2 ? 0xe8e2d4 : 0x2a2620); // wall
      for (let r = 0; r < th * .3; r++) { const t = r / (th * .3); const ww = (tw / 2 + 8) * (1 - t * .5); P(c, w / 2 - ww, y + r, ww * 2, 1.2, r % 4 < 2 ? 0x3a3a44 : 0x2a2a32); }
      P(c, w / 2 - tw / 2 - 2, y + th * .3 - 2, tw + 4, 2.6, 0x1e1e26);
      // windows
      const nw = 3 + i;
      for (let k = 0; k < nw; k++) P(c, w / 2 - tw / 2 + 12 + k * (tw - 24) / Math.max(1, nw - 1) - 2, y + th * .48, 4, 5, 0x14100c);
    }
    // golden shachi on top
    P(c, w / 2 - 8, y - 6, 16, 3, 0xd4a94e);
    linePx(c, w / 2 - 6, y - 6, w / 2 - 10, y - 14, 0xd4a94e, 2); linePx(c, w / 2 + 6, y - 6, w / 2 + 10, y - 14, 0xd4a94e, 2);
    // base stones
    P(c, 0, h - 8, w, 8, 0x4a4a46);
    for (let i = 0; i < 14; i++) P(c, i * 11, h - 8 + (i % 2) * 3, 9, 5, 0x55554e);
  }),
  fence: () => cached('fence', 40, 14, (c, w, h) => {
    for (let i = 0; i < 4; i++) P(c, 2 + i * 11, 2, 2.6, h - 4, 0x6a5a40);
    P(c, 0, 4, w, 2, 0x7a6a4a); P(c, 0, 9, w, 2, 0x6a5a40);
  }),
  bridge: (w2 = 48) => cached('bridge' + w2, w2, 22, (c, w, h) => {
    P(c, 0, 4, w, h - 8, 0x7a5a38);
    for (let i = 0; i < w / 6; i++) P(c, i * 6, 4, 4, h - 8, i % 2 ? 0x8a6a44 : 0x6a4e30);
    P(c, 0, 2, w, 2.6, 0xc0392b); P(c, 0, h - 4.6, w, 2.6, 0xc0392b); // vermilion rails
    for (let i = 0; i < w / 10; i++) { P(c, i * 10 + 2, 0, 2.4, 6, 0xa83224); P(c, i * 10 + 2, h - 6, 2.4, 6, 0xa83224); }
  }),
  grave: () => cached('grave', 16, 20, (c, w, h) => {
    P(c, w / 2 - 5, h - 10, 10, 10, 0x6a6a64);
    ellipsePx(c, w / 2, h - 10, 5, 3.4, 0x7a7a72);
    P(c, w / 2 - 3.4, h - 8, 6.8, 1.2, 0x4a4a44); P(c, w / 2 - 2.6, h - 5.4, 5.2, 1.2, 0x4a4a44);
    P(c, 2, h - 2.6, w - 4, 2.6, 0x4a5a3a);
  }),
  stele: () => cached('stele', 18, 28, (c, w, h) => {
    P(c, w / 2 - 6, h - 4, 12, 4, 0x5a5a54);
    P(c, w / 2 - 4.4, 4, 8.8, h - 8, 0x6e6e66);
    ellipsePx(c, w / 2, 4, 4.4, 2.6, 0x7a7a72);
    for (let i = 0; i < 4; i++) P(c, w / 2 - 2, 8 + i * 4, 4, 1.6, 0x3a3a36); //刻 marks
  }),
  crate: () => cached('crate', 18, 16, (c, w, h) => {
    P(c, 1, 2, w - 2, h - 3, 0x7a5c38);
    P(c, 1, 2, w - 2, 2, 0x94744a);
    linePx(c, 2, 3, w - 3, h - 2, 0x5c4226, 1.6); linePx(c, w - 3, 3, 2, h - 2, 0x5c4226, 1.6);
  }),
  tent: () => cached('tent', 44, 34, (c, w, h) => {
    for (let r = 0; r < h - 4; r++) { const t = r / (h - 4); const ww = 4 + t * (w / 2 - 4); P(c, w / 2 - ww, r + 2, ww * 2, 1.2, r % 6 < 2 ? 0x8a7a5a : 0x7a6a4a); }
    P(c, w / 2 - 5, h * .5, 10, h * .5 - 4, 0x3a3020);
    linePx(c, w / 2, 0, w / 2, 4, 0x4a3a26, 2);
  }),
  banner: (f = 0) => cached('banner' + f, 14, 40, (c, w, h) => {
    P(c, 1, 0, 2.4, h, 0x4a3a26);
    const sway = [0, 1.4, .6, 1.8][f % 4];
    P(c, 3, 2, 8 + sway, 24, 0x8a2a1e);
    P(c, 3, 2, 8 + sway, 3, 0xd4a94e);
    ellipsePx(c, 7 + sway * .5, 13, 3, 3.4, 0xf0e8d8); // crest
    P(c, 6 + sway * .5, 10, 2.4, 6, 0x1a1410);
  }),
  portal: (f = 0) => cached('portal' + f, 34, 44, (c, w, h) => {
    const cols = [0x66d9e8, 0x88eeff, 0x55c8dd, 0x99f4ff];
    for (let i = 0; i < 3; i++) {
      ringPx(c, w / 2, h * .55, 8 + i * 4 + (f % 2), rgba(cols[(i + f) % 4], .8 - i * .2), 2);
    }
    ellipsePx(c, w / 2, h * .55, 6 + (f % 2), 8 + (f % 2), rgba(0x66d9e8, .25));
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + f * .4; P(c, w / 2 + Math.cos(a) * 13, h * .55 + Math.sin(a) * 15, 1.6, 1.6, 0xccf4ff); }
    P(c, w / 2 - 8, h - 5, 16, 4, 0x4a4a52); // stone base
  }),
  cat: (f = 0) => cached('cat' + f, 14, 12, (c, w, h) => {
    const g = 0x2a2420;
    ellipsePx(c, w / 2 - 1, h - 5, 4.6, 2.8, g);           // body
    ellipsePx(c, w / 2 + 3.4, h - 7.4, 2.6, 2.4, g);       // head
    linePx(c, w / 2 + 2, h - 9.6, w / 2 + 1.6, h - 11.4, g, 1.2);
    linePx(c, w / 2 + 4.6, h - 9.6, w / 2 + 5, h - 11.4, g, 1.2);
    P(c, w / 2 + 2.6, h - 7.8, .9, .9, 0xffcc44); P(c, w / 2 + 4.2, h - 7.8, .9, .9, 0xffcc44);
    const tailUp = [0, -2, -3.4, -2][f % 4];
    linePx(c, w / 2 - 5, h - 5.4, w / 2 - 7.4, h - 7 + tailUp, g, 1.3);
    P(c, w / 2 + 1.6, h - 6.2, 3.6, 1.2, 0xc8321e);        // collar
  }),
  mochi: () => cached('mochi', 12, 12, (c, w, h) => {
    ellipsePx(c, w / 2, h - 4, 4.4, 3, 0xf4f0e4);
    ellipsePx(c, w / 2 - 1.2, h - 5.4, 2.4, 1.6, 0xfffbf0);
    P(c, w / 2 + 1, h - 4.6, 1.6, 1.6, 0xd8688a);
  }),
  scrollPickup: () => cached('scrollP', 14, 12, (c, w, h) => {
    P(c, 2, 3, w - 4, 6, 0xe8dcc0);
    P(c, 1, 2, 2.4, 8, 0x8a5a30); P(c, w - 3.4, 2, 2.4, 8, 0x8a5a30);
    P(c, 4, 5, w - 8, 1.2, 0xa83224);
  }),
  shard: () => cached('shard', 14, 20, (c, w, h) => {
    for (let r = 0; r < 12; r++) { const ww = 4.4 * (1 - r / 13); P(c, w / 2 - ww, 3 + r, ww * 2, 1.1, r % 3 ? 0xbb99ff : 0x9977ee); }
    P(c, w / 2 - 1, 4, 2, 3, 0xe4d8ff);
    P(c, w / 2 - 4, h - 4, 8, 3, 0x4a4458);
  }),
  bush: () => cached('bush', 22, 14, (c, w, h) => {
    ellipsePx(c, w / 2, h - 6, 9, 5, 0x3a5a34);
    ellipsePx(c, w / 2 - 4, h - 7.4, 5, 3.4, 0x46693e);
    ellipsePx(c, w / 2 + 4, h - 7, 4.6, 3, 0x33512e);
    P(c, w / 2 - 2, h - 9, 1.4, 1.4, 0xc85a7a); P(c, w / 2 + 3, h - 8, 1.4, 1.4, 0xd4798f);
  }),
  snowBush: () => cached('snowBush', 22, 14, (c, w, h) => {
    ellipsePx(c, w / 2, h - 6, 9, 5, 0x4a5a52);
    ellipsePx(c, w / 2 - 3, h - 8, 6, 3.4, 0xe4ecf2);
    ellipsePx(c, w / 2 + 5, h - 7, 4, 2.6, 0xd0dae4);
  }),
  reeds: () => cached('reeds', 20, 18, (c, w, h) => {
    for (let i = 0; i < 5; i++) { const x = 3 + i * 3.4; linePx(c, x, h - 2, x + (i % 2 ? 2 : -2), 3 + (i % 3) * 2, 0x8a9456, 1.2); P(c, x + (i % 2 ? 2 : -2), 2 + (i % 3) * 2, 1.6, 3, 0x6a7440); }
  }),
  stall: () => cached('stall', 46, 34, (c, w, h) => {
    P(c, 2, h * .5, w - 4, h * .5 - 2, 0x7a5c38);
    P(c, 2, h * .5, w - 4, 2.4, 0x94744a);
    for (let i = 0; i < 6; i++) P(c, 4 + i * 7, h * .62, 5, 4, [0xc85a5a, 0xd4a94e, 0x7aa05a][i % 3]); // goods
    // striped awning
    for (let i = 0; i < 8; i++) P(c, i * (w / 8), 2, w / 8, 6, i % 2 ? 0xc8492e : 0xe8dcc0);
    P(c, 0, 8, w, 2, 0x8a6a44);
    P(c, 2, 8, 2, h - 10, 0x5c4226); P(c, w - 4, 8, 2, h - 10, 0x5c4226);
  }),
  forge: () => cached('forge', 56, 48, (c, w, h) => {
    // stone forge with chimney
    P(c, 6, h * .4, w - 12, h * .6 - 2, 0x5a544c);
    for (let r = 0; r < 5; r++) for (let i = 0; i < 6; i++) P(c, 8 + i * 8 + (r % 2) * 3, h * .42 + r * 6, 7, 5, (r + i) % 2 ? 0x625c52 : 0x544e46);
    P(c, w - 18, 0, 9, h * .45, 0x4a443c);  // chimney
    P(c, w - 19.4, 0, 11.8, 3, 0x3a352e);
    P(c, w / 2 - 8, h * .62, 16, h * .38 - 2, 0x1c120a); // mouth
    ellipsePx(c, w / 2, h * .72, 6, 5, 0xff7722);
    ellipsePx(c, w / 2, h * .74, 4, 3.4, 0xffbb44);
    ellipsePx(c, w / 2, h * .76, 2, 1.8, 0xffee99);
    P(c, 4, h * .4, w - 8, 3, 0x3a352e); // lintel
  }),
  altar: (kind = 'mirror') => cached('altar' + kind, 30, 30, (c, w, h) => {
    P(c, w / 2 - 10, h - 8, 20, 8, 0x5a5a60);
    P(c, w / 2 - 7, h - 14, 14, 6, 0x6a6a72);
    P(c, w / 2 - 8, h - 16, 16, 2.6, 0x7a7a84);
    if (kind === 'mirror') { ellipsePx(c, w / 2, h - 22, 6, 7, 0x8a8aa8); ellipsePx(c, w / 2, h - 22, 4.4, 5.4, 0xc4d4ee); P(c, w / 2 - 2, h - 25, 2, 3, 0xf0f6ff); }
    if (kind === 'oni') { ellipsePx(c, w / 2, h - 21, 6, 6, 0x8a2a1a); ellipsePx(c, w / 2, h - 21, 4, 4, 0xff8844); P(c, w / 2 - 1, h - 23, 2, 4, 0xffdd66); }
    if (kind === 'trial') { ringPx(c, w / 2, h - 20, 7, 0xff9944, 1.6); ellipsePx(c, w / 2, h - 20, 3, 3, 0xffcc66); }
  }),
  trapCage: () => cached('cage', 26, 22, (c, w, h) => {
    P(c, 2, h - 4, w - 4, 3, 0x4a3a26);
    for (let i = 0; i < 6; i++) P(c, 3 + i * 4, 3, 1.6, h - 7, 0x6a5a3a);
    P(c, 2, 2, w - 4, 2, 0x5c4a2e);
    ellipsePx(c, w / 2, 2, 8, 2.4, 0x5c4a2e);
  }),
};

// aliases + small extras used by the 2D world renderer
PROPS.houseBig = () => PROPS.house(true);
PROPS.chestOpen = () => PROPS.chest(true);
PROPS.altarOni = () => PROPS.altar('oni');
PROPS.altarTrial = () => PROPS.altar('trial');
PROPS.foxStatue = () => cached('foxStatue', 20, 26, (c, w, h) => {
  P(c, w / 2 - 6, h - 4, 12, 4, 0x6a6a64);           // plinth
  ellipsePx(c, w / 2, h - 9, 5, 5.5, 0x8a8a82);       // body
  ellipsePx(c, w / 2, h - 15, 3.4, 3, 0x9a9a90);      // head
  linePx(c, w / 2 - 2.4, h - 17, w / 2 - 3.4, h - 21, 0x9a9a90, 1.6); // ears
  linePx(c, w / 2 + 2.4, h - 17, w / 2 + 3.4, h - 21, 0x9a9a90, 1.6);
  P(c, w / 2 - 1.4, h - 15.4, 1, 1, 0xc8321e);
  P(c, w / 2 + .6, h - 15.4, 1, 1, 0xc8321e);
  P(c, w / 2 - 5, h - 10, 3, 1.4, 0x4a6a3a);          // moss
});
PROPS.wallSeg = () => cached('wallSeg', 34, 26, (c, w, h) => {
  for (let r = 0; r < 5; r++) for (let i = 0; i < 5; i++) {
    P(c, i * 7 + (r % 2) * 3, r * 4.6 + 2, 6.4, 4.2, (r + i) % 3 ? 0x52524e : 0x46463f);
  }
  P(c, 0, 0, w, 3, 0x3a3a36);            // coping stones
  P(c, 2, h - 3, w - 4, 3, 0x3e3e38);    // base shadow
  P(c, w * .3, 5, 4, 2, 0x4a6a3a);       // moss
});
PROPS.grassTuft = () => cached('grassTuft', 14, 8, (c, w, h) => {
  for (let i = 0; i < 5; i++) {
    const x = 2 + i * 2.4, hh = 4 + (i % 3) * 1.6;
    linePx(c, x, h - 1, x + (i % 2 ? 1.6 : -1.6), h - 1 - hh, i % 2 ? 0x54743f : 0x46643a, 1);
  }
});
PROPS.wallTop = () => cached('wallTop', 34, 12, (c, w, h) => {
  // crenellated wall crown
  P(c, 0, h - 5, w, 5, 0x3a3a36);
  for (let i = 0; i < 5; i++) P(c, i * 7 + 1, 1, 5, h - 5, (i % 2 ? 0x46463f : 0x52524e));
  P(c, 2, h - 6, w - 4, 2, 0x2e2e2a);
});
PROPS.tower = () => cached('tower', 40, 64, (c, w, h) => {
  // gatehouse tower: stone shaft, tile roof, banner pole
  for (let r = 0; r < 9; r++) for (let i = 0; i < 6; i++) {
    P(c, i * 6.4 + (r % 2) * 3, r * 5.4 + 14, 6, 5, (r + i) % 3 ? 0x4c4c48 : 0x40403c);
  }
  // roof: curved tile cap
  c.fillStyle = 0x2c3038 ? '#2c3038' : '#2c3038';
  c.beginPath();
  c.moveTo(0, 16); c.quadraticCurveTo(w / 2, -6, w, 16); c.lineTo(w - 4, 18); c.quadraticCurveTo(w / 2, 0, 4, 18);
  c.closePath(); c.fill();
  P(c, 4, 16, w - 8, 3, '#24282e');
  P(c, w / 2 - 1, 2, 2, 8, '#3a3226');           // pole
  P(c, w / 2 + 1, 3, 7, 5, '#8a2a1a');           // banner
  P(c, 6, h - 6, w - 12, 6, '#33332e');          // base shadow
  P(c, w / 2 - 4, h - 16, 8, 12, '#1a1614');     // door
});
PROPS.monolith = () => cached('monolith', 22, 44, (c, w, h) => {
  // tall standing stone, mossy base, faint rune
  c.fillStyle = '#4a4a46';
  c.beginPath();
  c.moveTo(5, h - 2); c.lineTo(4, 8); c.lineTo(9, 2); c.lineTo(16, 4); c.lineTo(18, h - 2);
  c.closePath(); c.fill();
  c.fillStyle = '#5a5a54';
  c.beginPath(); c.moveTo(6, h - 2); c.lineTo(5.5, 9); c.lineTo(9, 4); c.lineTo(11, h - 2); c.closePath(); c.fill();
  c.fillStyle = '#3a3a36';
  c.fillRect(4, h - 5, 14, 3);
  P(c, 9, 14, 4, 1.4, 0x6a5aa0); P(c, 10, 18, 2, 3, 0x6a5aa0); P(c, 9, 24, 4, 1.2, 0x6a5aa0); // runes
  P(c, 5, h - 8, 5, 2, 0x3a5230);  // moss
});
PROPS.grass = PROPS.grassTuft;

export function getProp(name, ...args) {
  const fn = PROPS[name];
  if (!fn) return null;
  return fn(...args);
}