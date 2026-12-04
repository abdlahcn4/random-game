// ============================================================
// actor.js — 2D sprite actor with the SAME api surface as the
// old 3D rigs (root/position, play(), setSpecial(), move,
// bladeTip, dissolve…), so player/enemies/npcs/game logic keep
// working unchanged. Everything it draws is flat pixel art.
// ============================================================
import { Vec3, dirFromYaw, rgba } from './vec.js';
import { dirOf, poseFor, FRAMES, STATES } from './sprites.js';
import { clamp } from './util.js';

// weapon visuals drawn live (not baked) so swings can be long + smooth
export const WEAPONS_2D = {
  katana: { len: 2.5, color: 0xd8dce2, edge: 0xf4f8ff, hilt: 0x2a1c14, guard: 0xd4a94e, curve: .18 },
  odachi: { len: 3.1, color: 0xc8ccd8, edge: 0xeef4ff, hilt: 0x1c1410, guard: 0x8a7a5a, curve: .22 },
  dual: { len: 1.9, color: 0xd8dce2, edge: 0xf4f8ff, hilt: 0x241812, guard: 0x8a8f98, curve: .12 },
  spear: { len: 3.7, color: 0x8a6a44, edge: 0xd8dce2, hilt: 0x6a4e30, guard: 0x4a4a48, curve: 0, thrust: true },
  club: { len: 2.2, color: 0x6a5a48, edge: 0x8a7a62, hilt: 0x4a3a2a, guard: 0x3a3226, curve: 0, blunt: true },
  fists: { len: .4, color: 0, edge: 0, hilt: 0, guard: 0, curve: 0, none: true },
};
// attack track tables per weapon type (shared with player/enemies)
export const WEAPON_MOVES = {
  katana: ['slashDown', 'slashSide', 'thrust', 'slashDown'],
  dual: ['slashSide', 'slashDown', 'spin', 'thrust'],
  spear: ['thrust', 'thrust', 'slashSide', 'thrust'],
  odachi: ['smash', 'overhead', 'slashSide', 'smash'],
  club: ['smash', 'smash', 'overhead', 'spin'],
  fists: ['slashSide', 'slashDown', 'thrust', 'slashSide'],
};

// map legacy 3D attack tracks → 2D animation states
const TRACK_MAP = {
  slashDown: 'atk1', slashSide: 'atk2', thrust: 'atk2', smash: 'heavy', overhead: 'heavy',
  spin: 'atk3', swing: 'atk1', swingHeavy: 'heavy', cast: 'cast', roll: 'roll',
  hit: 'hit', stagger: 'stagger', bow: 'bow', block: 'block', jump: 'jump', swim: 'swim', death: 'death',
};
const TRACK_DUR = { atk1: .34, atk2: .3, atk3: .5, heavy: .62, cast: .7, roll: .5, jump: .5, death: 1.1, bow: 1.2, hit: .25, stagger: .9, parry: .3, special: .6, block: 1, swim: 1 };

export class SpriteActor {
  constructor(spriteSet, x = 0, z = 0, opts = {}) {
    this.set = spriteSet;
    this.pos = new Vec3(x, 0, z);
    this.root = {
      position: this.pos,
      rotation: { x: 0, y: opts.yaw || 0, z: 0 },
      visible: true,
      add: () => {},           // 2D: attachments handled by draw hooks
      remove: () => {},
    };
    this.pivot = { position: { set: () => {} }, rotation: { set: () => {} }, scale: { set: () => {} } };
    this.bones = { handR: {}, handL: {}, head: {} };
    this.move = { speed: 0, maxSpeed: opts.maxSpeed || 6, moving: false, grounded: true, swim: false };
    this.mode = 'locomotion';
    this.build = opts.build || 'human';
    this.trim = opts.trim || 0x5a1810;
    this.weapon = null;
    this.weapon2 = null;
    this.special = null;
    this.state = null;         // one-shot anim state (null = locomotion)
    this.stateT = 0;
    this.stateDur = 0;
    this.clock = Math.random() * 4;
    this.flashT = 0;
    this.flashColor = '#ffffff';
    this.dissolve = null;
    this.alpha = 1;
    this.scaleY = 1;           // squash & stretch
    this.jitter = 0;
    this._lastX = x; this._lastZ = z;
    this.aura = opts.aura || spriteSet?.def?.pal?.aura || 0;
    this.glowEyes = opts.glowEyes || false;
    this.trailOn = false;
    this._swing = 0;           // current weapon swing angle (world plane)
    this._tip = new Vec3();
  }

