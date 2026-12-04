// ============================================================
// gfx.js — the strictly-2D renderer core.
// Canvas2D only: fixed top-down camera with smooth follow,
// painter's-algorithm depth sorting, a half-res lighting
// composite (day/night darkness + lantern light pools),
// additive glow pass, screen shake and full-screen flashes.
// No WebGL, no 3D, no perspective — ever.
// ============================================================
import { clamp, damp } from './util.js';

export class Camera2D {
  constructor() {
    this.x = 0; this.z = 0;           // camera center in world units
    this.zoom = 26;                    // screen px per world unit
    this.targetZoom = 26;
    this.shakeMag = 0; this.shakeT = 0; this.shakeDur = 1;
    this._sx = 0; this._sy = 0;        // shake offset (screen px)
    this.lookX = 0; this.lookZ = 0;    // look-ahead offset applied at draw time
  }
  shake(mag, dur = .35) {
    if (mag >= this.shakeMag || this.shakeT <= 0) { this.shakeMag = mag; this.shakeDur = dur; this.shakeT = dur; }
  }
  update(dt, tx, tz, lookX = 0, lookZ = 0) {
    // smooth follow (frame-rate independent) — guarded against stray NaN/undefined
    if (!Number.isFinite(tx)) tx = this.x;
    if (!Number.isFinite(tz)) tz = this.z;
    if (!Number.isFinite(lookX)) lookX = 0;
    if (!Number.isFinite(lookZ)) lookZ = 0;
    if (!Number.isFinite(this.x)) this.x = tx;
    if (!Number.isFinite(this.z)) this.z = tz;
    this.x = damp(this.x, tx + lookX, 7, dt);
    this.z = damp(this.z, tz + lookZ, 7, dt);
    this.zoom = damp(this.zoom, this.targetZoom, 4, dt);
    this.lookX = lookX; this.lookZ = lookZ;
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const k = Math.max(0, this.shakeT / this.shakeDur);
      const m = this.shakeMag * k * k;
      this._sx = (Math.random() * 2 - 1) * m;
      this._sy = (Math.random() * 2 - 1) * m;
      if (this.shakeT <= 0) { this.shakeMag = 0; this._sx = this._sy = 0; }
    }
  }
  snapTo(x, z) { if (Number.isFinite(x)) this.x = x; if (Number.isFinite(z)) this.z = z; }
}

