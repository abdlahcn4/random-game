// ============================================================
// vec.js — tiny 3-component vector math (no 3D rendering!).
// The game logic historically used THREE.Vector3 for x/z plane
// math; this shim keeps every call site identical while the
// renderer is strictly 2D. The y component is only a visual
// height offset (hops, jumps, flight) — never rendered as 3D.
// ============================================================
export class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  setY(y) { this.y = y; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new Vec3(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  addScalar(s) { this.x += s; this.y += s; this.z += s; return this; }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  length() { return Math.hypot(this.x, this.y, this.z); }
  lengthXZ() { return Math.hypot(this.x, this.z); }
  normalize() { const l = this.length() || 1; this.x /= l; this.y /= l; this.z /= l; return this; }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
  distanceToXZ(v) { return Math.hypot(this.x - v.x, this.z - v.z); }
  lerp(v, t) { this.x += (v.x - this.x) * t; this.y += (v.y - this.y) * t; this.z += (v.z - this.z) * t; return this; }
  setFromSpherical(yaw, pitch, r) { // kept for API compatibility; math only
    this.x = r * Math.cos(pitch) * Math.sin(yaw);
    this.y = r * Math.sin(pitch);
    this.z = r * Math.cos(pitch) * Math.cos(yaw);
    return this;
  }
  equals(v) { return this.x === v.x && this.y === v.y && this.z === v.z; }
  minV(v) { this.x = Math.min(this.x, v.x); this.y = Math.min(this.y, v.y); this.z = Math.min(this.z, v.z); return this; }
}

export class Vec2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x, y) { this.x = x; this.y = y; return this; }
  copy(v) { this.x = v.x; this.y = v.y; return this; }
  clone() { return new Vec2(this.x, this.y); }
  add(v) { this.x += v.x; this.y += v.y; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; return this; }
  scale(s) { this.x *= s; this.y *= s; return this; }
  len() { return Math.hypot(this.x, this.y); }
  norm() { const l = this.len() || 1; this.x /= l; this.y /= l; return this; }
}

// angle helpers used everywhere in the combat code
export const angTo = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az);
export const dirFromYaw = yaw => ({ x: Math.sin(yaw), z: Math.cos(yaw) });
export const wrapAngle = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

// color helpers (hex ints <-> rgb strings) for canvas fills
export function hexRgb(hex) { return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]; }
export function rgbHex(r, g, b) { return (clamp255(r) << 16) | (clamp255(g) << 8) | clamp255(b); }
export function clamp255(v) { return v < 0 ? 0 : v > 255 ? 255 : v | 0; }
export function mixHex(a, b, t) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return rgbHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}
export function shadeHex(hex, f) { // f<1 darken, f>1 lighten
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  return rgbHex(r * f, g * f, b * f);
}
export function rgba(hex, a) { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},${a})`; }