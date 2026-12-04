// ============================================================
// vec.js — tiny 2D vector + color math for CURSE OF THE LAST SAMURAI
// World space: x right, y UP (platformer convention).
// ============================================================
export class Vec2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x, y) { this.x = x; this.y = y; return this; }
  copy(v) { this.x = v.x; this.y = v.y; return this; }
  clone() { return new Vec2(this.x, this.y); }
  add(v) { this.x += v.x; this.y += v.y; return this; }
  addScaled(v, s) { this.x += v.x * s; this.y += v.y * s; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; return this; }
  subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; return this; }
  scale(s) { this.x *= s; this.y *= s; return this; }
  length() { return Math.hypot(this.x, this.y); }
  lengthSq() { return this.x * this.x + this.y * this.y; }
  normalize() { const l = this.length() || 1; this.x /= l; this.y /= l; return this; }
  lerp(v, t) { this.x += (v.x - this.x) * t; this.y += (v.y - this.y) * t; return this; }
  distanceTo(v) { return Math.hypot(v.x - this.x, v.y - this.y); }
  equals(v) { return v.x === this.x && v.y === this.y; }
}

export const hexRgb = hex => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
export const rgbHex = (r, g, b) => (clamp255(r) << 16) | (clamp255(g) << 8) | clamp255(b);
export const clamp255 = v => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
export function mixHex(a, b, t) {
  const [ar, ag, ab] = hexRgb(a), [br, bg, bb] = hexRgb(b);
  return rgbHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}
export function shadeHex(hex, f) { const [r, g, b] = hexRgb(hex); return rgbHex(r * f, g * f, b * f); }
export function rgba(hex, a) { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},${a})`; }
// canvas fillStyle normaliser — browsers and node-canvas disagree on
// numeric colors, so every paint path funnels through this
export function css(c) {
  if (typeof c === 'number') return '#' + ((c >>> 0) & 0xffffff).toString(16).padStart(6, '0');
  return c;
}