export class Gfx {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.cam = new Camera2D();
    this.w = 0; this.h = 0; this.dpr = 1;
    // layers
    this.groundFns = [];      // painted first (terrain, roads, water)
    this.sortList = [];       // {y, fn} world entities, painter-sorted
    this.glowFns = [];        // additive pass after lighting
    this.overlayFns = [];     // screen-space (weather, flashes)
    // lighting
    this.lightCv = document.createElement('canvas');
    this.lightCtx = this.lightCv.getContext('2d');
    this.lights = [];         // {x,z,r,color,intensity,flicker}
    this.ambient = { r: 10, g: 14, b: 38, a: 0 };  // darkness color+alpha (0 = full day)
    this.tint = null;         // optional {color:[r,g,b], alpha} multiply-ish tint for rain/fog moods
    this.flash = { color: '#fff', a: 0, decay: 3 };
    this.time = 0;
    this._tmp = document.createElement('canvas');   // small scratch for sprite tinting
    this._tmpCtx = this._tmp.getContext('2d');
    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    // half-res lighting buffer is plenty and much cheaper
    this.lightCv.width = Math.max(2, Math.round(this.w * this.dpr * .5));
    this.lightCv.height = Math.max(2, Math.round(this.h * this.dpr * .5));
  }

  // ---------- coordinate transforms ----------
  get pxPerUnit() { return this.cam.zoom * this.dpr; }
  worldToScreen(x, z, out = { x: 0, y: 0 }) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) { out.x = 0; out.y = 0; return out; }
    const c = this.cam;
    out.x = this.canvas.width * .5 + (x - c.x - c.lookX) * this.pxPerUnit + c._sx * this.dpr;
    out.y = this.canvas.height * .5 + (z - c.z - c.lookZ) * this.pxPerUnit + c._sy * this.dpr;
    return out;
  }
  screenToWorld(sx, sy, out = { x: 0, y: 0 }) {
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) { out.x = 0; out.y = 0; return out; }
    const c = this.cam;
    out.x = (sx - this.canvas.width * .5) / this.pxPerUnit + c.x + c.lookX;
    out.y = (sy - this.canvas.height * .5) / this.pxPerUnit + c.z + c.lookZ;
    return out;
  }
  // device-px → CSS-px screen position of a world point (for DOM overlays)
  screenCss(x, z, out = { x: 0, y: 0 }) {
    const p = this.worldToScreen(x, z, { x: 0, y: 0 });
    out.x = p.x / this.dpr; out.y = p.y / this.dpr;
    return out;
  }
  visible(x, z, r = 4) {
    const c = this.cam;
    const hw = this.canvas.width / (2 * this.pxPerUnit) + r;
    const hh = this.canvas.height / (2 * this.pxPerUnit) + r;
    return Math.abs(x - c.x) < hw && Math.abs(z - c.z) < hh;
  }

  // ---------- layer registration ----------
  ground(fn) { this.groundFns.push(fn); }
  push(y, fn) { this.sortList.push({ y, fn }); }
  glow(fn) { this.glowFns.push(fn); }
  overlay(fn) { this.overlayFns.push(fn); }
  clearLayers() { this.groundFns.length = 0; this.sortList.length = 0; this.glowFns.length = 0; this.overlayFns.length = 0; this.lights.length = 0; }

  addLight(x, z, r, color = 0xffb066, intensity = 1, flicker = 0) {
    const L = { x, z, r, color, intensity, flicker, ph: Math.random() * 10, resolved: r };
    this.lights.push(L);
    return L;
  }
  setAmbient(r, g, b, a) { this.ambient = { r, g, b, a }; }
  doFlash(color = '#ffffff', a = .8, decay = 3.5) { this.flash = { color, a, decay }; }

  // ---------- frame ----------
  beginFrame(dt, time) {
    this.time = time;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#05070d';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this._tmp.width = 96; this._tmp.height = 96;
    for (const fn of this.groundFns) fn(ctx, this);
    this.sortList.sort((a, b) => a.y - b.y);
    for (const it of this.sortList) it.fn(ctx, this);
    this._compositeLighting(ctx, dt);
    // mood tint (rain / snow / dusk / night)
    if (this.tint && this.tint.alpha > .005) {
      ctx.globalAlpha = this.tint.alpha;
      ctx.fillStyle = this.tint.color;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const fn of this.glowFns) fn(ctx, this);
    ctx.globalCompositeOperation = 'source-over';
    // full-screen flash (lightning, parries)
    if (this.flash.a > 0.004) {
      ctx.globalAlpha = this.flash.a;
      ctx.fillStyle = this.flash.color;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.globalAlpha = 1;
      this.flash.a = Math.max(0, this.flash.a - this.flash.decay * dt * Math.max(.35, this.flash.a));
    }
    for (const fn of this.overlayFns) fn(ctx, this);
  }

  _compositeLighting(ctx, dt) {
    const amb = this.ambient;
    if (amb.a <= .01 && !this.lights.length) return;
    const lc = this.lightCtx;
    const LW = this.lightCv.width, LH = this.lightCv.height;
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.globalCompositeOperation = 'source-over';
    lc.clearRect(0, 0, LW, LH);
    if (amb.a > .01) {
      lc.fillStyle = `rgba(${amb.r | 0},${amb.g | 0},${amb.b | 0},${amb.a})`;
      lc.fillRect(0, 0, LW, LH);
    }
    // punch light holes (destination-out) in half-res space
    lc.globalCompositeOperation = 'destination-out';
    const scale = LW / this.canvas.width; // lightCv is half of the dpr-scaled main canvas
    const tmp = { x: 0, y: 0 };
    for (const L of this.lights) {
      if (!this.visible(L.x, L.z, L.r + 2)) continue;
      this.worldToScreen(L.x, L.z, tmp);
      const sx = tmp.x * scale, sy = tmp.y * scale;
      const sr = (L.resolved ?? L.r) * this.pxPerUnit * scale;
      if (sx < -sr || sy < -sr || sx > LW + sr || sy > LH + sr) continue;
      let inten = L.intensity;
      if (L.flicker) inten *= .82 + .18 * Math.sin(this.time * 9 + L.ph) * Math.sin(this.time * 23.7 + L.ph * 2);
      const g = lc.createRadialGradient(sx, sy, sr * .12, sx, sy, sr);
      g.addColorStop(0, `rgba(0,0,0,${clamp(inten, 0, 1)})`);
      g.addColorStop(.55, `rgba(0,0,0,${clamp(inten * .55, 0, 1)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = g;
      lc.beginPath(); lc.arc(sx, sy, sr, 0, 7); lc.fill();
    }
    lc.globalCompositeOperation = 'source-over';
    // composite the darkness over the scene
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.lightCv, 0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = false;
    // warm colored bloom for each light (additive, half-res buffer reused)
    lc.clearRect(0, 0, LW, LH);
    for (const L of this.lights) {
      if (!this.visible(L.x, L.z, L.r + 2)) continue;
      this.worldToScreen(L.x, L.z, tmp);
      const sx = tmp.x * scale, sy = tmp.y * scale;
      const sr = (L.resolved ?? L.r) * this.pxPerUnit * scale * .8;
      let inten = L.intensity;
      if (L.flicker) inten *= .8 + .2 * Math.sin(this.time * 11 + L.ph);
      const [r, g, b] = [(L.color >> 16) & 255, (L.color >> 8) & 255, L.color & 255];
      const grad = lc.createRadialGradient(sx, sy, 0, sx, sy, sr);
      grad.addColorStop(0, `rgba(${r},${g},${b},${clamp(.34 * inten, 0, 1)})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      lc.fillStyle = grad;
      lc.beginPath(); lc.arc(sx, sy, sr, 0, 7); lc.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.lightCv, 0, 0, this.canvas.width, this.canvas.height);
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- sprite tinting helper (hit flash) ----------
  // Draws a sprite sheet region, optionally tinted white/red via a scratch canvas.
  blit(ctx, sheet, sx, sy, sw, sh, dx, dy, dw, dh, tint = null, flip = false) {
    if (tint) {
      const t = this._tmpCtx;
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.clearRect(0, 0, this._tmp.width, this._tmp.height);
      t.globalCompositeOperation = 'source-over';
      t.drawImage(sheet, sx, sy, sw, sh, 0, 0, sw, sh);
      t.globalCompositeOperation = 'source-atop';
      t.fillStyle = tint;
      t.fillRect(0, 0, sw, sh);
      t.globalCompositeOperation = 'source-over';
      ctx.save();
      if (flip) { ctx.translate(dx + dw, dy); ctx.scale(-1, 1); ctx.drawImage(this._tmp, 0, 0, sw, sh, 0, 0, dw, dh); }
      else ctx.drawImage(this._tmp, 0, 0, sw, sh, dx, dy, dw, dh);
      ctx.restore();
    } else {
      if (flip) {
        ctx.save(); ctx.translate(dx + dw, dy); ctx.scale(-1, 1);
        ctx.drawImage(sheet, sx, sy, sw, sh, 0, 0, dw, dh);
        ctx.restore();
      } else ctx.drawImage(sheet, sx, sy, sw, sh, dx, dy, dw, dh);
    }
  }
}