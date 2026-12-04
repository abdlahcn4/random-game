// ============================================================
// gfx.js — the strictly-2D side-scrolling renderer core.
// Canvas2D only: smooth-follow camera, parallax layers, depth-sorted
// world sprites, half-res lighting buffer, mood tints, flashes.
// No WebGL, no meshes, no perspective. World y is UP.
// ============================================================
import { clamp, damp } from './util.js';
import { css } from './vec.js';

export class SideCam {
  constructor() {
    this.x = 0; this.y = 0;           // camera center in world units
    this.zoom = 34;                   // screen px per world unit
    this.targetZoom = 34;
    this.shakeMag = 0; this.shakeT = 0; this.shakeDur = 1;
    this._sx = 0; this._sy = 0;       // shake offset (screen px)
    this.lookX = 0; this.lookY = 0;   // look-ahead offset (world units)
    this.minY = -8; this.maxY = 400;  // vertical clamp for the camera
    this.bounds = null;               // optional {x0,x1} horizontal clamp
  }
  shake(mag, dur = .35) {
    if (mag >= this.shakeMag || this.shakeT <= 0) { this.shakeMag = mag; this.shakeDur = dur; this.shakeT = dur; }
  }
  update(dt, tx, ty, lookX = 0, lookY = 0) {
    if (!Number.isFinite(tx)) tx = this.x;
    if (!Number.isFinite(ty)) ty = this.y;
    if (!Number.isFinite(lookX)) lookX = 0;
    if (!Number.isFinite(lookY)) lookY = 0;
    if (!Number.isFinite(this.x)) this.x = tx;
    if (!Number.isFinite(this.y)) this.y = ty;
    this.x = damp(this.x, tx + lookX, 6.5, dt);
    this.y = damp(this.y, ty + lookY * .6, 5, dt);
    this.zoom = damp(this.zoom, this.targetZoom, 4, dt);
    this.lookX = lookX; this.lookY = lookY;
    // vertical soft clamp: keep the player comfortably on screen
    const lo = this.minY, hi = this.maxY;
    if (this.y < lo) this.y = damp(this.y, lo, 8, dt);
    if (this.y > hi) this.y = damp(this.y, hi, 8, dt);
    if (this.bounds) {
      const half = this._halfW();
      this.x = clamp(this.x, this.bounds.x0 + half, this.bounds.x1 - half);
    }
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const k = Math.max(0, this.shakeT / this.shakeDur);
      const m = this.shakeMag * k * k;
      this._sx = (Math.random() * 2 - 1) * m;
      this._sy = (Math.random() * 2 - 1) * m;
      if (this.shakeT <= 0) { this.shakeMag = 0; this._sx = this._sy = 0; }
    }
  }
  snapTo(x, y) { if (Number.isFinite(x)) this.x = x; if (Number.isFinite(y)) this.y = y; }
  _halfW() { return this.zoom ? (this._cw || 1280) / (2 * this.zoom) : 640; }
}