  get yaw() { return this.root.rotation.y; }
  set yaw(v) { this.root.rotation.y = v; }

  flash(color = '#ffffff', dur = .12) { this.flashT = dur; this.flashColor = color; }

  play(track, dur) {
    const st = TRACK_MAP[track] || track;
    if (!STATES.includes(st) && st !== 'hit' && st !== 'stagger') return;
    if (st === 'death') this.dying = true;
    this.state = st;
    this.stateT = 0;
    this.stateDur = dur || TRACK_DUR[st] || .4;
    if (st === 'hit' || st === 'stagger') { this.flashT = .1; this.flashColor = st === 'hit' ? '#ffdddd' : '#ffd9a0'; this.jitter = st === 'stagger' ? this.stateDur : 0; }
  }

  setSpecial(sp) { this.special = sp; }
  clearSpecial() { this.special = null; }

  setWeapon(obj, hand = 'R', second = null) {
    // obj: weapon descriptor {type,...} or legacy {userData:{type}} or null
    const t = obj?.userData?.type || obj?.type || 'fists';
    this.weapon = t === 'fists' ? null : (WEAPONS_2D[t] ? { type: t, ...obj, ...WEAPONS_2D[t] } : { type: t, ...WEAPONS_2D.katana });
    this.weapon2 = second ? (WEAPONS_2D[second.type || 'dual'] || WEAPONS_2D.dual) : null;
  }

  isAnimating() { return !!this.state; }
  isAttack() { return this.state === 'atk1' || this.state === 'atk2' || this.state === 'atk3' || this.state === 'heavy' || this.state === 'special'; }
  attackProgress() { return this.stateDur ? clamp(this.stateT / this.stateDur, 0, 1) : 0; }

  startDissolve(dur = 1.2) { this.dissolve = { t: 0, dur }; }
  updateDissolve(dt) {
    if (!this.dissolve) return false;
    this.dissolve.t += dt;
    const k = clamp(this.dissolve.t / this.dissolve.dur, 0, 1);
    this.alpha = 1 - k;
    this.pos.y += dt * 1.2 * k;
    if (k >= 1) { this.root.visible = false; return false; }
    return true;
  }

  update(dt, time) {
    this.clock += dt;
    // measure locomotion speed from actual movement
    const dx = this.pos.x - this._lastX, dz = this.pos.z - this._lastZ;
    const inst = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
    this.move.speed = this.move.speed + (inst - this.move.speed) * clamp(dt * 12, 0, 1);
    this.move.moving = this.move.speed > .6;
    this._lastX = this.pos.x; this._lastZ = this.pos.z;
    if (this.flashT > 0) this.flashT -= dt;
    if (this.jitter > 0) this.jitter -= dt;
    // one-shot anims
    if (this.state) {
      this.stateT += dt;
      if (this.stateT >= this.stateDur && this.state !== 'death') {
        if (this.state === 'block' && this.special === 'block') { this.stateT = 0; }
        else this.state = null;
      }
    }
    // squash targets
    const targetSY = this.state === 'roll' ? .78 : this.state === 'jump' ? (this.stateT / this.stateDur < .5 ? 1.14 : .92) : this.move.swim ? 1 : 1;
    this.scaleY += (targetSY - this.scaleY) * clamp(dt * 14, 0, 1);
    // weapon swing angle for trails
    this._updateSwing();
  }

  _updateSwing() {
    const st = this.state;
    if (st && st.startsWith('atk')) {
      const f = this.attackProgress() * (FRAMES[st] || 3);
      const i = Math.min(FRAMES[st] - 1, f | 0);
      const pose = poseFor(st, i);
      this._swing = pose.armAngle;
    } else if (st === 'heavy' || st === 'special') {
      const f = this.attackProgress() * FRAMES[st];
      this._swing = poseFor(st, Math.min(FRAMES[st] - 1, f | 0)).armAngle;
    } else this._swing += (-.5 - this._swing) * .2;
  }

  // current visual state name
  _visState() {
    if (this.state) return this.state;
    if (this.special === 'block') return 'block';
    if (this.move.swim) return 'swim';
    const s = this.move.speed;
    if (s < .7) return 'idle';
    if (s < this.move.maxSpeed * .58) return 'walk';
    return 'run';
  }

