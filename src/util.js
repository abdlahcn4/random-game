// ============================================================
// util.js — math helpers, noise, misc
// ============================================================
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
export const clamp01 = v => clamp(v, 0, 1);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (v - a) / (b - a);
export const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// frame-rate independent damping
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * t;
}
export const dampAngle = (a, b, lambda, dt) => {
  let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * (1 - Math.exp(-lambda * dt));
};
export const dist2D = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const dist2Dv = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const choice = arr => arr[Math.floor(Math.random() * arr.length)];
export const chance = p => Math.random() < p;
export const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
export const easeInCubic = t => t * t * t;
export const easeInOut = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
export const easeOutBack = t => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
export const sign = Math.sign;

// deterministic PRNG
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ---- 2D value noise with fBm ----
export class Noise2D {
  constructor(seed = 1337) {
    this.rng = mulberry32(seed);
    this.p = new Uint8Array(512);
    const perm = [];
    for (let i = 0; i < 256; i++) perm.push(i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    for (let i = 0; i < 512; i++) this.p[i] = perm[i & 255];
    this.g = new Float32Array(256);
    for (let i = 0; i < 256; i++) this.g[i] = this.rng() * 2 - 1;
  }
  _dot(ix, iy, x, y) {
    const h = this.p[(this.p[ix & 255] + iy) & 255];
    return this.g[h] * (x - ix) + this.g[(h + 77) & 255] * (y - iy);
  }
  get(x, y) { // gradient noise ~[-1,1]
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const n00 = this._dot(ix, iy, x, y), n10 = this._dot(ix + 1, iy, x, y);
    const n01 = this._dot(ix, iy + 1, x, y), n11 = this._dot(ix + 1, iy + 1, x, y);
    return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v) * 1.4;
  }
  fbm(x, y, oct = 4, lac = 2, gain = 0.5) {
    let a = 1, f = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) { s += this.get(x * f, y * f) * a; n += a; a *= gain; f *= lac; }
    return s / n;
  }
  ridge(x, y, oct = 4) {
    let a = 1, f = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) { s += (1 - Math.abs(this.get(x * f, y * f))) * a; n += a; a *= .5; f *= 2; }
    return s / n;
  }
}

// simple event emitter
export class Emitter {
  constructor() { this._h = {}; }
  on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return () => this.off(ev, fn); }
  off(ev, fn) { const l = this._h[ev]; if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } }
  emit(ev, data) { const l = this._h[ev]; if (l) for (const fn of l.slice()) fn(data); }
}

// format helpers
export const fmtNum = n => n >= 1000 ? (n / 1000).toFixed(1) + 'k' : Math.round(n).toString();
export function romanize(n) {
  const R = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = ''; for (const [v, r] of R) while (n >= v) { s += r; n -= v; } return s;
}
export const now = () => performance.now();