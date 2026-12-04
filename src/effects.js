// ============================================================
// effects.js — particles, sword trails, projectiles, shockwaves,
// screen shake, time control, floating damage numbers (DOM).
// ============================================================
import * as THREE from 'three';
import { clamp, rand, lerp, damp } from './util.js';

// ---------------- GPU-friendly particle pool ----------------
const PARTICLE_VS = `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
void main(){
  vAlpha = aAlpha; vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (240.0 / max(-mv.z, 1.0));
  gl_Position = projectionMatrix * mv;
}`;
const PARTICLE_FS = `
varying float vAlpha;
varying vec3 vColor;
uniform float uSoft;
void main(){
  vec2 uv = gl_PointCoord - .5;
  float d = length(uv);
  float a = smoothstep(.5, uSoft, d) * vAlpha;
  if (a < .01) discard;
  gl_FragColor = vec4(vColor, a);
}`;

class ParticlePool {
  constructor(scene, capacity, additive) {
    this.cap = capacity;
    this.count = 0;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.size0 = new Float32Array(capacity);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS,
      uniforms: { uSoft: { value: additive ? .0 : .18 } },
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.geo = geo;
  }
  spawn(x, y, z, vx, vy, vz, color, size, life, grav = -9, drag = .6) {
    let i = this.count;
    if (i >= this.cap) { // recycle oldest-ish
      i = Math.floor(Math.random() * this.cap);
    } else this.count++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.size0[i] = size; this.size[i] = size;
    this.alpha[i] = 1;
    this.life[i] = life; this.maxLife[i] = life;
    this.grav[i] = grav; this.drag[i] = drag;
    this.geo.setDrawRange(0, this.count);
  }
  update(dt) {
    let n = this.count;
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= d; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d + this.grav[i] * dt; this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = t < .3 ? t / .3 : 1;
      this.size[i] = this.size0[i] * (.4 + t * .6);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }
}

