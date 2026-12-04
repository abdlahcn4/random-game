// ============================================================
// weather.js — day/night cycle, dynamic sky, weather states,
// rain/snow/petals/fireflies, fog, wind, lightning, lantern budget.
// ============================================================
import * as THREE from 'three';
import { clamp, lerp, rand, damp, smoothstep, TAU, chance } from './util.js';

const SKY_VS = `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const SKY_FS = `
varying vec3 vPos;
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom; uniform float uSunY; uniform vec3 uSunDir; uniform vec3 uSunColor;
void main(){
  vec3 dir = normalize(vPos);
  float h = dir.y;
  vec3 col = mix(uHorizon, uTop, clamp(h*1.6, 0., 1.));
  col = mix(uBottom, col, clamp(h*3.+.4, 0., 1.));
  // sun/moon glow
  float sunD = max(dot(dir, normalize(uSunDir)), 0.);
  col += uSunColor * pow(sunD, 24.) * .9;
  col += uSunColor * pow(sunD, 4.) * .18;
  gl_FragColor = vec4(col, 1.);
}`;

export class Weather {
  constructor(scene, camera, renderer) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.timeOfDay = .32;       // 0..1 (0=midnight)
    this.dayLength = 1400;      // seconds per full day
    this.timePaused = false;
    this.quality = 'high';
    this.wind = new THREE.Vector3(.6, 0, .3);
    this.windStrength = .5;
    this.weather = 'clear';     // clear | cloudy | rain | storm | snow | fog
    this.weatherTimer = rand(60, 150);
    this.interior = false;
    this.lightningT = rand(4, 12);
    this.flash = 0;
    this.onThunder = null;
    this.onWeatherChange = null;
    this.lanternBudget = 6;
    this._lanternT = 0;
    this._region = null;

    // ---- sky dome ----
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x2255aa) },
        uHorizon: { value: new THREE.Color(0xa8c4dd) },
        uBottom: { value: new THREE.Color(0x0a0c10) },
        uSunY: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color(0xffe9b0) },
      },
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), this.skyMat);
    sky.frustumCulled = false;
    scene.add(sky);
    this.sky = sky;

    // ---- lights ----
    this.sun = new THREE.DirectionalLight(0xffeedd, 2.4);
    this.sun.castShadow = true;
    const sm = this.quality === 'low' ? 512 : this.quality === 'medium' ? 1024 : 2048;
    this.sun.shadow.mapSize.set(sm, sm);
    this.sun.shadow.camera.left = -70; this.sun.shadow.camera.right = 70;
    this.sun.shadow.camera.top = 70; this.sun.shadow.camera.bottom = -70;
    this.sun.shadow.camera.near = 10; this.sun.shadow.camera.far = 320;
    this.sun.shadow.bias = -.0015;
    scene.add(this.sun); scene.add(this.sun.target);
    this.moon = new THREE.DirectionalLight(0x8899cc, 0);
    scene.add(this.moon); scene.add(this.moon.target);
    this.hemi = new THREE.HemisphereLight(0xbfd4e8, 0x3a3524, .9);
    scene.add(this.hemi);

    // ---- stars ----
    const starGeo = new THREE.BufferGeometry();
    const sp = new Float32Array(700 * 3);
    for (let i = 0; i < 700; i++) {
      const a = rand(0, TAU), b = rand(0, Math.PI * .55), r = 850;
      sp[i * 3] = Math.cos(a) * Math.sin(b) * r;
      sp[i * 3 + 1] = Math.cos(b) * r;
      sp[i * 3 + 2] = Math.sin(a) * Math.sin(b) * r;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    // ---- sun & moon sprites ----
    this.sunSprite = this._disc(0xffe9b0, 46);
    this.moonSprite = this._disc(0xdde4f0, 26);
    scene.add(this.sunSprite, this.moonSprite);

    // ---- fog ----
    scene.fog = new THREE.FogExp2(0xa8c4dd, .0055);

    // ---- rain ----
    this._buildRain();
    // ---- snow ----
    this._buildSnow();
    // ---- petals ----
    this._buildPetals();
    // ---- fireflies ----
    this._buildFireflies();
  }

  _disc(color, size) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    const c = new THREE.Color(color);
    g.addColorStop(0, `rgba(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0},1)`);
    g.addColorStop(.4, `rgba(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0},.7)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    spr.scale.setScalar(size);
    spr.frustumCulled = false;
    return spr;
  }

  _buildRain() {
    const N = this.quality === 'low' ? 200 : this.quality === 'medium' ? 450 : 800;
    this.rainN = N;
    const pos = new Float32Array(N * 6);
    this.rainVel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) this._resetDrop(i, pos, new THREE.Vector3(), true);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rainMat = new THREE.LineBasicMaterial({ color: 0x9db8cc, transparent: true, opacity: 0, depthWrite: false });
    this.rain = new THREE.LineSegments(geo, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.scene.add(this.rain);
  }
  _resetDrop(i, pos, center, initial = false) {
    const r = 34;
    const x = center.x + rand(-r, r), z = center.z + rand(-r, r);
    const y = center.y + (initial ? rand(-6, 26) : rand(16, 26));
    pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = z;
    pos[i * 6 + 3] = x + this.wind.x * .06; pos[i * 6 + 4] = y - .7 - Math.abs(this.windStrength) * .3; pos[i * 6 + 5] = z + this.wind.z * .06;
    this.rainVel[i * 3 + 1] = -rand(19, 26);
  }
  _buildSnow() {
    const N = this.quality === 'low' ? 150 : this.quality === 'medium' ? 350 : 600;
    this.snowN = N;
    const pos = new Float32Array(N * 3);
    this.snowPhase = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = rand(-35, 35); pos[i * 3 + 1] = rand(0, 26); pos[i * 3 + 2] = rand(-35, 35);
      this.snowPhase[i] = rand(0, TAU);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.snowMat = new THREE.PointsMaterial({ color: 0xf0f6ff, size: .17, transparent: true, opacity: 0, depthWrite: false });
    this.snow = new THREE.Points(geo, this.snowMat);
    this.snow.frustumCulled = false;
    this.snow.visible = false;
    this.scene.add(this.snow);
  }
  _buildPetals() {
    const N = this.quality === 'low' ? 80 : 220;
    this.petalN = N;
    const pos = new Float32Array(N * 3);
    this.petalPhase = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = rand(-40, 40); pos[i * 3 + 1] = rand(0, 16); pos[i * 3 + 2] = rand(-40, 40);
      this.petalPhase[i * 2] = rand(0, TAU); this.petalPhase[i * 2 + 1] = rand(.5, 1.5);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.petalMat = new THREE.PointsMaterial({ color: 0xf2b8c8, size: .22, transparent: true, opacity: 0, depthWrite: false });
    this.petals = new THREE.Points(geo, this.petalMat);
    this.petals.frustumCulled = false;
    this.scene.add(this.petals);
  }
  _buildFireflies() {
    const N = this.quality === 'low' ? 40 : 110;
    this.flyN = N;
    const pos = new Float32Array(N * 3);
    this.flyPhase = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = rand(-30, 30); pos[i * 3 + 1] = rand(.5, 5); pos[i * 3 + 2] = rand(-30, 30);
      this.flyPhase[i * 3] = rand(0, TAU); this.flyPhase[i * 3 + 1] = rand(.2, 1); this.flyPhase[i * 3 + 2] = rand(0, TAU);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.flyMat = new THREE.PointsMaterial({ color: 0xccff88, size: .3, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    this.fireflies = new THREE.Points(geo, this.flyMat);
    this.fireflies.frustumCulled = false;
    this.scene.add(this.fireflies);
  }

  setQuality(q) {
    this.quality = q;
    this.sun.castShadow = q !== 'low';
    const sm = q === 'low' ? 512 : q === 'medium' ? 1024 : 2048;
    this.sun.shadow.mapSize.set(sm, sm);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
  }

  setWeather(kind, immediate = false) {
    if (this.weather === kind) return;
    this.weather = kind;
    this.onWeatherChange?.(kind);
  }

  _pickWeather(region) {
    const r = Math.random();
    if (!region) return 'clear';
    switch (region.id) {
      case 'snow': return r < .45 ? 'snow' : r < .65 ? 'cloudy' : r < .8 ? 'clear' : 'storm';
      case 'castle': return r < .3 ? 'fog' : r < .5 ? 'storm' : r < .75 ? 'cloudy' : 'clear';
      case 'shrine': return r < .25 ? 'fog' : r < .45 ? 'rain' : r < .7 ? 'cloudy' : 'clear';
      case 'cave': return r < .3 ? 'rain' : r < .6 ? 'cloudy' : 'clear';
      default: return r < .12 ? 'rain' : r < .3 ? 'storm' : r < .55 ? 'cloudy' : 'clear';
    }
  }

  update(dt, ctx) {
    // ctx: {playerPos, region, world, night?}
    const t = this.timePaused ? 0 : dt;
    if (!this.timePaused) this.timeOfDay = (this.timeOfDay + t / this.dayLength) % 1;
    const tod = this.timeOfDay;
    // sun angle: 0=midnight
    const sunAngle = (tod - .25) * TAU; // noon at .5
    const sunY = Math.sin(sunAngle), sunX = Math.cos(sunAngle);
    const dayF = clamp(smoothstep(-.12, .22, sunY), 0, 1);      // 0 night .. 1 day
    const duskF = clamp(1 - Math.abs(sunY) / .3, 0, 1) * clamp(sunY + .3, 0, 1); // near horizon
    const nightF = 1 - dayF;

    // weather cycle
    if (!this.interior) {
      this.weatherTimer -= t;
      if (this.weatherTimer <= 0) {
        this.weather = this._pickWeather(ctx.region);
        this.weatherTimer = rand(70, 200);
        this.onWeatherChange?.(this.weather);
      }
    }
    const w = this.weather;
    const raining = (w === 'rain' || w === 'storm') && !this.interior;
    const snowing = (w === 'snow' || (w === 'storm' && ctx.region?.id === 'snow')) && !this.interior;

    // ---- sky colors ----
    const u = this.skyMat.uniforms;
    const dayTop = new THREE.Color(0x3a72c4), nightTop = new THREE.Color(0x04060f);
    const dayHor = new THREE.Color(0xb8d0e4), nightHor = new THREE.Color(0x0a0e1c);
    const duskHor = new THREE.Color(0xe8703a), duskTop = new THREE.Color(0x4a3a6a);
    const overcast = w === 'cloudy' || w === 'rain' || w === 'storm' || w === 'fog';
    const top = nightTop.clone().lerp(dayTop, dayF).lerp(duskTop, duskF * .8);
    const hor = nightHor.clone().lerp(dayHor, dayF).lerp(duskHor, duskF * .9);
    if (overcast) { const grey = new THREE.Color(0x555a60).lerp(new THREE.Color(0x22242a), nightF); top.lerp(grey, .7); hor.lerp(grey, .6); }
    if (this.flash > 0) { top.lerp(new THREE.Color(0xcfe0ff), this.flash); hor.lerp(new THREE.Color(0xcfe0ff), this.flash); }
    u.uTop.value.copy(top); u.uHorizon.value.copy(hor); u.uBottom.value.copy(hor).multiplyScalar(.35);
    u.uSunDir.value.set(sunX, sunY, .3).normalize();
    u.uSunColor.value.setHex(0xffe9b0).lerp(new THREE.Color(0xff7733), duskF).multiplyScalar(this.interior ? .1 : 1);

    // ---- lights ----
    const p = ctx.playerPos;
    if (this.interior) {
      this.sun.intensity = damp(this.sun.intensity, .12, 3, dt);
      this.moon.intensity = damp(this.moon.intensity, 0, 3, dt);
      this.hemi.intensity = damp(this.hemi.intensity, .35, 3, dt);
      this.hemi.color.setHex(0x334455); this.hemi.groundColor.setHex(0x1a1410);
    } else {
      this.sun.intensity = damp(this.sun.intensity, dayF * (overcast ? 1.1 : 2.6) + (this.flash > .3 ? 3 : 0), 4, dt);
      this.sun.color.setHex(0xffeedd).lerp(new THREE.Color(0xff9955), duskF * .8);
      this.moon.intensity = damp(this.moon.intensity, nightF * .5, 4, dt);
      this.hemi.intensity = damp(this.hemi.intensity, lerp(.22, .95, dayF) * (overcast ? 1.15 : 1), 4, dt);
      this.hemi.color.setHex(0xbfd4e8).lerp(new THREE.Color(0x223355), nightF);
    }
    const lightDir = this._lightDir = new THREE.Vector3(sunX, Math.max(sunY, .05), .35).normalize();
    if (nightF > .5) lightDir.set(-sunX, Math.max(-sunY, .1), .35).normalize();
    this.sun.position.copy(p).addScaledVector(lightDir, 140);
    this.sun.target.position.copy(p);
    this.moon.position.copy(p).addScaledVector(lightDir, 120);
    this.moon.target.position.copy(p);

    // ---- fog ----
    const fogBase = new THREE.Color(0x0a0e18).lerp(hor, dayF);
    if (this.interior) fogBase.multiplyScalar(.25);
    let fogDensity = lerp(.0075, .0032, dayF);
    if (overcast) fogDensity *= w === 'fog' ? 2.6 : 1.5;
    if (raining) fogDensity *= 1.5;
    if (this.interior) fogDensity = ctx.region?.id === 'cave' || ctx.region?.dungeon === 'cave' ? .03 : .022;
    this.scene.fog.color.lerp(fogBase, 1 - Math.exp(-2 * dt));
    this.scene.fog.density = damp(this.scene.fog.density, fogDensity, 2, dt);
    this.renderer.setClearColor(this.scene.fog.color);

    // ---- celestial sprites ----
    this.sky.position.copy(this.camera.position);
    this.stars.position.copy(this.camera.position);
    this.starMat.opacity = this.interior ? 0 : nightF * (overcast ? .15 : .9);
    this.sunSprite.position.copy(this.camera.position).addScaledVector(new THREE.Vector3(sunX, sunY, .3).normalize(), 700);
    this.sunSprite.material.opacity = clamp(sunY * 3, 0, 1) * (overcast ? .25 : 1);
    this.moonSprite.position.copy(this.camera.position).addScaledVector(new THREE.Vector3(-sunX, -sunY, .3).normalize(), 700);
    this.moonSprite.material.opacity = clamp(-sunY * 3, 0, 1) * nightF * (overcast ? .2 : 1);

    // ---- rain ----
    this.rain.visible = raining && this.quality !== 'low' ? true : raining;
    this.rainMat.opacity = damp(this.rainMat.opacity, raining ? (w === 'storm' ? .5 : .34) : 0, 3, dt);
    if (raining) this._updateRain(dt, p);
    // ---- snow ----
    this.snow.visible = snowing;
    this.snowMat.opacity = damp(this.snowMat.opacity, snowing ? .85 : 0, 3, dt);
    if (snowing) this._updateSnow(dt, p, ctx.time || 0);
    // ---- petals (sakura region) ----
    const petalRegion = ctx.region && (ctx.region.id === 'sakura' || ctx.region.id === 'village');
    this.petals.visible = !!petalRegion && !this.interior;
    this.petalMat.opacity = damp(this.petalMat.opacity, petalRegion && !this.interior ? .9 : 0, 2, dt);
    if (petalRegion && !this.interior) this._updatePetals(dt, p, ctx.time || 0);
    // ---- fireflies (night forest/bamboo) ----
    const flyRegion = ctx.region && ['bamboo', 'forest', 'sakura', 'village', 'wilds'].includes(ctx.region.id);
    const flyOn = flyRegion && nightF > .45 && !this.interior && !raining;
    this.fireflies.visible = flyOn;
    this.flyMat.opacity = damp(this.flyMat.opacity, flyOn ? .8 + Math.sin((ctx.time || 0) * 3) * .2 : 0, 2, dt);
    if (flyOn) this._updateFireflies(dt, p, ctx.time || 0);

    // ---- lightning ----
    if (w === 'storm' && !this.interior) {
      this.lightningT -= t;
      if (this.lightningT <= 0) {
        this.flash = 1;
        this.lightningT = rand(6, 18);
        const delay = rand(400, 1800);
        setTimeout(() => this.onThunder?.(), delay);
      }
    }
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 4.5);

    // ---- lantern budget ----
    this._lanternT -= dt;
    if (this._lanternT <= 0 && ctx.world) {
      this._lanternT = .5;
      const lights = ctx.world.lights;
      lights.sort((a, b) => ((a.x - p.x) ** 2 + (a.z - p.z) ** 2) - ((b.x - p.x) ** 2 + (b.z - p.z) ** 2));
      for (let i = 0; i < lights.length; i++) {
        const L = lights[i];
        const base = L.base ?? L.light.userData?.base ?? 6;
        L.light.userData.base = base;
        L.light.visible = i < this.lanternBudget;
      }
    }
    // wind drift
    this.windStrength = .4 + Math.sin((ctx.time || 0) * .13) * .3 + (w === 'storm' ? .9 : 0);
    this.wind.set(Math.cos(this._windA = (this._windA || 0) + dt * .01) * this.windStrength, 0, Math.sin((this._windA || 0) * .7) * this.windStrength * .6);
  }

  _updateRain(dt, p) {
    const pos = this.rain.geometry.attributes.position;
    const arr = pos.array;
    for (let i = 0; i < this.rainN; i++) {
      const vy = this.rainVel[i * 3 + 1];
      arr[i * 6 + 1] += vy * dt;
      arr[i * 6] += this.wind.x * dt * 3;
      arr[i * 6 + 2] += this.wind.z * dt * 3;
      arr[i * 6 + 4] = arr[i * 6 + 1] - .8;
      arr[i * 6 + 3] = arr[i * 6] - this.wind.x * .05;
      arr[i * 6 + 5] = arr[i * 6 + 2] - this.wind.z * .05;
      if (arr[i * 6 + 1] < p.y - 8 || Math.abs(arr[i * 6] - p.x) > 40 || Math.abs(arr[i * 6 + 2] - p.z) > 40) {
        this._resetDrop(i, arr, p);
      }
    }
    pos.needsUpdate = true;
  }
  _updateSnow(dt, p, time) {
    const pos = this.snow.geometry.attributes.position;
    const arr = pos.array;
    this.snow.position.set(p.x, p.y - 4, p.z);
    for (let i = 0; i < this.snowN; i++) {
      arr[i * 3 + 1] -= (1.2 + (i % 5) * .25) * dt;
      arr[i * 3] += Math.sin(time * this.snowPhase[i]) * dt * .8 + this.wind.x * dt * .5;
      arr[i * 3 + 2] += Math.cos(time * this.snowPhase[i] * .7) * dt * .6 + this.wind.z * dt * .5;
      if (arr[i * 3 + 1] < -2) { arr[i * 3 + 1] = 28; arr[i * 3] = rand(-35, 35); arr[i * 3 + 2] = rand(-35, 35); }
      if (Math.abs(arr[i * 3]) > 38) arr[i * 3] *= -.95;
      if (Math.abs(arr[i * 3 + 2]) > 38) arr[i * 3 + 2] *= -.95;
    }
    pos.needsUpdate = true;
  }
  _updatePetals(dt, p, time) {
    const pos = this.petals.geometry.attributes.position;
    const arr = pos.array;
    this.petals.position.set(p.x, p.y, p.z);
    for (let i = 0; i < this.petalN; i++) {
      const ph = this.petalPhase[i * 2], sp = this.petalPhase[i * 2 + 1];
      arr[i * 3 + 1] -= (.5 + sp * .4) * dt;
      arr[i * 3] += (Math.sin(time * 1.3 + ph) * .8 + this.wind.x * .9) * dt;
      arr[i * 3 + 2] += (Math.cos(time * 1.1 + ph) * .6 + this.wind.z * .9) * dt;
      if (arr[i * 3 + 1] < -3) { arr[i * 3 + 1] = 14 + rand(0, 4); arr[i * 3] = rand(-40, 40); arr[i * 3 + 2] = rand(-40, 40); }
      if (Math.abs(arr[i * 3]) > 42) arr[i * 3] *= -.95;
      if (Math.abs(arr[i * 3 + 2]) > 42) arr[i * 3 + 2] *= -.95;
    }
    pos.needsUpdate = true;
  }
  _updateFireflies(dt, p, time) {
    const pos = this.fireflies.geometry.attributes.position;
    const arr = pos.array;
    this.fireflies.position.set(p.x, p.y, p.z);
    for (let i = 0; i < this.flyN; i++) {
      const a = this.flyPhase[i * 3], b = this.flyPhase[i * 3 + 1], c = this.flyPhase[i * 3 + 2];
      arr[i * 3] += Math.sin(time * b + a) * dt * 1.4;
      arr[i * 3 + 1] += Math.sin(time * b * 1.7 + c) * dt * .5;
      arr[i * 3 + 2] += Math.cos(time * b * .8 + c) * dt * 1.4;
      if (Math.abs(arr[i * 3]) > 32) arr[i * 3] *= -.9;
      if (Math.abs(arr[i * 3 + 2]) > 32) arr[i * 3 + 2] *= -.9;
      arr[i * 3 + 1] = clamp(arr[i * 3 + 1], .3, 7);
    }
    pos.needsUpdate = true;
  }

  get isNight() { return this.timeOfDay < .22 || this.timeOfDay > .8; }
  get nightFactor() { const sunY = Math.sin((this.timeOfDay - .25) * TAU); return 1 - clamp(smoothstep(-.12, .22, sunY), 0, 1); }
}