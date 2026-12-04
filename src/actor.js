// ============================================================
// actor.js — side-view platformer actor: physics, animation
// state machine, attack hitboxes, parry/roll windows, dissolve.
// Shared by the player, enemies and bosses. World y is UP.
// ============================================================
import { Vec2 } from './vec.js';
import { clamp, clamp01, damp } from './util.js';
import { bladeTip, FRAMES } from './sprites.js';

export const GRAVITY = -34;
export const MOVE = {
  walk: 4.3, run: 7.4, accel: 46, airAccel: 26, friction: 34,
  jump: 13.6, jumpCut: .45, coyote: .1, jumpBuffer: .12,
  rollSpeed: 10.5, rollTime: .36, rollIFrames: [.04, .3],
};

// attack tracks: dur in s, active window as fractions, reach/height in units
export const ATTACKS = {
  atk1: { dur: .3, active: [.3, .62], reach: 1.55, hh: 1.15, dmg: 1, kb: 3.2, stam: 6 },
  atk2: { dur: .32, active: [.34, .66], reach: 1.6, hh: 1.2, dmg: 1.1, kb: 3.4, stam: 7 },
  atk3: { dur: .46, active: [.3, .62], reach: 1.75, hh: 1.3, dmg: 1.35, kb: 5, stam: 10 },
  heavy: { dur: .55, active: [.42, .68], reach: 1.9, hh: 1.4, dmg: 2.1, kb: 7, stam: 16, poise: 2 },
  air: { dur: .4, active: [.2, .7], reach: 1.7, hh: 1.5, dmg: 1.25, kb: 4, stam: 8 },
  dash: { dur: .38, active: [.15, .6], reach: 1.8, hh: 1.2, dmg: 1.5, kb: 5, stam: 10 },
  special: { dur: .6, active: [.3, .75], reach: 2.6, hh: 1.8, dmg: 2.6, kb: 8, stam: 25 },
};
export const TRACK_TO_STATE = {
  light1: 'atk1', light2: 'atk2', light3: 'atk3', heavy: 'heavy',
  air: 'air' in FRAMES ? 'atk3' : 'atk3', dash: 'atk2', special: 'special',
};

export class SpriteActor {
  constructor(set, x, y, opts = {}) {
    this.set = set;
    this.pos = new Vec2(x, y);          // feet centre
    this.vel = new Vec2();
    this.w = opts.w || .62;
    this.h = opts.h || 1.72;
    this.facing = opts.facing || 1;
    this.maxSpeed = opts.maxSpeed || MOVE.run;
    this.maxJumps = opts.maxJumps ?? 2;
    this.gravityScale = opts.gravityScale ?? 1;
    this.state = 'idle';
    this.stateT = 0;
    this.stateDur = 0;
    this.clock = Math.random() * 4;
    this.grounded = false;
    this.groundVel = 0;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.jumpsUsed = 0;
    this.rollT = 0;
    this.iFrames = 0;
    this.attack = null;                 // {track, def, hit:boolean}
    this.chain = 0;                     // light-attack chain index
    this.chainT = 0;
    this.blocking = false;
    this.parryT = 0;                    // perfect-parry window remaining
    this.flashT = 0;
    this.flashColor = '#ffffff';
    this.jitter = 0;
    this.alpha = 1;
    this.dissolve = null;
    this.dead = false;
    this.weaponType = opts.weaponType || 'katana';
    this.onLand = null;
    this.onJump = null;
    this.onRoll = null;
    this.noGravity = !!opts.noGravity;
    this.floatPhase = Math.random() * 6;
  }

  get center() { return { x: this.pos.x, y: this.pos.y + this.h * .5 }; }
  get hurtbox() { return { x: this.pos.x - this.w / 2, y: this.pos.y, w: this.w, h: this.h }; }

  isAnimating() { return !!this.state && this.stateDur > 0; }
  isAttacking() { return !!this.attack; }
  attackProgress() { return this.attack ? clamp01(this.stateT / this.attack.def.dur) : 0; }

  play(state, dur = 0) {
    if (this.state === 'death' && this.state !== state) return;
    this.state = state;
    this.stateT = 0;
    this.stateDur = dur;
  }