  get bladeTip() {
    // world-space tip of the current swing (for sword trails)
    const r = (this.weapon?.len || 1.6) * .92;
    const yaw = this.yaw;
    const swing = this._swing;
    const isAttack = this.isAttack();
    const reach = isAttack ? r * (.55 + .65 * Math.cos(clamp(swing, -1, 1))) : r * .5;
    const side = isAttack ? Math.sin(swing) * r * .5 : 0;
    this._tip.set(
      this.pos.x + Math.sin(yaw) * reach + Math.cos(yaw) * side,
      this.pos.y + (isAttack ? 1.1 - Math.cos(swing) * .5 : .9),
      this.pos.z + Math.cos(yaw) * reach - Math.sin(yaw) * side
    );
    return this._tip;
  }

  // ---------- drawing ----------
  // Called from the game's sorted draw pass. ctx = main canvas ctx.
  draw(ctx, gfx) {
    if (!this.root.visible || this.alpha <= .02) return;
    if (!gfx.visible(this.pos.x, this.pos.z, 6)) return;
    const s = this.set;
    if (!s || !s.baked) return;
    const dir = dirOf(this.root.rotation.y);
    const st = this._visState();
    let f;
    const visSt = (st === 'hit') ? 'parry' : (st === 'stagger' ? 'block' : st);
    const nf = FRAMES[visSt] || 1;
    if (this.state) {
      const k = clamp(this.stateT / Math.max(this.stateDur, .01), 0, .999);
      f = Math.min(nf - 1, (k * nf) | 0);
      if (st === 'idle' || st === 'walk' || st === 'run' || st === 'swim') f = (this.clock * (st === 'run' ? 11 : st === 'walk' ? 7 : 2.2)) % nf | 0;
    } else {
      const spd = st === 'run' ? 11 : st === 'walk' ? 7.5 : st === 'swim' ? 3 : 2.2;
      f = (this.clock * spd) % nf | 0;
    }
    const fr = s.frame(dir, visSt, f);
    const ppu = gfx.pxPerUnit;               // screen px per world unit
    const artPx = ppu / 8;                   // screen px per art pixel
    const sc = gfx.worldToScreen(this.pos.x, this.pos.z, { x: 0, y: 0 });
    const dw = fr.w * artPx, dh = fr.h * artPx * this.scaleY;
    const dx = sc.x - dw / 2;
    const dy = sc.y - dh + (this.pos.y || 0) * ppu * .5;
    // shadow
    const shScale = clamp(1 - (this.pos.y || 0) * .12, .4, 1);
    ctx.globalAlpha = .34 * this.alpha * shScale;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(sc.x, sc.y - 1, dw * .3 * shScale, dw * .13 * shScale, 0, 0, 7);
    ctx.fill();
    ctx.globalAlpha = this.alpha;
    // dissolve shimmer
    let alpha = this.alpha;
    if (this.dissolve) alpha *= .6 + .4 * Math.sin(this.clock * 40);
    ctx.globalAlpha = alpha;
    // jitter for stagger
    let jx = 0;
    if (this.jitter > 0) jx = Math.sin(this.clock * 46) * artPx * 1.6;
    const tint = this.flashT > 0 ? this.flashColor : null;
    gfx.blit(ctx, fr.sheet, fr.x, fr.y, fr.w, fr.h, dx + jx, dy, dw, dh, tint);
    // weapon overlay
    if (this.weapon && !this.weapon.none) this._drawWeapon(ctx, gfx, sc.x + jx, dy, dh, artPx, dir);
    if (this.weapon2) this._drawWeapon(ctx, gfx, sc.x + jx, dy, dh, artPx, dir, true);
    ctx.globalAlpha = 1;
  }