// ---------------- sword trail ribbon ----------------
export class SwordTrail {
  constructor(scene, color = 0xbfe8ff, segments = 14) {
    this.segs = segments;
    this.points = [];
    for (let i = 0; i < segments; i++) this.points.push(new THREE.Vector3());
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(segments * 2 * 3);
    const alphas = new Float32Array(segments * 2);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: `attribute float aAlpha; varying float vA; void main(){ vA=aAlpha; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `varying float vA; uniform vec3 uColor; void main(){ if(vA<.01) discard; gl_FragColor=vec4(uColor, vA*.85); }`,
      uniforms: { uColor: { value: new THREE.Color(color) } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.active = false;
    this.fade = 0;
  }
  begin() { this.active = true; this.mesh.visible = true; this.fade = 1; this.filled = false; }
  end() { this.active = false; }
  update(dt, tipWorld, midWorld) {
    if (!this.active && this.fade <= 0) { this.mesh.visible = false; return; }
    if (this.active && tipWorld) {
      // shift history
      for (let i = this.segs - 1; i > 0; i--) this.points[i].copy(this.points[i - 1]);
      this.points[0].copy(tipWorld);
      if (!this.filled) { for (const p of this.points) p.copy(tipWorld); this.filled = true; }
      this.fade = 1;
    } else {
      this.fade = damp(this.fade, 0, 7, dt);
    }
    // build strip toward camera-less side vector (use tip-mid direction cross up)
    const posAttr = this.mesh.geometry.attributes.position;
    const alAttr = this.mesh.geometry.attributes.aAlpha;
    const p0 = this.points[0];
    let side = new THREE.Vector3(0, 1, 0);
    if (midWorld) {
      side = new THREE.Vector3().subVectors(p0, midWorld).normalize();
      side.cross(new THREE.Vector3(0, 1, 0));
      if (side.lengthSq() < .001) side.set(1, 0, 0);
      side.normalize().multiplyScalar(.05);
    }
    for (let i = 0; i < this.segs; i++) {
      const p = this.points[i];
      const t = 1 - i / this.segs;
      const a = t * t * this.fade;
      posAttr.setXYZ(i * 2, p.x - side.x, p.y - side.y, p.z - side.z);
      posAttr.setXYZ(i * 2 + 1, p.x + side.x, p.y + side.y, p.z + side.z);
      alAttr.setX(i * 2, a * .8);
      alAttr.setX(i * 2 + 1, a * .8);
    }
    posAttr.needsUpdate = true; alAttr.needsUpdate = true;
    this.mesh.visible = this.fade > .02;
  }
}

// ---------------- shockwave rings ----------------
class RingPool {
  constructor(scene, n = 10) {
    this.items = [];
    const geo = new THREE.RingGeometry(.8, 1, 28);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
      m.visible = false;
      scene.add(m);
      this.items.push({ mesh: m, t: 0, dur: 0, maxR: 1, active: false });
    }
  }
  spawn(pos, { color = 0xffffff, maxR = 4, dur = .5, y = .15 } = {}) {
    const it = this.items.find(i => !i.active) || this.items[0];
    it.active = true; it.t = 0; it.dur = dur; it.maxR = maxR;
    it.mesh.visible = true;
    it.mesh.position.set(pos.x, pos.y + y, pos.z);
    it.mesh.material.color.set(color);
    it.mesh.material.opacity = .9;
  }
  update(dt) {
    for (const it of this.items) {
      if (!it.active) continue;
      it.t += dt;
      const k = clamp(it.t / it.dur, 0, 1);
      const r = lerp(.3, it.maxR, 1 - (1 - k) * (1 - k));
      it.mesh.scale.setScalar(r);
      it.mesh.material.opacity = .9 * (1 - k);
      if (k >= 1) { it.active = false; it.mesh.visible = false; }
    }
  }
}

// ---------------- projectiles ----------------
export class ProjectilePool {
  constructor(scene, fx) {
    this.fx = fx;
    this.items = [];
    this.scene = scene;
    this.onHit = null;      // (proj, target) => {}
    this.onExpire = null;
    const geoCache = {};
    this._getMesh = (kind, color) => {
      const key = kind + '_' + color;
      if (!geoCache[key]) {
        let mesh;
        if (kind === 'ice') mesh = new THREE.Mesh(new THREE.ConeGeometry(.14, .8, 5), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4, roughness: .2 }));
        else if (kind === 'meteor') mesh = new THREE.Mesh(new THREE.SphereGeometry(.45, 8, 8), new THREE.MeshStandardMaterial({ color: 0x552211, emissive: 0xff4400, emissiveIntensity: 2.2, roughness: .5 }));
        else mesh = new THREE.Mesh(new THREE.SphereGeometry(.22, 8, 8), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.4, roughness: .3 }));
        geoCache[key] = mesh;
      }
      const m = geoCache[key].clone();
      m.visible = false;
      scene.add(m);
      return m;
    };
  }
  fire(o) {
    // o: {pos, dir, speed, color, kind, dmg, radius, life, gravity, aoe, fromPlayer, owner}
    const mesh = this._getMesh(o.kind || 'orb', o.color || 0x88ccff);
    mesh.position.copy(o.pos);
    mesh.visible = true;
    const p = {
      mesh, vel: o.dir.clone().normalize().multiplyScalar(o.speed),
      kind: o.kind || 'orb', dmg: o.dmg || 10, radius: o.radius || .3,
      life: o.life || 3, t: 0, gravity: o.gravity || 0, aoe: o.aoe || 0,
      fromPlayer: !!o.fromPlayer, owner: o.owner || null, color: o.color || 0x88ccff,
      trailT: 0,
    };
    if (this.items.length > 60) { const old = this.items.shift(); this.scene.remove(old.mesh); }
    this.items.push(p);
    return p;
  }
  update(dt, targets, world) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.t += dt;
      if (p.gravity) p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.kind === 'meteor') p.mesh.rotation.x += dt * 6;
      // trail particles
      p.trailT -= dt;
      if (p.trailT <= 0) {
        p.trailT = .03;
        this.fx.spawnGlow(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, p.color, p.kind === 'meteor' ? .5 : .25, .3, p.kind === 'meteor' ? -1 : 0);
      }
      // ground hit
      let dead = false;
      if (world) {
        const gy = world.groundAt(p.mesh.position.x, p.mesh.position.z);
        if (p.mesh.position.y <= gy + .1) { dead = true; }
      }
      if (p.t > p.life) dead = true;
      if (dead) {
        this._impact(p);
        this.scene.remove(p.mesh);
        this.items.splice(i, 1);
        continue;
      }
      // target hit
      for (const t of targets) {
        if (!t.alive || t === p.owner) continue;
        if (p.fromPlayer === !!t.isPlayer) continue;
        const d = p.mesh.position.distanceTo(t.center);
        if (d < t.radius + p.radius) {
          if (this.onHit) this.onHit(p, t);
          this._impact(p);
          this.scene.remove(p.mesh);
          this.items.splice(i, 1);
          break;
        }
      }
    }
  }
  _impact(p) {
    if (p.kind === 'meteor') {
      this.fx.rings.spawn(p.mesh.position, { color: 0xff5522, maxR: p.aoe || 3, dur: .5 });
      this.fx.spawnBurst(p.mesh.position, { count: 20, color: 0xff6622, speed: 6, size: .35, life: .6, glow: true });
    } else if (p.kind === 'ice') {
      this.fx.spawnBurst(p.mesh.position, { count: 10, color: 0xaaddff, speed: 5, size: .22, life: .45, glow: true });
    } else {
      this.fx.spawnBurst(p.mesh.position, { count: 8, color: p.color, speed: 4, size: .2, life: .35, glow: true });
    }
    if (this.onExpire) this.onExpire(p);
  }
}

// ============================================================
export class FX {
  constructor(scene, domRoot, camera) {
    this.scene = scene;
    this.camera = camera;
    this.domRoot = domRoot;
    this.glow = new ParticlePool(scene, 900, true);
    this.smoke = new ParticlePool(scene, 700, false);
    this.rings = new RingPool(scene, 12);
    this.timeScale = 1;
    this._tsTarget = 1; this._tsHold = 0;
    this.shakeAmp = 0; this.shakeT = 0; this.shakeDur = 0;
    this.shakeOffset = new THREE.Vector3();
    this.settings = { showDamage: true, shakeScale: 1 };
    this._tipV = new THREE.Vector3();
    this._midV = new THREE.Vector3();
  }

  setTrails(trail) { /* player trail attached in game.js */ }

  // ---------- emitters ----------
  spawnGlow(x, y, z, color, size = .3, life = .5, grav = -2) {
    this.glow.spawn(x, y, z, rand(-.3, .3), rand(-.3, .3), rand(-.3, .3), color, size, life, grav, 1.5);
  }
  spawnBurst(pos, { count = 12, color = 0xffcc66, speed = 5, size = .25, life = .5, glow = true, grav = -9, dir = null, spread = 1 } = {}) {
    for (let i = 0; i < count; i++) {
      let vx = rand(-1, 1), vy = rand(-.2, 1), vz = rand(-1, 1);
      const l = Math.hypot(vx, vy, vz) || 1;
      vx /= l; vy /= l; vz /= l;
      if (dir) { vx = lerp(vx, dir.x, spread); vy = lerp(vy, dir.y, spread); vz = lerp(vz, dir.z, spread); }
      const s = speed * rand(.4, 1.2);
      const pool = glow ? this.glow : this.smoke;
      pool.spawn(pos.x, pos.y, pos.z, vx * s, vy * s, vz * s, color, size * rand(.6, 1.3), life * rand(.7, 1.2), grav, 1.2);
    }
  }
  swordHit(pos, { crit = false, color = 0xffe9b0 } = {}) {
    this.spawnBurst(pos, { count: crit ? 18 : 10, color, speed: crit ? 8 : 5, size: .22, life: .35, glow: true });
    this.spawnBurst(pos, { count: 5, color: 0xaa2211, speed: 3, size: .18, life: .5, glow: false, grav: -12 });
    this.rings.spawn(pos, { color: 0xffffff, maxR: crit ? 2.4 : 1.4, dur: .3, y: 0 });
  }
  parryFlash(pos) {
    this.spawnBurst(pos, { count: 26, color: 0x99eeff, speed: 10, size: .3, life: .4, glow: true });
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
      this.smoke.spawn(pos.x, pos.y, pos.z, rand(-2, 2), rand(0, 3), rand(-2, 2), 0xf0b0c4, rand(.12, .22), rand(1, 2), -1.2, .8);
    }
  }
  emberColumn(pos, count = 3) {
    this.glow.spawn(pos.x + rand(-.2, .2), pos.y, pos.z + rand(-.2, .2), rand(-.3, .3), rand(1.2, 2.6), rand(-.3, .3), 0xff6622, rand(.1, .22), rand(.5, 1.1), 1.2, .5);
  }

  // ---------- damage numbers (DOM) ----------
  damageNumber(worldPos, text, cls = '') {
    if (!this.settings.showDamage) return;
    const v = this._tipV.copy(worldPos).project(this.camera);
    if (v.z > 1) return;
    const el = document.createElement('div');
    el.className = 'dmg-num ' + cls;
    el.textContent = text;
    el.style.left = ((v.x * .5 + .5) * window.innerWidth) + 'px';
    el.style.top = ((-v.y * .5 + .5) * window.innerHeight + rand(-10, 10)) + 'px';
    this.domRoot.appendChild(el);
    setTimeout(() => el.remove(), 1050);
  }

  // ---------- time & shake ----------
  setTimeScale(s, hold = 0) {
    this._tsTarget = s;
    this._tsHold = hold;
    if (s < 1) this._tsRelease = performance.now();
  }
  hitStop(scale = .08, dur = .07) { this.setTimeScale(scale, dur); }
  update(dtReal) {
    // time scale easing
    if (this._tsHold > 0) {
      this._tsHold -= dtReal;
      if (this._tsHold <= 0) this._tsTarget = 1;
    }
    this.timeScale = damp(this.timeScale, this._tsTarget, this._tsTarget < this.timeScale ? 30 : 4, dtReal);
    // shake decay
    if (this.shakeT > 0) {
      this.shakeT -= dtReal;
      const k = clamp(this.shakeT / this.shakeDur, 0, 1);
      const a = this.shakeAmp * k * this.settings.shakeScale;
      this.shakeOffset.set(rand(-a, a), rand(-a, a), rand(-a, a));
    } else this.shakeOffset.set(0, 0, 0);
    this.glow.update(dtReal * this.timeScale);
    this.smoke.update(dtReal * this.timeScale);
    this.rings.update(dtReal * this.timeScale);
  }
  shake(amp, dur = .3) {
    if (amp * this.settings.shakeScale > this.shakeAmp * (this.shakeT / (this.shakeDur || 1))) {
      this.shakeAmp = amp; this.shakeT = dur; this.shakeDur = dur;
    }
  }
}