export class Gfx {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.cam = new SideCam();
    this.w = 0; this.h = 0; this.dpr = 1;
    // layer lists (callbacks receive (ctx, gfx))
    this.bgFns = [];        // parallax sky/mountains — behind everything
    this.worldFns = [];     // {d, fn} depth-sorted terrain/props/actors
    this.glowFns = [];      // additive pass after lighting
    this.overlayFns = [];   // screen-space (weather, vignette, flashes are separate)
    this.lights = [];       // {x,y,r,color,intensity,flicker,resolved}
    this.ambient = { r: 10, g: 14, b: 38, a: 0 };
    this.tint = null;       // {color, alpha} mood wash
    this.flash = { color: '#ffffff', a: 0, decay: 3 };
    this.time = 0;
    this.lightCv = document.createElement('canvas');
    this.lightCtx = this.lightCv.getContext('2d');
    this._tmp = document.createElement('canvas');
    this._tmpCtx = this._tmp.getContext('2d');
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth, h = window.innerHeight;
    this.dpr = dpr;
    this.w = w; this.h = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.cam._cw = this.canvas.width;
    this.lightCv.width = Math.max(2, Math.round(w * dpr * .5));
    this.lightCv.height = Math.max(2, Math.round(h * dpr * .5));
  }

  get pxPerUnit() { return this.cam.zoom * this.dpr; }

  // ---------- coordinate transforms (world y is UP) ----------
  worldToScreen(x, y, out = { x: 0, y: 0 }) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) { out.x = 0; out.y = 0; return out; }
    const c = this.cam;
    out.x = this.canvas.width * .5 + (x - c.x - c.lookX) * this.pxPerUnit + c._sx * this.dpr;
    out.y = this.canvas.height * .5 - (y - c.y - c.lookY) * this.pxPerUnit + c._sy * this.dpr;
    return out;
  }
  screenToWorld(sx, sy, out = { x: 0, y: 0 }) {
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) { out.x = 0; out.y = 0; return out; }
    const c = this.cam;
    out.x = (sx - this.canvas.width * .5) / this.pxPerUnit + c.x + c.lookX;
    out.y = (this.canvas.height * .5 - sy) / this.pxPerUnit + c.y + c.lookY;
    return out;
  }
  screenCss(x, y, out = { x: 0, y: 0 }) {
    const p = this.worldToScreen(x, y, { x: 0, y: 0 });
    out.x = p.x / this.dpr; out.y = p.y / this.dpr;
    return out;
  }
  visible(x, y, r = 4) {
    const c = this.cam;
    const hw = this.canvas.width / (2 * this.pxPerUnit) + r;
    const hh = this.canvas.height / (2 * this.pxPerUnit) + r;
    return Math.abs(x - c.x) < hw && Math.abs(y - c.y) < hh;
  }

  // ---------- layer registration ----------
  bg(fn) { this.bgFns.push(fn); }
  push(d, fn) { this.worldFns.push({ d, fn }); }
  glow(fn) { this.glowFns.push(fn); }
  overlay(fn) { this.overlayFns.push(fn); }
  clearLayers() {
    this.bgFns.length = 0; this.worldFns.length = 0;
    this.glowFns.length = 0; this.overlayFns.length = 0; this.lights.length = 0;
  }

  addLight(x, y, r, color = 0xffb066, intensity = 1, flicker = 0) {
    const L = { x, y, r, color, intensity, flicker, ph: Math.random() * 10, resolved: r };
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
    for (const fn of this.bgFns) fn(ctx, this);
    this.worldFns.sort((a, b) => a.d - b.d);
    for (const it of this.worldFns) it.fn(ctx, this);
    this._compositeLighting(ctx, dt);
    if (this.tint && this.tint.alpha > .005) {
      ctx.globalAlpha = this.tint.alpha;
      ctx.fillStyle = this.tint.color;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const fn of this.glowFns) fn(ctx, this);
    ctx.globalCompositeOperation = 'source-over';
    if (this.flash.a > 0.004) {
      ctx.globalAlpha = Math.min(1, this.flash.a);
      ctx.fillStyle = css(this.flash.color);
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
    const scale = LW / this.canvas.width;
    const tmp = { x: 0, y: 0 };
    for (const L of this.lights) {
      if (!this.visible(L.x, L.y, (L.resolved ?? L.r) + 2)) continue;
      this.worldToScreen(L.x, L.y, tmp);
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
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.lightCv, 0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = false;
    // warm colored bloom (additive, same half-res buffer)
    lc.clearRect(0, 0, LW, LH);
    for (const L of this.lights) {
      if (!this.visible(L.x, L.y, (L.resolved ?? L.r) + 2)) continue;
      this.worldToScreen(L.x, L.y, tmp);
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

  // sprite blit with optional horizontal mirror + tint pass
  blit(ctx, sheet, sx, sy, sw, sh, dx, dy, dw, dh, flip = false, tint = null) {
    if (tint) {
      const t = this._tmpCtx;
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.clearRect(0, 0, this._tmp.width, this._tmp.height);
      t.drawImage(sheet, sx, sy, sw, sh, 0, 0, sw, sh);
      t.globalCompositeOperation = 'source-atop';
      t.fillStyle = css(tint);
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