  _drawWeapon(ctx, gfx, cx, topY, dh, artPx, dir, offhand = false) {
    const w = this.weapon;
    const ppu = gfx.pxPerUnit;
    const reachPx = (w.len || 2) * ppu * .9;
    const yaw = this.yaw;
    // swing angle in screen space: pose angle blended with facing
    const sw = this._swing;
    const facing = dirOf(yaw);
    const dv = { x: Math.sin(yaw), z: Math.cos(yaw) };
    // hand anchor: shoulder height, slightly toward facing
    const handX = cx + dv.x * artPx * 2.4 + (offhand ? -dv.x * artPx * 3.4 : 0);
    const handY = topY + dh * (offhand ? .42 : .38);
    // blade direction: mostly along facing, rotated by swing
    const baseA = Math.atan2(dv.z * .55, dv.x);  // screen-space facing angle (y squashed)
    const a = baseA + (offhand ? .5 : 0) + (this.isAttack() ? sw * (dv.x >= 0 ? 1 : -1) * .8 : (this.move.moving ? Math.sin(this.clock * 7) * .12 : Math.sin(this.clock * 2) * .05));
    const tx = handX + Math.cos(a) * reachPx;
    const ty = handY + Math.sin(a) * reachPx * .8;
    ctx.save();
    ctx.lineCap = 'round';
    if (w.blunt) {
      ctx.strokeStyle = '#' + (w.color || 0x6a5a48).toString(16).padStart(6, '0');
      ctx.lineWidth = Math.max(2, artPx * 1.8);
      ctx.beginPath(); ctx.moveTo(handX, handY); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = '#8a7a62';
      ctx.beginPath(); ctx.arc(tx, ty, Math.max(2, artPx * 1.6), 0, 7); ctx.fill();
    } else if (w.type === 'spear') {
      ctx.strokeStyle = '#' + (w.color || 0x8a6a44).toString(16).padStart(6, '0');
      ctx.lineWidth = Math.max(1.5, artPx * .9);
      ctx.beginPath(); ctx.moveTo(handX - Math.cos(a) * reachPx * .25, handY - Math.sin(a) * reachPx * .2); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = '#d8dce2';
      ctx.beginPath();
      ctx.moveTo(tx + Math.cos(a) * artPx * 2.4, ty + Math.sin(a) * artPx * 1.9);
      ctx.lineTo(tx - Math.sin(a) * artPx * 1.3, ty + Math.cos(a) * artPx * 1.1);
      ctx.lineTo(tx + Math.sin(a) * artPx * 1.3, ty - Math.cos(a) * artPx * 1.1);
      ctx.closePath(); ctx.fill();
    } else {
      // curved blade: two-segment polygon with glint
      const hx = handX + Math.cos(a) * artPx * 1.2, hy = handY + Math.sin(a) * artPx * 1.2;
      const nx = -Math.sin(a), ny = Math.cos(a);
      const bw = Math.max(1.4, artPx * (w.type === 'odachi' ? 1.15 : .85));
      const midX = (hx + tx) / 2 + nx * artPx * (w.curve || .15) * 6 * (dv.x >= 0 ? 1 : -1) * .4;
      const midY = (hy + ty) / 2 + ny * artPx * (w.curve || .15) * 6 * (dv.x >= 0 ? 1 : -1) * .4;
      ctx.fillStyle = '#' + (w.color || 0xd8dce2).toString(16).padStart(6, '0');
      ctx.beginPath();
      ctx.moveTo(hx + nx * bw, hy + ny * bw);
      ctx.quadraticCurveTo(midX + nx * bw * .7, midY + ny * bw * .7, tx, ty);
      ctx.quadraticCurveTo(midX - nx * bw * .5, midY - ny * bw * .5, hx - nx * bw, hy - ny * bw);
      ctx.closePath(); ctx.fill();
      // edge glint
      ctx.strokeStyle = 'rgba(244,248,255,.85)';
      ctx.lineWidth = Math.max(1, artPx * .4);
      ctx.beginPath();
      ctx.moveTo(hx, hy - bw * .4);
      ctx.quadraticCurveTo(midX, midY - bw * .4, tx, ty);
      ctx.stroke();
      // guard + hilt
      ctx.fillStyle = '#' + (w.guard || 0xd4a94e).toString(16).padStart(6, '0');
      ctx.fillRect(handX - nx * artPx * 1.4 - artPx * .5, handY - ny * artPx * 1.4 - artPx * .5, artPx * 1.6, artPx * 1.6);
      ctx.strokeStyle = '#' + (w.hilt || 0x2a1c14).toString(16).padStart(6, '0');
      ctx.lineWidth = Math.max(1.4, artPx * .8);
      ctx.beginPath(); ctx.moveTo(handX, handY); ctx.lineTo(handX - Math.cos(a) * artPx * 2.2, handY - Math.sin(a) * artPx * 1.7); ctx.stroke();
    }
    ctx.restore();
  }

  // simple standalone draw used by the character-creation preview
  drawTo(ctx, cx, cy, pxScale, facingYaw = 0) {
    if (!this.set?.baked) return;
    this.root.rotation.y = facingYaw;
    const dir = dirOf(facingYaw);
    const st = this._visState();
    const nf = FRAMES[st] || 1;
    const f = (this.clock * 2.2) % nf | 0;
    const fr = this.set.frame(dir, st, f);
    const dw = fr.w * pxScale, dh = fr.h * pxScale;
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = .3; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(cx, cy, dw * .3, dw * .12, 0, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.drawImage(fr.sheet, fr.x, fr.y, fr.w, fr.h, cx - dw / 2, cy - dh, dw, dh);
  }
}