  setStateFromInput(inp, dt) {
    // locomotion state selection (attacks/rolls/hit handled elsewhere)
    if (this.attack || this.rollT > 0 || this.state === 'hit' || this.state === 'death' || this.state === 'land') return;
    if (this.blocking && this.grounded) { if (this.state !== 'block') this.play('block'); return; }
    if (!this.grounded) { this.play(this.vel.y > 1 ? 'jump' : 'fall'); return; }
    const sp = Math.abs(this.vel.x);
    if (sp > .6) this.play(Math.abs(this.vel.x) > this.maxSpeed * .72 ? 'run' : 'walk');
    else if (this.state !== 'idle' && this.state !== 'victory' && this.state !== 'bow') this.play('idle');
  }

  startAttack(track) {
    const def = ATTACKS[track];
    if (!def) return false;
    this.attack = { track, def, hit: false };
    this.play(track === 'special' ? 'special' : track === 'heavy' ? 'heavy' : track === 'dash' ? 'atk2' : track === 'air' ? 'atk3' : this.chain === 2 ? 'atk3' : this.chain === 1 ? 'atk2' : 'atk1', def.dur);
    if (track === 'air' && !this.grounded) this.vel.y = Math.max(this.vel.y, -2);
    if (track === 'dash') this.vel.x = this.facing * 9.5;
    return true;
  }

  startRoll(dir) {
    if (this.rollT > 0 || !this.grounded) return false;
    this.rollT = MOVE.rollTime;
    if (dir) this.facing = dir > 0 ? 1 : -1;
    this.play('roll', MOVE.rollTime);
    this.onRoll?.();
    return true;
  }

  beginBlock() {
    this.blocking = true;
    this.parryT = .16;
  }
  endBlock() { this.blocking = false; this.parryT = 0; }

  takeHitVisual(color = '#ffffff', jitter = .18) {
    this.flashT = .12;
    this.flashColor = color;
    this.jitter = jitter;
  }

  startDissolve(dur = 1) { this.dissolve = { t: 0, dur }; }

  hitbox() {
    if (!this.attack) return null;
    const { def } = this.attack;
    const k = this.stateT / def.dur;
    if (k < def.active[0] || k > def.active[1] || this.attack.hit) return null;
    const x0 = this.pos.x + this.facing * .2;
    return {
      x: this.facing > 0 ? x0 : x0 - def.reach,
      y: this.pos.y + this.h * .5 - def.hh * .5,
      w: def.reach, h: def.hh,
    };
  }

  bladeTipWorld() {
    const fr = this.frameIndex();
    const st = (this.attack ? this.attack.track === 'heavy' ? 'heavy' : this.attack.track === 'special' ? 'special' : this.state : this.state);
    const tip = bladeTip(st, fr, this.weaponType, this.set.scale || 1);
    return { x: this.pos.x + this.facing * tip.x, y: this.pos.y + tip.y };
  }

  frameIndex() {
    const st = this.state;
    const fr = this.set.frames[st] || this.set.frames.idle;
    if (!fr) return 0;
    if (this.stateDur > 0) {
      const k = clamp01(this.stateT / this.stateDur);
      return Math.min(fr.count - 1, (k * fr.count) | 0);
    }
    const spd = st === 'run' ? 11 : st === 'walk' ? 7 : st === 'idle' ? 2.2 : 0;
    return ((this.clock * spd) % fr.count) | 0;
  }

