// ============================================================
// effects.js — particles, sword trails, projectiles, shockwave
// rings, hit-stop and DOM damage numbers. Side-view 2D only.
// ============================================================
import { hexRgb, css, rgba } from './vec.js';
import { clamp, clamp01, rand, randInt, TAU } from './util.js';
import { ART_PER_UNIT } from './sprites.js';

export class FX {
  constructor(gfx, domRoot) {
    this.gfx = gfx;
    this.dom = domRoot;
    this.parts = [];
    this.rings = [];
    this.timeScale = 1;
    this._targetScale = 1;
    this.hitStopT = 0;
    this.shakeScale = 1;
    this.settings = { showDamage: true, shake: 1 };
    this._sparkCv = null;
    this.rings = {
      list: [],
      spawn(pos, { color = 0xffffff, maxR = 3, dur = .5 } = {}) {
        this.list.push({ x: pos.x, y: pos.y, color, maxR, dur, t: 0 });
      },
    };
  }
  setTimeScale(s) { this._targetScale = s; }
  hitStop(t = .06) { this.hitStopT = Math.max(this.hitStopT, t); }
  shake(mag, dur = .3) { this.gfx.cam.shake(mag * this.shakeScale, dur); }

  spawnBurst(pos, { count = 12, color = 0xffcc66, speed = 5, size = .25, life = .5, glow = true, grav = -9, dir = null, spread = 1, shape = null } = {}) {
    const [r, g, b] = hexRgb(color);
    for (let i = 0; i < count; i++) {
      const a = dir != null ? dir + (Math.random() - .5) * spread : Math.random() * TAU;
      const sp = speed * (.4 + Math.random() * .8);
      this.parts.push({
        x: pos.x, y: pos.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: life * (.6 + Math.random() * .7), t: 0, size: size * (.6 + Math.random() * .8),
        r, g, b, glow, grav, shape,
      });
    }
    if (this.parts.length > 900) this.parts.splice(0, this.parts.length - 900);
  }
  swordHit(pos, { crit = false, color = 0xffe9b0 } = {}) {
    this.spawnBurst(pos, { count: crit ? 18 : 9, color, speed: crit ? 8 : 5, size: .22, life: .4, glow: true, shape: 'spark' });
    this.spawnBurst(pos, { count: 6, color: 0x992222, speed: 3.4, size: .16, life: .45, glow: false, grav: -12 });
    this.rings.spawn(pos, { color: crit ? 0xffffff : 0xffe9b0, maxR: crit ? 2.2 : 1.3, dur: .28 });
  }
  dust(pos, n = 6) {
    this.spawnBurst(pos, { count: n, color: 0x9a8a70, speed: 2.2, size: .2, life: .4, glow: false, grav: -3 });
  }
  blood(pos, dir = 0) {
    this.spawnBurst(pos, { count: 10, color: 0x8a1a1a, speed: 4, size: .18, life: .5, grav: -11, dir, spread: 1.6 });
  }
  update(dtReal) {
    const dt = dtReal * this.timeScale;
    this.timeScale += (this._targetScale - this.timeScale) * clamp01(dtReal * 8);
    if (Math.abs(this.timeScale - this._targetScale) < .01) this.timeScale = this._targetScale;
    if (this.hitStopT > 0) { this.hitStopT -= dtReal; return dt * .12; }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.t += dt;
      if (p.t >= p.life) { this.parts.splice(i, 1); continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 1 - 2.4 * dt;
    }
    for (let i = this.rings.list.length - 1; i >= 0; i--) {
      const r = this.rings.list[i];
      r.t += dt;
      if (r.t >= r.dur) this.rings.list.splice(i, 1);
    }
    return dt;
  }
  draw(ctx, gfx) {
    const S = ART_PER_UNIT;
    for (const p of this.parts) {
      const k = 1 - p.t / p.life;
      const sc = gfx.worldToScreen(p.x, p.y);
      const s = Math.max(1, p.size * gfx.pxPerUnit * (.5 + k * .5));
      ctx.globalAlpha = clamp01(k * 1.2);
      ctx.fillStyle = `rgb(${p.r},${p.g},${p.b})`;
      if (p.shape === 'spark') {
        ctx.fillRect(sc.x - s, sc.y - s * .3, s * 2, s * .6);
        ctx.fillRect(sc.x - s * .3, sc.y - s, s * .6, s * 2);
      } else ctx.fillRect(sc.x - s / 2, sc.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    for (const r of this.rings.list) {
      const k = r.t / r.dur;
      const rad = r.maxR * gfx.pxPerUnit * (0.2 + k * .8);
      ctx.globalAlpha = (1 - k) * .8;
      ctx.strokeStyle = css(r.color);
      ctx.lineWidth = Math.max(1, 3 * (1 - k));
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  damageNumber(worldPos, text, cls = '') {
    if (!this.settings.showDamage || !this.dom) return;
    const el = document.createElement('div');
    el.className = 'dmg-num ' + cls;
    el.textContent = text;
    this.dom.appendChild(el);
    const p = this.gfx.screenCss(worldPos.x, worldPos.y);
    el.style.left = p.x + 'px';
    el.style.top = p.y + 'px';
    el.addEventListener('animationend', () => el.remove());
    setTimeout(() => el.remove(), 1400);
  }
}

// ------------------------------------------------------------
// sword trail ribbon
// ------------------------------------------------------------
export class SwordTrail {
  constructor(gfx, color = 0xbfe8ff) {
    this.gfx = gfx;
    this.color = color;
    this.pts = [];
  }
  push(actor) {
    const t = actor.bladeTipWorld();
    this.pts.push({ x: t.x, y: t.y, t: this.gfx.time });
    if (this.pts.length > 16) this.pts.shift();
  }
  clear() { this.pts.length = 0; }
  draw(ctx, gfx) {
    // cull stale points
    while (this.pts.length && gfx.time - this.pts[0].t > .22) this.pts.shift();
    if (this.pts.length < 2) return;
    const [r, g, b] = hexRgb(this.color);
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1], c = this.pts[i];
      const k = i / this.pts.length;
      const pa = gfx.worldToScreen(a.x, a.y), pc = gfx.worldToScreen(c.x, c.y);
      ctx.strokeStyle = `rgba(${r},${g},${b},${(k * .8).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, k * gfx.pxPerUnit * .16);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pc.x, pc.y);
      ctx.stroke();
    }
  }
}

// ------------------------------------------------------------
// projectiles (arrows, bolts, shards)
// ------------------------------------------------------------
export class ProjectilePool {
  constructor(gfx, fx) {
    this.gfx = gfx;
    this.fx = fx;
    this.list = [];
    this.onHit = null;
  }
  fire(o) {
    this.list.push({
      x: o.x, y: o.y, vx: o.vx, vy: o.vy, grav: o.grav ?? 0,
      dmg: o.dmg ?? 1, kind: o.kind || 'arrow', life: o.life ?? 3, t: 0,
      from: o.from || 'enemy', spin: 0, r: o.r ?? .22, pierce: !!o.pierce,
    });
  }
  update(dt, targets, world) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.t += dt;
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.spin += dt * 14;
      let dead = p.t > p.life;
      // solids
      if (!dead && world) {
        for (const s of world.solids) {
          if (p.x > s.x && p.x < s.x + s.w && p.y > s.y && p.y < s.y + s.h) { dead = true; break; }
        }
      }
      if (!dead) {
        for (const t of targets) {
          if (!t || t.dead) continue;
          const hb = t.hurtbox || (t.pos ? { x: t.pos.x - .4, y: t.pos.y, w: .8, h: 1.7 } : null);
          if (!hb) continue;
          if (p.x > hb.x && p.x < hb.x + hb.w && p.y > hb.y && p.y < hb.y + hb.h) {
            if (p.from === 'enemy' ? t.isPlayer : !t.isPlayer) {
              this.onHit?.(p, t);
              dead = !p.pierce;
            }
          }
        }
      }
      if (dead) {
        this.fx.spawnBurst({ x: p.x, y: p.y }, { count: 4, color: 0x9a8a70, speed: 2, size: .12, life: .25, glow: false, grav: -4 });
        this.list.splice(i, 1);
      }
    }
  }
  draw(ctx, gfx) {
    const S = gfx.pxPerUnit / ART_PER_UNIT;
    for (const p of this.list) {
      const sc = gfx.worldToScreen(p.x, p.y);
      ctx.save();
      ctx.translate(sc.x, sc.y);
      const ang = Math.atan2(-p.vy, p.vx);
      ctx.rotate(ang);
      if (p.kind === 'arrow') {
        ctx.fillStyle = css(0x6a543c);
        ctx.fillRect(-8 * S, -1 * S, 14 * S, 2 * S);
        ctx.fillStyle = css(0xb8bcc4);
        ctx.fillRect(6 * S, -1.6 * S, 4 * S, 3.2 * S);
        ctx.fillStyle = css(0xd8d2c2);
        ctx.fillRect(-9 * S, -2.4 * S, 3 * S, 4.8 * S);
      } else if (p.kind === 'shard') {
        ctx.fillStyle = css(0xa8d4e8);
        ctx.fillRect(-5 * S, -2 * S, 10 * S, 4 * S);
        ctx.fillStyle = css(0xe8f6fa);
        ctx.fillRect(-3 * S, -1 * S, 6 * S, 2 * S);
      } else {
        ctx.fillStyle = css(p.kind === 'dark' ? 0x6a4aaa : 0xff7722);
        ctx.fillRect(-4 * S, -4 * S, 8 * S, 8 * S);
        ctx.fillStyle = css(0xffffff);
        ctx.globalAlpha = .7;
        ctx.fillRect(-2 * S, -2 * S, 4 * S, 4 * S);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
  }
}