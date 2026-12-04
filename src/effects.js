// ============================================================
// effects.js — 2D particles (pooled canvas sprites), sword
// trails, projectiles, shockwave rings, screen shake, time
// control and floating damage numbers. No 3D, no WebGL.
// ============================================================
import { clamp, rand, lerp, damp } from './util.js';
import { hexRgb } from './vec.js';

// soft round glow sprite (built once)
let _glowCv = null, _sparkCv = null, _petalCv = null;
function glowSprite() {
  if (_glowCv) return _glowCv;
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(.35, 'rgba(255,255,255,.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  _glowCv = c;
  return c;
}
function sparkSprite() {
  if (_sparkCv) return _sparkCv;
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.beginPath(); x.moveTo(8, 0); x.lineTo(10.6, 5.4); x.lineTo(16, 8); x.lineTo(10.6, 10.6); x.lineTo(8, 16); x.lineTo(5.4, 10.6); x.lineTo(0, 8); x.lineTo(5.4, 5.4); x.closePath(); x.fill();
  _sparkCv = c;
  return c;
}
function petalSprite() {
  if (_petalCv) return _petalCv;
  const c = document.createElement('canvas'); c.width = c.height = 10;
  const x = c.getContext('2d');
  x.fillStyle = '#f4b8c8';
  x.beginPath(); x.ellipse(5, 5, 4.4, 2.6, .6, 0, 7); x.fill();
  x.fillStyle = 'rgba(255,255,255,.5)';
  x.beginPath(); x.ellipse(4, 4, 1.8, 1, .6, 0, 7); x.fill();
  _petalCv = c;
  return c;
}

// ---------------- particle pool ----------------
class ParticlePool {
  constructor(capacity, additive) {
    this.cap = capacity;
    this.additive = additive;
    this.p = [];
    for (let i = 0; i < capacity; i++) this.p.push({ life: 0 });
    this.cursor = 0;
  }
  spawn(x, y, z, vx, vy, vz, color, size, life, grav = -9, drag = .6, shape = 'glow') {
    let i = -1;
    for (let n = 0; n < this.cap; n++) {
      const idx = (this.cursor + n) % this.cap;
      if (this.p[idx].life <= 0) { i = idx; break; }
    }
    if (i < 0) i = this.cursor;
    this.cursor = (i + 1) % this.cap;
    const q = this.p[i];
    q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz;
    q.r = (color >> 16) & 255; q.g = (color >> 8) & 255; q.b = color & 255;
    q.size = size; q.size0 = size;
    q.life = q.maxLife = life; q.grav = grav; q.drag = drag;
    q.shape = shape; q.spin = rand(-4, 4); q.rot = rand(0, 7);
  }
  update(dt) {
    for (const q of this.p) {
      if (q.life <= 0) continue;
      q.life -= dt;
      if (q.life <= 0) continue;
      const d = Math.exp(-q.drag * dt);
      q.vx *= d; q.vy = q.vy * d + q.grav * dt; q.vz *= d;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      q.rot += q.spin * dt;
    }
  }
  draw(ctx, gfx) {
    const ppu = gfx.pxPerUnit;
    const spr = this.additive ? glowSprite() : null;
    for (const q of this.p) {
      if (q.life <= 0) continue;
      if (!gfx.visible(q.x, q.z, 6)) continue;
      const t = q.life / q.maxLife;
      const alpha = t < .3 ? t / .3 : 1;
      const s = (q.size * (.4 + t * .6)) * ppu * 2;
      const sc = gfx.worldToScreen(q.x, q.z, { x: 0, y: 0 });
      const py = sc.y - (q.y || 0) * ppu * .6;
      ctx.globalAlpha = alpha;
      if (q.shape === 'petal') {
        ctx.save();
        ctx.translate(sc.x, py);
        ctx.rotate(q.rot);
        ctx.drawImage(petalSprite(), -s / 2, -s / 2, s, s);
        ctx.restore();
      } else if (q.shape === 'spark') {
        ctx.save();
        ctx.translate(sc.x, py);
        ctx.rotate(q.rot);
        ctx.drawImage(sparkSprite(), -s / 2, -s / 2, s, s);
        ctx.restore();
      } else {
        if (this.additive) {
          ctx.drawImage(spr, sc.x - s / 2, py - s / 2, s, s);
        } else {
          // smoke: soft gray disc via tinted radial
          ctx.fillStyle = `rgb(${q.r},${q.g},${q.b})`;
          ctx.globalAlpha = alpha * .5;
          ctx.beginPath(); ctx.arc(sc.x, py, s * .5, 0, 7); ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
  }
}

// ---------------- sword trail ribbon ----------------
export class SwordTrail {
  constructor(gfx, color = 0xbfe8ff, segments = 14) {
    this.gfx = gfx;
    this.segs = segments;
    this.pts = [];
    for (let i = 0; i < segments; i++) this.pts.push({ x: 0, y: 0 });
    this.active = false;
    this.fade = 0;
    this.filled = false;
    this.mesh = { material: { uniforms: { uColor: { value: color } } }, visible: false }; // api parity
  }
  begin() { this.active = true; this.mesh.visible = true; this.fade = 1; this.filled = false; }
  end() { this.active = false; }
  update(dt, tipWorld, midWorld) {
    if (!this.active && this.fade <= 0) { this.mesh.visible = false; return; }
    this._tmp = this._tmp || { x: 0, y: 0 };
    if (this.active && tipWorld) {
      for (let i = this.segs - 1; i > 0; i--) { this.pts[i].x = this.pts[i - 1].x; this.pts[i].y = this.pts[i - 1].y; }
      const s = this.gfx.worldToScreen(tipWorld.x, tipWorld.z, this._tmp);
      this.pts[0].x = s.x; this.pts[0].y = s.y - (tipWorld.y || 0) * this.gfx.pxPerUnit * .6;
      if (!this.filled) { for (const p of this.pts) { p.x = this.pts[0].x; p.y = this.pts[0].y; } this.filled = true; }
      this.fade = 1;
    } else {
      this.fade = damp(this.fade, 0, 7, dt);
    }
    this.mesh.visible = this.fade > .02;
  }
  draw(ctx, gfx) {
    if (this.fade <= .02) return;
    const col = this.mesh.material.uniforms.uColor.value;
    const [r, g, b] = hexRgb(col);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < this.segs - 1; i++) {
      const a = this.pts[i], b2 = this.pts[i + 1];
      const t = 1 - i / this.segs;
      const alpha = t * t * this.fade * .8;
      if (alpha < .02) continue;
      ctx.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
      ctx.lineWidth = Math.max(2, t * gfx.pxPerUnit * .55);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ---------------- shockwave rings ----------------
class RingPool {
  constructor(n = 12) {
    this.items = [];
    for (let i = 0; i < n; i++) this.items.push({ active: false, t: 0, dur: 0, maxR: 1 });
  }
  spawn(pos, { color = 0xffffff, maxR = 4, dur = .5, y = .15 } = {}) {
    const it = this.items.find(i => !i.active) || this.items[0];
    it.active = true; it.t = 0; it.dur = dur; it.maxR = maxR;
    it.x = pos.x; it.z = pos.z; it.y = (pos.y || 0) + y;
    it.color = color;
  }
  update(dt) {
    for (const it of this.items) {
      if (!it.active) continue;
      it.t += dt;
      if (it.t >= it.dur) { it.active = false; continue; }
    }
  }
  draw(ctx, gfx) {
    for (const it of this.items) {
      if (!it.active) continue;
      if (!gfx.visible(it.x, it.z, it.maxR + 2)) continue;
      const k = clamp(it.t / it.dur, 0, 1);
      const r = lerp(.3, it.maxR, 1 - (1 - k) * (1 - k));
      const [cr, cg, cb] = hexRgb(it.color);
      const sc = gfx.worldToScreen(it.x, it.z, { x: 0, y: 0 });
      const py = sc.y - (it.y || 0) * gfx.pxPerUnit * .6;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${.9 * (1 - k)})`;
      ctx.lineWidth = Math.max(1.5, gfx.pxPerUnit * .18 * (1 - k));
      ctx.beginPath();
      ctx.ellipse(sc.x, py, r * gfx.pxPerUnit, r * gfx.pxPerUnit * .62, 0, 0, 7);
      ctx.stroke();
      ctx.restore();
    }
  }
}

// ---------------- projectiles ----------------
export class ProjectilePool {
  constructor(gfx, fx) {
    this.gfx = gfx;
    this.fx = fx;
    this.items = [];
    this.onHit = null;
    this.onExpire = null;
  }
  fire(o) {
    const p = {
      x: o.pos.x, y: o.pos.y || 0, z: o.pos.z,
      vx: o.dir.x, vy: o.dir.y || 0, vz: o.dir.z,
      speed: o.speed, kind: o.kind || 'orb',
      dmg: o.dmg || 10, radius: o.radius || .3,
      life: o.life || 3, t: 0, gravity: o.gravity || 0, aoe: o.aoe || 0,
      fromPlayer: !!o.fromPlayer, owner: o.owner || null, color: o.color || 0x88ccff,
      trailT: 0, dead: false,
    };
    const l = Math.hypot(p.vx, p.vz) || 1;
    p.vx /= l; p.vz /= l;
    if (this.items.length > 60) this.items.shift();
    this.items.push(p);
    return p;
  }
  update(dt, targets, world) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.t += dt;
      if (p.gravity) p.vy -= p.gravity * dt;
      p.x += p.vx * p.speed * dt;
      p.y += p.vy * p.speed * dt;
      p.z += p.vz * p.speed * dt;
      // trail
      p.trailT -= dt;
      if (p.trailT <= 0) {
        p.trailT = .03;
        this.fx.spawnGlow(p.x, p.y, p.z, p.color, p.kind === 'meteor' ? .5 : .25, .3, p.kind === 'meteor' ? -1 : 0);
      }
      let dead = false;
      if (p.kind === 'meteor' && p.y <= .15) dead = true;
      else if (world && !world.inDungeon(p.x, p.z) && p.y < 0 && p.kind !== 'meteor') dead = p.t > .2;
      if (p.t > p.life) dead = true;
      if (!dead) {
        for (const t of targets) {
          if (!t.alive || t === p.owner) continue;
          if (p.fromPlayer === !!t.isPlayer) continue;
          const dx = p.x - t.center.x, dz = p.z - t.center.z;
          const d = Math.hypot(dx, dz);
          if (d < t.radius + p.radius) {
            if (this.onHit) this.onHit(p, t);
            break;
          }
        }
      }
      if (dead) {
        this._impact(p);
        this.items.splice(i, 1);
      }
    }
  }
  draw(ctx, gfx) {
    const ppu = gfx.pxPerUnit;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.items) {
      if (!gfx.visible(p.x, p.z, 4)) continue;
      const sc = gfx.worldToScreen(p.x, p.z, { x: 0, y: 0 });
      const py = sc.y - (p.y || 0) * ppu * .6;
      const [r, g, b] = hexRgb(p.color);
      const sz = (p.kind === 'meteor' ? .9 : p.kind === 'ice' ? .5 : .45) * ppu;
      const grad = ctx.createRadialGradient(sc.x, py, 0, sc.x, py, sz * 2.2);
      grad.addColorStop(0, `rgba(${r},${g},${b},.95)`);
      grad.addColorStop(.3, `rgba(${r},${g},${b},.5)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(sc.x, py, sz * 2.2, 0, 7); ctx.fill();
      // core
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath(); ctx.arc(sc.x, py, sz * .45, 0, 7); ctx.fill();
      if (p.kind === 'ice') {
        ctx.strokeStyle = `rgba(200,235,255,.9)`;
        ctx.lineWidth = Math.max(1.5, ppu * .1);
        const a = Math.atan2(p.vz, p.vx);
        ctx.beginPath();
        ctx.moveTo(sc.x + Math.cos(a) * sz * 2, py + Math.sin(a) * sz * 1.2);
        ctx.lineTo(sc.x - Math.cos(a) * sz * 1.4, py - Math.sin(a) * sz * .8);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  _impact(p) {
    if (p.kind === 'meteor') {
      this.fx.rings.spawn(p, { color: 0xff5522, maxR: p.aoe || 3, dur: .5 });
      this.fx.spawnBurst(p, { count: 20, color: 0xff6622, speed: 6, size: .35, life: .6, glow: true });
    } else if (p.kind === 'ice') {
      this.fx.spawnBurst(p, { count: 10, color: 0xaaddff, speed: 5, size: .22, life: .45, glow: true });
    } else {
      this.fx.spawnBurst(p, { count: 8, color: p.color, speed: 4, size: .2, life: .35, glow: true });
    }
    if (this.onExpire) this.onExpire(p);
  }
}

// ============================================================
export class FX {
  constructor(gfx, domRoot) {
    this.gfx = gfx;
    this.domRoot = domRoot;
    this.glow = new ParticlePool(900, true);
    this.smoke = new ParticlePool(700, false);
    this.rings = new RingPool(12);
    this.shakeAmp = 0; this.shakeT = 0; this.shakeDur = 0;
    this.shakeOffset = { x: 0, y: 0, z: 0 };
    this.settings = { showDamage: true, shakeScale: 1 };
    this.timeScale = 1;
    this._tsTarget = 1; this._tsHold = 0;
    this._numbers = [];   // {x,y,z,t,el}
    this._tmp = { x: 0, y: 0 };
  }

  setTrails(trail) { /* trail attached in game.js */ }

  // ---------- emitters ----------
  spawnGlow(x, y, z, color, size = .3, life = .5, grav = -2) {
    this.glow.spawn(x, y, z, rand(-.3, .3), rand(-.3, .3), rand(-.3, .3), color, size, life, grav, 1.5);
  }
  spawnBurst(pos, { count = 12, color = 0xffcc66, speed = 5, size = .25, life = .5, glow = true, grav = -9, dir = null, spread = 1, shape = null } = {}) {
    for (let i = 0; i < count; i++) {
      let vx = rand(-1, 1), vy = rand(-.2, 1), vz = rand(-1, 1);
      const l = Math.hypot(vx, vy, vz) || 1;
      vx /= l; vy /= l; vz /= l;
      if (dir) { vx = lerp(vx, dir.x || 0, spread); vy = lerp(vy, dir.y || 0, spread); vz = lerp(vz, dir.z || 0, spread); }
      const s = speed * rand(.4, 1.2);
      const pool = glow ? this.glow : this.smoke;
      const sh = shape || (glow ? (Math.random() < .3 ? 'spark' : 'glow') : 'smoke');
      pool.spawn(pos.x, pos.y || .6, pos.z, vx * s, Math.abs(vy) * s + 1.2, vz * s, color, size * rand(.6, 1.3), life * rand(.7, 1.2), grav, 1.2, sh);
    }
  }
  swordHit(pos, { crit = false, color = 0xffe9b0 } = {}) {
    this.spawnBurst(pos, { count: crit ? 18 : 10, color, speed: crit ? 8 : 5, size: .22, life: .35, glow: true, shape: 'spark' });
    this.spawnBurst(pos, { count: 5, color: 0xaa2211, speed: 3, size: .18, life: .5, glow: false, grav: -12 });
    this.rings.spawn(pos, { color: 0xffffff, maxR: crit ? 2.4 : 1.4, dur: .3, y: 0 });
  }
  parryFlash(pos) {
    this.spawnBurst(pos, { count: 26, color: 0x99eeff, speed: 10, size: .3, life: .4, glow: true, shape: 'spark' });
    this.rings.spawn(pos, { color: 0x66d9e8, maxR: 3.4, dur: .45, y: 0 });
  }
  smokePuff(pos, count = 8, color = 0x333333) {
    this.spawnBurst(pos, { count, color, speed: 2.2, size: .6, life: .9, glow: false, grav: .4 });
  }
  dust(pos, count = 6) {
    this.spawnBurst(pos, { count, color: 0x9a8a6a, speed: 1.6, size: .35, life: .5, glow: false, grav: -1.5 });
  }
  blood(pos, dir) {
    this.spawnBurst(pos, { count: 10, color: 0x881111, speed: 4, size: .16, life: .55, glow: false, grav: -13, dir, spread: .6 });
  }
  ectoplasm(pos, color = 0x88ffcc) {
    this.spawnBurst(pos, { count: 14, color, speed: 3.4, size: .3, life: .8, glow: true, grav: 1.5 });
  }
  sakuraBurst(pos, count = 20) {
    for (let i = 0; i < count; i++) {
      this.smoke.spawn(pos.x, pos.y || .8, pos.z, rand(-2, 2), rand(0, 3), rand(-2, 2), 0xf0b0c4, rand(.12, .22), rand(1, 2), -1.2, .8, 'petal');
    }
  }
  emberColumn(pos, count = 3) {
    this.glow.spawn(pos.x + rand(-.2, .2), pos.y || .2, pos.z + rand(-.2, .2), rand(-.3, .3), rand(1.2, 2.6), rand(-.3, .3), 0xff6622, rand(.1, .22), rand(.5, 1.1), 1.2, .5);
  }
  fireflies(x, z, count = 1) {
    for (let i = 0; i < count; i++) {
      this.glow.spawn(x + rand(-14, 14), rand(.4, 2.4), z + rand(-14, 14), rand(-.4, .4), rand(-.1, .3), rand(-.4, .4), 0xbbff66, rand(.08, .14), rand(2, 5), .1, .3);
    }
  }

  // ---------- damage numbers (DOM) ----------
  damageNumber(worldPos, text, cls = '') {
    if (!this.settings.showDamage) return;
    if (this._numbers.length > 40) { const old = this._numbers.shift(); old.el.remove(); }
    const el = document.createElement('div');
    el.className = 'dmg-num ' + cls;
    el.textContent = text;
    const s0 = this.gfx.screenCss(worldPos.x, worldPos.z, { x: 0, y: 0 });
    el.style.left = s0.x + 'px';
    el.style.top = s0.y + 'px';
    this.domRoot.appendChild(el);
    this._numbers.push({ x: worldPos.x, y: (worldPos.y || 0) + 1.2, z: worldPos.z, t: 0, el });
  }
  _updateNumbers(dt) {
    for (let i = this._numbers.length - 1; i >= 0; i--) {
      const n = this._numbers[i];
      n.t += dt;
      if (n.t > 1.05) { n.el.remove(); this._numbers.splice(i, 1); continue; }
      // position once per frame via CSS left/top; the dmgFloat keyframes
      // handle the rise + fade
      const s = this.gfx.screenCss(n.x, n.z, this._tmp);
      n.el.style.left = s.x + 'px';
      n.el.style.top = s.y + 'px';
    }
  }

  // ---------- time & shake ----------
  setTimeScale(s, hold = 0) {
    this._tsTarget = s;
    this._tsHold = hold;
  }
  hitStop(scale = .08, dur = .07) { this.setTimeScale(scale, dur); }
  shake(amp, dur = .3) {
    if (amp * this.settings.shakeScale > this.shakeAmp * (this.shakeT / (this.shakeDur || 1))) {
      this.shakeAmp = amp; this.shakeT = dur; this.shakeDur = dur;
    }
    this.gfx.cam.shake(amp * 14, dur);
  }
  update(dtReal) {
    if (this._tsHold > 0) {
      this._tsHold -= dtReal;
      if (this._tsHold <= 0) this._tsTarget = 1;
    }
    this.timeScale = damp(this.timeScale, this._tsTarget, this._tsTarget < this.timeScale ? 30 : 4, dtReal);
    if (this.shakeT > 0) {
      this.shakeT -= dtReal;
      const k = clamp(this.shakeT / this.shakeDur, 0, 1);
      const a = this.shakeAmp * k * this.settings.shakeScale;
      this.shakeOffset.x = rand(-a, a); this.shakeOffset.y = rand(-a, a); this.shakeOffset.z = rand(-a, a);
    } else this.shakeOffset.x = this.shakeOffset.y = this.shakeOffset.z = 0;
    this.glow.update(dtReal * this.timeScale);
    this.smoke.update(dtReal * this.timeScale);
    this.rings.update(dtReal * this.timeScale);
    this._updateNumbers(dtReal);
  }
  // draw hook (call inside the frame, after world)
  draw(ctx, gfx) {
    this.smoke.draw(ctx, gfx);
    this.rings.draw(ctx, gfx);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.glow.draw(ctx, gfx);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}