  stepPhysics(dt, level) {
    // horizontal integration + solid resolution
    const solids = level.solids, oneways = level.oneWays;
    const prevX = this.pos.x, prevY = this.pos.y;
    this.pos.x += this.vel.x * dt;
    for (const s of solids) {
      if (this._overlaps(s)) {
        if (prevX + this.w / 2 <= s.x + .01) this.pos.x = s.x - this.w / 2;
        else if (prevX - this.w / 2 >= s.x + s.w - .01) this.pos.x = s.x + s.w + this.w / 2;
        else this.pos.x = prevX;
        this.vel.x = 0;
      }
    }
    // vertical
    this.pos.y += this.vel.y * dt;
    const wasGrounded = this.grounded;
    this.grounded = false;
    for (const s of solids) {
      if (this._overlaps(s)) {
        if (prevY >= s.y + s.h - .05 && this.vel.y <= 0) {
          this.pos.y = s.y + s.h;
          this.vel.y = 0;
          this.grounded = true;
        } else if (prevY + this.h <= s.y + .05 && this.vel.y > 0) {
          this.pos.y = s.y - this.h;
          this.vel.y = 0;
        } else {
          this.pos.y = prevY;
          this.vel.y = 0;
          this.grounded = true;   // wedged sideways counts as standing
        }
      }
    }
    for (const s of oneways) {
      if (this.vel.y > 0) continue;
      const top = s.y + s.h;
      if (prevY >= top - .06 && this.pos.y <= top && this._overlapsX(s)) {
        this.pos.y = top;
        this.vel.y = 0;
        this.grounded = true;
      }
    }
    if (this.grounded && !wasGrounded) {
      this.jumpsUsed = 0;
      this.onLand?.(this.groundVel);
    }
    if (!this.grounded) this.coyote -= dt; else this.coyote = MOVE.coyote;
    return wasGrounded !== this.grounded;
  }

  _overlaps(s) {
    return this.pos.x + this.w / 2 > s.x && this.pos.x - this.w / 2 < s.x + s.w &&
           this.pos.y + this.h > s.y && this.pos.y < s.y + s.h;
  }
  _overlapsX(s) {
    return this.pos.x + this.w / 2 > s.x && this.pos.x - this.w / 2 < s.x + s.w;
  }

  update(dt, time) {
    this.clock += dt;
    this.stateT += dt;
    if (this.stateDur > 0 && this.stateT >= this.stateDur) {
      const was = this.state;
      this.attack = null;
      this.stateDur = 0;
      if (was === 'death') { /* stays */ }
      else this.state = this.grounded ? 'idle' : 'fall';
    }
    if (this.chainT > 0) { this.chainT -= dt; if (this.chainT <= 0) this.chain = 0; }
    if (this.rollT > 0) {
      this.rollT -= dt;
      const k = 1 - this.rollT / MOVE.rollTime;
      this.iFrames = k > MOVE.rollIFrames[0] && k < MOVE.rollIFrames[1] ? .05 : 0;
      if (this.rollT <= 0) { this.iFrames = 0; if (this.state === 'roll') this.state = 'idle'; }
    }
    if (this.parryT > 0) this.parryT -= dt;
    if (this.flashT > 0) this.flashT -= dt;
    if (this.jitter > 0) this.jitter = Math.max(0, this.jitter - dt);
    if (this.dissolve) {
      this.dissolve.t += dt;
      const k = this.dissolve.t / this.dissolve.dur;
      this.alpha = 1 - k;
      if (k >= 1) { this.dissolve = null; this.alpha = 0; this.set.visible = false; }
    }
  }

  draw(ctx, gfx) {
    if (this.alpha <= .02) return;
    const s = this.set;
    if (!s.baked) return;
    const fr = s.frame(this.state, this.frameIndex());
    if (!fr) return;
    const ppu = gfx.pxPerUnit;
    const artPx = ppu / 16;
    const scale = s.scale || 1;
    const dw = fr.w * artPx * scale, dh = fr.h * artPx * scale;
    const sc = gfx.worldToScreen(this.pos.x, this.pos.y + this.h * .5, { x: 0, y: 0 });
    // anchor: sprite feet at pos.y
    const dx = sc.x - dw / 2;
    const dyFeet = sc.y + (this.h * .5) * ppu - dh;
    let jx = 0;
    if (this.jitter > 0) jx = Math.sin(this.clock * 46) * artPx * 1.5;
    // shadow
    ctx.globalAlpha = .3 * this.alpha;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(sc.x, sc.y + (this.h * .5) * ppu - 2, dw * .3, dw * .1, 0, 0, 7);
    ctx.fill();
    ctx.globalAlpha = this.alpha;
    let alpha = this.alpha;
    if (this.dissolve) alpha *= .6 + .4 * Math.sin(this.clock * 40);
    ctx.globalAlpha = alpha;
    const tint = this.flashT > 0 ? this.flashColor : null;
    gfx.blit(ctx, fr.sheet, fr.x, fr.y, fr.w, fr.h, dx + jx, dyFeet, dw, dh, this.facing < 0, tint);
    ctx.globalAlpha = 1;
  }
}