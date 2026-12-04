// ============================================================
// world.js — terrain heightfield, regions, structures, props,
// interactables, spawn tables, dungeons, minimap.
// Deterministic: seeded RNG so the world is identical every load.
// ============================================================
import * as THREE from 'three';
import { Noise2D, mulberry32, clamp, smoothstep, lerp, rand } from './util.js';
import { mat } from './rig.js';

export const WORLD = { size: 900, half: 450, water: 0, isle: { x: 0, z: -60 }, isleR: 420 };
export const DUNGEON = { sanctuary: { x: 3000, z: 3000, r: 120 }, cave: { x: 3600, z: 3600, r: 150 } };

// ---------------- REGIONS ----------------
export const REGIONS = [
  { id: 'village', name: 'Hinomura', jp: '日の村', sub: 'The Sun Village — last ember of the empire', x: 0, z: 140, r: 85, ambient: 'village', music: 'village', safe: true },
  { id: 'sakura', name: 'Whispering Blossoms', jp: '桜の囁き', sub: 'Cherry fields where petals remember the dead', x: -130, z: 40, r: 130, ambient: 'field', music: 'explore' },
  { id: 'bamboo', name: 'Grove of Thousand Whispers', jp: '千の囁きの竹', sub: 'Bamboo that leans in to listen', x: 180, z: 60, r: 140, ambient: 'bamboo', music: 'explore' },
  { id: 'shrine', name: 'The Weeping Shrine', jp: '泣く神社', sub: 'Moonlight, bone, and old grief', x: -215, z: -75, r: 100, ambient: 'shrine', music: 'explore' },
  { id: 'snow', name: 'Frozen Pass', jp: '氷の峠', sub: 'The mountain keeps its own law', x: 240, z: -240, r: 180, ambient: 'snow', music: 'explore' },
  { id: 'cave', name: 'Emberdeep Hills', jp: '熾火の丘', sub: 'Something paces beneath the roots', x: -240, z: -245, r: 100, ambient: 'forest', music: 'explore' },
  { id: 'castle', name: 'Kurogane Castle', jp: '黒鉄城', sub: 'Throne of ash, seat of the Black Sun', x: 0, z: -310, r: 150, ambient: 'castle', music: 'explore' },
  { id: 'throne', name: 'Throne of Ash', jp: '灰の玉座', sub: '', x: 0, z: -330, r: 34, ambient: 'castle', music: 'explore', sub2: true },
  { id: 'forest', name: 'The Pale Wood', jp: '淡い林', sub: 'Old forest, older shadows', x: 120, z: 220, r: 120, ambient: 'forest', music: 'explore' },
];
export const SUBREGIONS = [
  { id: 'bamboo_camp', name: 'Ashen Camp', jp: '灰の营地', x: 215, z: 10, r: 30 },
  { id: 'sanctuary', name: 'The Sunken Sanctuary', jp: '沈める聖域', x: DUNGEON.sanctuary.x, z: DUNGEON.sanctuary.z, r: 110, dungeon: 'sanctuary' },
  { id: 'emberdeep', name: 'The Emberdeep', jp: '熾火の深層', x: DUNGEON.cave.x, z: DUNGEON.cave.z, r: 140, dungeon: 'cave' },
  { id: 'hunter_camp', name: 'Tsurugi Camp', jp: '剣の营地', x: 205, z: -195, r: 34 },
];

// ---------------- PATHS (for vertex-color trails) ----------------
const PATHS = [
  [[0, 140], [-40, 110], [-90, 75], [-130, 40]],                       // village -> sakura
  [[0, 140], [60, 120], [120, 90], [175, 65]],                         // village -> bamboo
  [[0, 140], [-70, 90], [-150, 20], [-200, -50], [-215, -75]],         // village -> shrine
  [[-130, 40], [-40, 30], [60, 40], [170, 55]],                        // sakura -> bamboo
  [[175, 65], [200, 0], [215, 10], [230, -80], [240, -180], [235, -235]], // bamboo -> camp -> snow
  [[0, 140], [10, 60], [20, -40], [10, -160], [0, -260], [0, -305]],   // village -> castle
  [[-215, -75], [-230, -140], [-238, -200], [-240, -240]],             // shrine -> cave hills
  [[-130, 40], [-150, 120], [-120, 190], [-40, 210], [60, 220], [120, 220]], // sakura -> pale wood
];

// ============================================================
export class World {
  constructor(scene) {
    this.scene = scene;
    this.noise = new Noise2D(90210);
    this.rng = mulberry32(777);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.colliders = [];      // {x,z,r}
    this.interactables = [];  // {id,type,x,y,z,data,mesh}
    this.enemySpawns = [];    // {enemy,x,z,r,region}
    this.npcSpawns = [];      // {id,x,z,yaw,region}
    this.shrines = [];        // fast travel {id,name,x,z,region}
    this.lights = [];         // dynamic lantern lights {light, x, z}
    this.flags = [];          // animated banners
    this.fires = [];          // {pos, light}
    this.chests = [];
    this.interior = null;     // 'sanctuary' | 'cave' | null
    this.time = 0;
  }

  // ---------------- height field ----------------
  heightAt(x, z) {
    const n = this.noise;
    let h = n.fbm(x * 0.0045, z * 0.0045, 4) * 13 + 9;
    h += n.get(x * 0.02, z * 0.02) * 0.7;
    // island falloff -> sea
    const dc = Math.hypot(x - WORLD.isle.x, z - WORLD.isle.z);
    h -= smoothstep(320, 460, dc) * 78;
    // regions (sequential blend)
    const blend = (cx, cz, r, inner, target) => {
      const d = Math.hypot(x - cx, z - cz);
      const w = 1 - smoothstep(r * inner, r, d);
      if (w > 0) h = lerp(h, typeof target === 'function' ? target(d, x, z) : target, w);
    };
    blend(0, 140, 90, .5, 6.5);                                        // village flat
    blend(-130, 40, 135, .55, (d, x, z) => 9 + n.fbm(x * .01, z * .01, 2) * 2); // sakura
    blend(-60, 8, 46, .5, -4.5);                                       // lake
    blend(180, 60, 145, .55, (d, x, z) => 10 + n.ridge(x * .008, z * .008, 3) * 5); // bamboo
    blend(-215, -75, 105, .45, d => 12 + 20 * Math.pow(Math.max(0, 1 - d / 105), 1.4)); // shrine hill
    blend(240, -240, 185, .5, d => 8 + 96 * Math.pow(Math.max(0, 1 - d / 185), 1.7));   // mountain
    blend(-240, -245, 95, .45, d => 10 + 36 * Math.pow(Math.max(0, 1 - d / 95), 1.5));  // cave hills
    blend(0, -310, 140, .62, d => d < 92 ? 34 : 34 - (d - 92) * 1.1);  // castle plateau
    blend(205, -195, 30, .5, 30);                                      // hunter camp shelf
    return h;
  }
  groundAt(x, z) {
    for (const key in DUNGEON) {
      const d = DUNGEON[key];
      if (Math.hypot(x - d.x, z - d.z) < d.r) return 0.2;
    }
    return this.heightAt(x, z);
  }
  inDungeon(x, z) {
    for (const key in DUNGEON) {
      const d = DUNGEON[key];
      if (Math.hypot(x - d.x, z - d.z) < d.r + 20) return key;
    }
    return null;
  }
  inWater(x, z) { return this.groundAt(x, z) < WORLD.water - .25 && !this.inDungeon(x, z); }

  // ---------------- build ----------------
  build(onProgress) {
    const steps = [
      ['Sculpting the land', () => this._terrain()],
      ['Filling the lakes and sea', () => this._water()],
      ['Raising Hinomura village', () => this._village()],
      ['Planting the blossom fields', () => this._sakuraRegion()],
      ['Growing the bamboo grove', () => this._bambooRegion()],
      ['Building the Weeping Shrine', () => this._shrineRegion()],
      ['Carving the Frozen Pass', () => this._snowRegion()],
      ['Opening the Emberdeep', () => this._caveHills()],
      ['Walling Kurogane Castle', () => this._castleRegion()],
      ['Scattering the pale wood', () => this._forestRegion()],
      ['Hiding treasures and secrets', () => this._placeSecrets()],
      ['Building the Sunken Sanctuary', () => this._buildSanctuary()],
      ['Building the Emberdeep arena', () => this._buildCaveDungeon()],
      ['Waking the spirits', () => this._finalize()],
    ];
    return new Promise(resolve => {
      let i = 0;
      const next = () => {
        if (i >= steps.length) { onProgress?.(1); resolve(this); return; }
        const [label, fn] = steps[i];
        onProgress?.(i / steps.length, label);
        setTimeout(() => { fn(); i++; next(); }, 16);
      };
      next();
    });
  }

  _mat(color, o) { return mat(color, o); }
  _addCollider(x, z, r) { this.colliders.push({ x, z, r }); }
  _interact(o) { o.y ??= this.groundAt(o.x, o.z); this.interactables.push(o); return o; }

  // ---------------- terrain ----------------
  _terrain() {
    const S = WORLD.size, SEG = 200;
    const geo = new THREE.PlaneGeometry(S, S, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const n = this.noise;
    // path distance lookup (cheap): sample path points
    const pathPts = PATHS.flat();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = this.heightAt(x, z);
      pos.setY(i, h);
      // ---- color by biome/slope/height ----
      let col = new THREE.Color(0x4a6b33); // base grass
      // region weights
      const wV = 1 - smoothstep(60, 110, Math.hypot(x, z - 140));
      const wS = 1 - smoothstep(90, 150, Math.hypot(x + 130, z - 40));
      const wB = 1 - smoothstep(100, 170, Math.hypot(x - 180, z - 60));
      const wSh = 1 - smoothstep(70, 120, Math.hypot(x + 215, z + 75));
      const wC = 1 - smoothstep(90, 140, Math.hypot(x - 0, z + 310));
      const wM = 1 - smoothstep(120, 200, Math.hypot(x - 240, z + 240));
      const wW = 1 - smoothstep(80, 130, Math.hypot(x + 240, z + 245));
      const snowLine = h > 52 || (wM > .3 && h > 38);
      if (snowLine) { c.setHex(0xe8eef4); col.lerp(c, .85); }
      if (wM > .2 && !snowLine) { c.setHex(0x5d6656); col.lerp(c, wM * .7); }       // rocky mountain
      if (wSh > .2) { c.setHex(0x6a6f62); col.lerp(c, wSh * .55); }                  // shrine rock
      if (wW > .2) { c.setHex(0x51584a); col.lerp(c, wW * .5); }                     // cave hills dark
      if (wC > .2) { c.setHex(0x4c5244); col.lerp(c, wC * .6); }                     // castle grounds
      if (wS > .25) { const pink = new THREE.Color(0x7d7a4e); c.copy(pink); col.lerp(c, wS * .35); } // blossom tint
      if (wB > .25) { c.setHex(0x3d5c2e); col.lerp(c, wB * .6); }                    // bamboo dark green
      if (h < 1.2) { c.setHex(0xbfa97e); col.lerp(c, smoothstep(1.2, -.5, h)); }     // sand
      if (h < -1) { c.setHex(0x3d5a63); col.lerp(c, .8); }                           // seabed
      // slope rock
      const sl = Math.abs(n.get(x * .02 + 40, z * .02 - 40));
      if (sl > .55 && h > 3 && h < 52) { c.setHex(0x6e6a60); col.lerp(c, (sl - .55) * 2.2); }
      // noise variation
      const v = 1 + n.get(x * .05, z * .05) * .09;
      col.multiplyScalar(v);
      // paths: dirt
      let dp = 1e9;
      for (let p = 0; p < pathPts.length - 2; p += 2) {
        const ax = pathPts[p][0], az = pathPts[p][1], bx = pathPts[p + 2][0], bz = pathPts[p + 2][1];
        const vx = bx - ax, vz = bz - az;
        const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz + .001), 0, 1);
        const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
        if (d < dp) dp = d;
      }
      if (dp < 4.5 && h > 1) { c.setHex(0x8a7350); col.lerp(c, (1 - dp / 4.5) * .8); }
      colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
    }
    geo.computeVertexNormals();
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0, flatShading: false });
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true;
    this.terrain = mesh;
    this.group.add(mesh);
  }

  _water() {
    const geo = new THREE.PlaneGeometry(WORLD.size * 1.4, WORLD.size * 1.4, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: 0x2a5a66, transparent: true, opacity: .82, roughness: .25, metalness: .35 });
    const water = new THREE.Mesh(geo, m);
    water.position.set(WORLD.isle.x, WORLD.water - .35, WORLD.isle.z);
    this.water = water;
    this.group.add(water);
    // second shimmer layer
    const m2 = new THREE.MeshStandardMaterial({ color: 0x3f7f8c, transparent: true, opacity: .3, roughness: .1, metalness: .5 });
    const w2 = new THREE.Mesh(geo.clone(), m2);
    w2.position.copy(water.position); w2.position.y += .06;
    this.group.add(w2); this.water2 = w2;
  }

  // ---------------- structure helpers ----------------
  _house(x, z, yaw, opts = {}) {
    const g = new THREE.Group();
    const w = opts.w ?? 6, d = opts.d ?? 5, h = opts.h ?? 2.6;
    const wallM = this._mat(0x9a8460, { rough: .95 });
    const woodM = this._mat(0x4a3524, { rough: .9 });
    const roofM = this._mat(opts.roof ?? 0x3a3f46, { rough: .85 });
    const base = box(w + .6, .3, d + .6, this._mat(0x6e6252, { rough: 1 }), 0, .15, 0);
    const walls = box(w, h, d, wallM, 0, h / 2 + .3, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * .82, h * .9, 4), roofM);
    roof.position.y = h + .3 + h * .42; roof.rotation.y = Math.PI / 4;
    const door = box(1.1, 1.8, .1, woodM, 0, 1.2, d / 2 + .05);
    const beam1 = box(w + .2, .16, .16, woodM, 0, h + .25, d / 2);
    g.add(base, walls, roof, door, beam1);
    if (opts.lantern) {
      const lan = this._stoneLantern(false);
      lan.position.set(w / 2 + 1, 0, d / 2);
      g.add(lan);
      this._registerLantern(x + Math.cos(yaw) * (w / 2 + 1) - Math.sin(yaw) * (d / 2), z + Math.cos(yaw) * (d / 2) + Math.sin(yaw) * (w / 2 + 1), lan);
    }
    g.position.set(x, this.heightAt(x, z), z);
    g.rotation.y = yaw;
    this.group.add(g);
    this._addCollider(x, z, Math.max(w, d) * .62);
    return g;
  }

  _stoneLantern(light = true) {
    const g = new THREE.Group();
    const stoneM = this._mat(0x7a7a70, { rough: .95 });
    const base = cyl(.3, .4, .3, 6, stoneM, 0, .15, 0);
    const post = cyl(.14, .16, 1.0, 6, stoneM, 0, .8, 0);
    const housing = box(.44, .4, .44, stoneM, 0, 1.5, 0);
    const glow = box(.3, .28, .3, this._mat(0xffcc77, { emissive: 0xffaa44, emissiveIntensity: 1.6, rough: .5 }), 0, 1.5, 0);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(.42, .3, 4), stoneM);
    cap.position.y = 1.85; cap.rotation.y = Math.PI / 4;
    g.add(base, post, housing, glow, cap);
    g.userData.glow = glow;
    if (light) {
      const pl = new THREE.PointLight(0xffaa55, 6, 14, 2);
      pl.position.y = 1.5;
      g.add(pl);
      this._pendLight = pl;
    }
    return g;
  }
  _registerLantern(x, z, group) {
    const pl = this._pendLight; this._pendLight = null;
    if (pl) this.lights.push({ light: pl, x, z, group });
  }

  _torii(x, z, yaw = 0, scale = 1, color = 0xc8321e) {
    const g = new THREE.Group();
    const m = this._mat(color, { rough: .7 });
    const blackM = this._mat(0x1a1614, { rough: .6 });
    for (const sd of [-1, 1]) {
      const pillar = cyl(.22 * scale, .26 * scale, 5 * scale, 8, m, sd * 1.9 * scale, 2.5 * scale, 0);
      pillar.rotation.z = sd * .03;
      g.add(pillar);
      this._addCollider(x + sd * 1.9 * scale * Math.cos(yaw), z - sd * 1.9 * scale * Math.sin(yaw), .4 * scale);
    }
    const top = box(5.6 * scale, .34 * scale, .5 * scale, blackM, 0, 5.1 * scale, 0);
    top.rotation.z = 0;
    const top2 = box(5.2 * scale, .3 * scale, .42 * scale, m, 0, 4.85 * scale, 0);
    const mid = box(4.6 * scale, .26 * scale, .34 * scale, m, 0, 4.0 * scale, 0);
    const plaque = box(.5 * scale, .7 * scale, .1 * scale, this._mat(0xd4a94e, { metal: .6, rough: .3 }), 0, 4.45 * scale, .2 * scale);
    g.add(top, top2, mid, plaque);
    g.position.set(x, this.heightAt(x, z), z);
    g.rotation.y = yaw;
    this.group.add(g);
    return g;
  }

  _rock(x, z, s, color = 0x6a6a60) {
    const geo = new THREE.IcosahedronGeometry(s, 0);
    const m = this._mat(color, { rough: .95 });
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, this.heightAt(x, z) + s * .3, z);
    mesh.rotation.set(this.rng() * 3, this.rng() * 3, this.rng() * 3);
    mesh.scale.set(1, .7 + this.rng() * .5, 1);
    mesh.castShadow = true;
    this.group.add(mesh);
    if (s > 1.6) this._addCollider(x, z, s * .9);
    return mesh;
  }

  _tent(x, z, yaw, color = 0x7a6242) {
    const g = new THREE.Group();
    const tent = new THREE.Mesh(new THREE.ConeGeometry(2.2, 2.4, 4), this._mat(color, { rough: .95 }));
    tent.position.y = 1.2; tent.rotation.y = Math.PI / 4;
    g.add(tent);
    g.position.set(x, this.heightAt(x, z), z);
    g.rotation.y = yaw;
    this.group.add(g);
    this._addCollider(x, z, 1.8);
    return g;
  }

  _campfire(x, z, big = false) {
    const g = new THREE.Group();
    const y = this.heightAt(x, z);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      const stone = this._rock(x + Math.cos(a) * .6, z + Math.sin(a) * .6, .22, 0x555550);
      stone.position.y = y + .1;
    }
    const logM = this._mat(0x3a2a1a, { rough: 1 });
    for (let i = 0; i < 3; i++) {
      const log = cyl(.07, .09, .9, 5, logM, 0, .18, 0);
      log.rotation.z = Math.PI / 2 - .3; log.rotation.y = i / 3 * Math.PI * 2;
      g.add(log);
    }
    const fireMat = this._mat(0xff6622, { emissive: 0xff4400, emissiveIntensity: 2.4, rough: .4, transparent: true, opacity: .9 });
    const fire = new THREE.Mesh(new THREE.ConeGeometry(big ? .5 : .3, big ? 1 : .6, 6), fireMat);
    fire.position.y = .45;
    g.add(fire);
    const pl = new THREE.PointLight(0xff6622, big ? 30 : 14, big ? 30 : 18, 2);
    pl.position.y = 1;
    g.add(pl);
    this.lights.push({ light: pl, x, z, fire: true, base: big ? 30 : 14 });
    this.fires.push({ x, z, y: y + .8, big });
    g.position.set(x, y, z);
    this.group.add(g);
    g.userData.fire = fire;
    return g;
  }

  _banner(x, z, yaw, color = 0xc8321e, h = 5) {
    const g = new THREE.Group();
    const pole = cyl(.07, .09, h, 6, this._mat(0x2a2018), 0, h / 2, 0);
    g.add(pole);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(.9, h * .55, 1, 4), this._mat(color, { rough: .9, side: THREE.DoubleSide }));
    cloth.position.set(.5, h * .68, 0);
    g.add(cloth);
    g.position.set(x, this.heightAt(x, z), z);
    g.rotation.y = yaw;
    this.group.add(g);
    this.flags.push({ mesh: cloth, phase: this.rng() * 10 });
    return g;
  }

  _fence(x1, z1, x2, z2, n = 8) {
    const m = this._mat(0x4a3a28, { rough: .95 });
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = lerp(x1, x2, t), z = lerp(z1, z2, t);
      const post = box(.14, 1.1, .14, m, x, this.heightAt(x, z) + .55, z);
      this.group.add(post);
    }
  }

  // ---------------- village ----------------
  _village() {
    const R = this.rng;
    // great shrine (west end of village)
    const sx = -34, sz = 150, sy = this.heightAt(sx, sz);
    const shrineG = new THREE.Group();
    const plat = box(12, 1, 9, this._mat(0x6e6252, { rough: 1 }), 0, .5, 0);
    const hall = box(8, 3.4, 5.5, this._mat(0x8a2a1a, { rough: .8 }), 0, 2.7, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(7.6, 2.6, 4), this._mat(0x2c3038, { rough: .8 }));
    roof.position.y = 5.6; roof.rotation.y = Math.PI / 4;
    const roof2 = new THREE.Mesh(new THREE.ConeGeometry(5, 1.4, 4), this._mat(0x2c3038, { rough: .8 }));
    roof2.position.y = 6.9; roof2.rotation.y = Math.PI / 4;
    const doorM = this._mat(0xd4a94e, { metal: .5, rough: .4 });
    const door = box(2, 2.4, .15, doorM, 0, 2.2, 2.8);
    shrineG.add(plat, hall, roof, roof2, door);
    shrineG.position.set(sx, sy, sz);
    this.group.add(shrineG);
    this._addCollider(sx, sz, 6.5);
    this._torii(sx + 12, sz + 6, Math.PI / 2, 1.1);
    // main shrine interactable (rest/save)
    this._interact({ id: 'shrine_village', type: 'shrine', x: sx + 2, z: sz + 5.5, name: 'Hinomura Shrine', region: 'village' });
    this.shrines.push({ id: 'shrine_village', name: 'Hinomura Shrine', x: sx + 2, z: sz + 5.5, region: 'village' });

    // houses ring
    const houseDefs = [
      [16, 122, -.4, {}], [30, 138, -1.2, { lantern: 1 }], [26, 158, -2.2, {}],
      [8, 168, -2.8, { lantern: 1 }], [-12, 164, 2.9, {}], [-24, 140, 1.6, {}],
      [40, 120, -.8, { w: 7, d: 6, roof: 0x4a3020 }], [46, 150, -1.6, {}],
      [-6, 118, .3, { w: 5, d: 4 }], [14, 150, -1.9, { lantern: 1 }],
    ];
    for (const [x, z, yaw, o] of houseDefs) this._house(x, z, yaw, o);

    // forge (Genzo) — east side, open-air
    const fx = 34, fz = 168;
    const forgeG = new THREE.Group();
    const roofF = new THREE.Mesh(new THREE.ConeGeometry(4.4, 2.2, 4), this._mat(0x33261a, { rough: .9 }));
    roofF.position.y = 3.4; roofF.rotation.y = Math.PI / 4;
    for (const [px, pz] of [[-2.4, -2], [2.4, -2], [-2.4, 2], [2.4, 2]]) {
      const post = cyl(.12, .14, 3, 6, this._mat(0x3a2a1a), px, 1.5, pz);
      forgeG.add(post);
    }
    const forgeBase = box(3.4, 1.2, 2.2, this._mat(0x5a5148, { rough: 1 }), 0, .6, 0);
    const coals = box(2.6, .3, 1.5, this._mat(0xff4400, { emissive: 0xff3300, emissiveIntensity: 2.6 }), 0, 1.25, 0);
    const anvil = box(.9, .7, .5, this._mat(0x2a2a2e, { metal: .7, rough: .4 }), 2.6, .75, 1.4);
    forgeG.add(roofF, forgeBase, coals, anvil);
    const firePl = new THREE.PointLight(0xff5511, 20, 20, 2); firePl.position.set(0, 1.6, 0); forgeG.add(firePl);
    this.lights.push({ light: firePl, x: fx, z: fz, fire: true, base: 20 });
    forgeG.position.set(fx, this.heightAt(fx, fz), fz);
    this.group.add(forgeG);
    this.fires.push({ x: fx, z: fz, y: this.heightAt(fx, fz) + 1.4, big: false });
    this._interact({ id: 'forge', type: 'forge', x: fx, z: fz + 2, name: 'Genzo\'s Forge' });
    this._npcSpawn('genzo', fx + .5, fz + 2.6, Math.PI);

    // merchant stall (Akemi)
    const mx = 20, mz = 143;
    const stall = new THREE.Group();
    const awning = box(4.4, .12, 3, this._mat(0x8a3020, { rough: .9 }), 0, 2.4, 0);
    awning.rotation.x = .12;
    for (const [px, pz] of [[-2, -1.3], [2, -1.3], [-2, 1.3], [2, 1.3]]) stall.add(cyl(.08, .09, 2.4, 5, this._mat(0x3a2a1a), px, 1.2, pz));
    const counter = box(4, .9, 1.2, this._mat(0x6a5236, { rough: .95 }), 0, .45, 0);
    stall.add(awning, counter);
    for (let i = 0; i < 5; i++) {
      const crate = box(.5, .4, .5, this._mat(0x8a6a42, { rough: .95 }), -1.5 + i * .75, 1.1, .1);
      stall.add(crate);
    }
    stall.position.set(mx, this.heightAt(mx, mz), mz);
    stall.rotation.y = -.5;
    this.group.add(stall);
    this._interact({ id: 'merchant_akemi', type: 'merchant', x: mx, z: mz + 1.6, name: 'Akemi\'s Stall' });
    this._npcSpawn('akemi', mx, mz + .2, -.5);

    // elder by shrine
    this._npcSpawn('elder', -30, 156, 2.4);

    // child Ren
    this._npcSpawn('child', 12, 132, -1);
    // guard at road
    this._npcSpawn('guard', 2, 108, Math.PI);

    // well
    const wx = 4, wz = 143;
    const well = new THREE.Group();
    const ring = cyl(1, 1.1, .9, 8, this._mat(0x6e6252, { rough: 1 }), 0, .45, 0);
    const waterM = cyl(.85, .85, .1, 8, this._mat(0x2a5a66, { rough: .2, metal: .3 }), 0, .75, 0);
    const postA = box(.12, 2, .12, this._mat(0x3a2a1a), -.9, 1.4, 0), postB = postA.clone(); postB.position.x = .9;
    const roofW = new THREE.Mesh(new THREE.ConeGeometry(1.5, .8, 4), this._mat(0x4a3a2a));
    roofW.position.y = 2.6; roofW.rotation.y = Math.PI / 4;
    well.add(ring, waterM, postA, postB, roofW);
    well.position.set(wx, this.heightAt(wx, wz), wz);
    this.group.add(well);
    this._addCollider(wx, wz, 1.2);

    // trial ground (behind forge)
    const tx = 44, tz = 180;
    const arena = cyl(9, 9, .2, 20, this._mat(0x8a7350, { rough: 1 }), tx, this.heightAt(tx, tz) + .1, tz);
    this.group.add(arena);
    this._interact({ id: 'trial_ground', type: 'trial', x: tx, z: tz, name: 'Trial Grounds' });

    // fences + lanterns along road
    this._fence(-20, 128, -20, 168, 6);
    for (let i = 0; i < 6; i++) {
      const lx = -8 + i * 9, lz = 133 + Math.sin(i) * 3;
      const lan = this._stoneLantern(true);
      lan.position.set(lx, this.heightAt(lx, lz), lz);
      this.group.add(lan);
      this._registerLantern(lx, lz, lan);
    }
    // banners
    this._banner(-2, 126, .4, 0xc8321e, 6);
    this._banner(24, 128, -.3, 0x2c3a4a, 6);

    // graveyard for side quest (below shrine is separate region; here a small memorial)
    // village spawn point marker
    this.spawnPoint = { x: 0, z: 148 };
  }

  _npcSpawn(id, x, z, yaw) {
    this.npcSpawns.push({ id, x, z, yaw, region: this.regionAt(x, z) });
  }

  // ---------------- sakura ----------------
  _sakuraRegion() {
    const R = this.rng;
    const centers = [];
    for (let i = 0; i < 46; i++) {
      const a = R() * Math.PI * 2, d = 15 + R() * 105;
      const x = -130 + Math.cos(a) * d, z = 40 + Math.sin(a) * d;
      if (this.heightAt(x, z) < 1.5) continue;
      centers.push([x, z]);
      this._treeBlossom(x, z, .8 + R() * .7);
    }
    // petals ground patches handled by vertex colors; add stone lantern path
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const x = lerp(-40, -150, t) + R() * 6 - 3, z = lerp(110, 30, t) + R() * 6 - 3;
      if (this.heightAt(x, z) < 1) continue;
      const lan = this._stoneLantern(true);
      lan.position.set(x, this.heightAt(x, z), z);
      this.group.add(lan);
      this._registerLantern(x, z, lan);
    }
    // small field shrine + chest
    const px = -100, pz = 78;
    this._torii(px, pz, .6, .8);
    this._interact({ id: 'chest_sakura1', type: 'chest', x: px + 6, z: pz + 4, loot: { gold: [40, 90], items: ['healing_sake', 'silk'], rarity: 'uncommon' } });
    // pier on lake
    const dockX = -62, dockZ = 26;
    const dock = box(2.2, .25, 10, this._mat(0x5a4630, { rough: .95 }), dockX, WORLD.water + .3, dockZ);
    this.group.add(dock);
    // cherry spirit NPC? no — fox spirit is in bamboo.
    this._interact({ id: 'chest_sakura2', type: 'chest', x: -178, z: -8, loot: { gold: [70, 140], items: ['willow_katana', 'iron_ore'], rarity: 'rare' } });
    // lore
    this._interact({ id: 'lore1', type: 'lore', x: -96, z: 12, lore: 'lore1' });
    // scroll 1
    this._interact({ id: 'scroll_sakura', type: 'pickup', item: 'scroll', x: -150, z: 95, collectible: 'scroll' });
  }

  _treeBlossom(x, z, s) {
    const y = this.heightAt(x, z);
    const g = new THREE.Group();
    const trunk = cyl(.14 * s, .22 * s, 2.2 * s, 6, this._mat(0x4a3226, { rough: .95 }), 0, 1.1 * s, 0);
    g.add(trunk);
    const pinkM = this._mat(0xe8a0b4, { rough: .9 });
    const pinkM2 = this._mat(0xf0bcc8, { rough: .9 });
    for (let i = 0; i < 4; i++) {
      const b = sphere(.85 * s * (0.7 + this.rng() * .5), this.rng() > .5 ? pinkM : pinkM2,
        (this.rng() - .5) * 1.3 * s, (2.2 + this.rng() * .9) * s, (this.rng() - .5) * 1.3 * s, 7);
      g.add(b);
    }
    g.position.set(x, y, z);
    g.rotation.y = this.rng() * 6;
    this.group.add(g);
    if (s > 1.1) this._addCollider(x, z, .5 * s);
    return g;
  }

  // ---------------- bamboo ----------------
  _bambooRegion() {
    const R = this.rng;
    // instanced bamboo culms
    const count = 950;
    const geo = new THREE.CylinderGeometry(.09, .13, 9, 5, 1);
    geo.translate(0, 4.5, 0);
    const m = this._mat(0x5a8a3a, { rough: .85 });
    const inst = new THREE.InstancedMesh(geo, m, count);
    inst.castShadow = true;
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < count * 3 && placed < count; i++) {
      const a = R() * Math.PI * 2, d = R() * 140;
      const x = 180 + Math.cos(a) * d, z = 60 + Math.sin(a) * d;
      const h = this.heightAt(x, z);
      if (h < 2) continue;
      // clear the camp area & main paths
      if (Math.hypot(x - 215, z - 10) < 22) continue;
      if (Math.hypot(x - 180, z - 60) < 8) continue;
      dummy.position.set(x, h - .2, z);
      dummy.rotation.set((R() - .5) * .07, R() * 6, (R() - .5) * .07);
      const sc = .7 + R() * .6;
      dummy.scale.set(sc, sc * (.8 + R() * .5), sc);
      dummy.updateMatrix();
      inst.setMatrixAt(placed++, dummy.matrix);
    }
    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    this.group.add(inst);
    // clumps: darker inner shrubs
    const shrubGeo = new THREE.IcosahedronGeometry(.8, 0);
    const shrub = new THREE.InstancedMesh(shrubGeo, this._mat(0x3d5c2e, { rough: 1 }), 160);
    for (let i = 0; i < 160; i++) {
      const a = R() * Math.PI * 2, d = R() * 140;
      const x = 180 + Math.cos(a) * d, z = 60 + Math.sin(a) * d;
      dummy.position.set(x, this.heightAt(x, z) + .3, z);
      dummy.scale.setScalar(.5 + R());
      dummy.rotation.set(R() * 3, R() * 3, R() * 3);
      dummy.updateMatrix();
      shrub.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(shrub);

    // entrance torii + path
    this._torii(120, 96, -.9, .9);
    // fox statues lining hidden path (north-east corner)
    const foxX = 262, foxZ = 132;
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2;
      const fx = foxX + Math.cos(a) * 7, fz = foxZ + Math.sin(a) * 7;
      this._foxStatue(fx, fz, a + Math.PI);
    }
    this._interact({ id: 'secret_path', type: 'secret', x: foxX, z: foxZ, name: 'Fox Statues' });
    // hidden portal (revealed by quest)
    this._interact({ id: 'portal_sanctuary', type: 'portal', x: foxX, z: foxZ, to: 'sanctuary', hidden: true, name: 'Sunken Sanctuary' });

    // kitsune spirit
    this._npcSpawn('kitsune_spirit', 180, 60, 0);
    this._interact({ id: 'kitsune_shrine', type: 'shrine', x: 184, z: 64, name: 'Fox Stone Shrines', region: 'bamboo' });
    this.shrines.push({ id: 'shrine_bamboo', name: 'Fox Stone Shrines', x: 184, z: 64, region: 'bamboo' });

    // clues (3)
    this._interact({ id: 'clue1', type: 'clue', x: 150, z: 30 });
    this._interact({ id: 'clue2', type: 'clue', x: 210, z: 90 });
    this._interact({ id: 'clue3', type: 'clue', x: 175, z: -20 });

    // raider camp (side quest)
    this._tent(210, 4, .4); this._tent(222, 16, 2.2); this._campfire(215, 10);
    this._interact({ id: 'merchant_crate', type: 'crate', x: 220, z: 6, quest: 'sq_crates' });
    this._banner(212, 14, .8, 0x555040, 4);

    // lore
    this._interact({ id: 'lore5', type: 'lore', x: 245, z: 40, lore: 'lore5' });
    // scroll 2
    this._interact({ id: 'scroll_bamboo', type: 'pickup', item: 'scroll', x: 240, z: 110, collectible: 'scroll' });
    // chest behind waterfall rocks
    this._interact({ id: 'chest_bamboo1', type: 'chest', x: 132, z: 130, loot: { gold: [60, 120], items: ['twin_cicadas', 'iron_ore'], rarity: 'rare' } });
    // enemies
    this._spawn('ninja', 200, 40, 25); this._spawn('ninja', 160, 90, 25);
    this._spawn('raider', 212, 8, 14); this._spawn('raider', 220, 14, 14);
    this._spawn('raider', 208, 18, 14); this._spawn('raider', 224, 2, 14);
    this._spawn('ronin', 150, 110, 30);
  }

  _foxStatue(x, z, yaw) {
    const g = new THREE.Group();
    const stoneM = this._mat(0x8a8478, { rough: .95 });
    const base = box(1, .5, 1, stoneM, 0, .25, 0);
    const body = box(.5, .9, .4, stoneM, 0, .95, 0);
    const head = box(.4, .4, .5, stoneM, 0, 1.6, .1);
    const earL = new THREE.Mesh(new THREE.ConeGeometry(.09, .3, 4), stoneM); earL.position.set(-.14, 1.9, .05); g.add(earL);
    const earR = earL.clone(); earR.position.x = .14; g.add(earR);
    const glowM = this._mat(0xffcc66, { emissive: 0xffaa33, emissiveIntensity: 1.4 });
    const eyeL = box(.07, .07, .02, glowM, -.1, 1.64, .34);
    const eyeR = eyeL.clone(); eyeR.position.x = .1;
    g.add(base, body, head, eyeL, eyeR);
    g.position.set(x, this.heightAt(x, z), z);
    g.rotation.y = yaw;
    this.group.add(g);
    this._addCollider(x, z, .7);
  }

  // ---------------- shrine ----------------
  _shrineRegion() {
    const R = this.rng;
    const cx = -215, cz = -75;
    // torii road (5 stone torii climbing)
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const x = lerp(-170, -222, t), z = lerp(-10, -58, t);
      this._torii(x, z, Math.atan2(-222 + 170, -58 + 10) + Math.PI / 2, .8 + t * .3, 0x8a6a4a);
    }
    // main hall on the hill
    const hx = -222, hz = -92, hy = this.heightAt(hx, hz);
    const hall = new THREE.Group();
    const plat = box(16, 1.6, 12, this._mat(0x6a6a60, { rough: 1 }), 0, .8, 0);
    const steps = box(4, .5, 3, this._mat(0x7a7a70), 0, .3, 7.5);
    const wallM = this._mat(0x5a4030, { rough: .9 });
    const bodyM = box(10, 4.4, 7, wallM, 0, 3.8, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(9.5, 3.4, 4), this._mat(0x24282e, { rough: .8 }));
    roof.position.y = 7.4; roof.rotation.y = Math.PI / 4;
    const ridge = box(6, .4, .8, this._mat(0xd4a94e, { metal: .6, rough: .3 }), 0, 9, 0);
    const doors = box(3, 3.4, .2, this._mat(0x1a1614, { rough: .7 }), 0, 3.3, 3.6);
    // weeping veil — white cloth strips
    for (let i = 0; i < 8; i++) {
      const strip = box(.3, 2.4 + R() * 1.6, .05, this._mat(0xe8e4d8, { rough: .9, transparent: true, opacity: .85 }), -4 + i * 1.15, 5.4, 3.8);
      hall.add(strip);
    }
    hall.add(plat, steps, bodyM, roof, ridge, doors);
    hall.position.set(hx, hy, hz);
    this.group.add(hall);
    this._addCollider(hx, hz, 8);
    // shrine interactable (boss trigger zone marker + rest)
    this._interact({ id: 'shrine_weeping', type: 'shrine', x: hx, z: hz + 10, name: 'Weeping Shrine', region: 'shrine' });
    this.shrines.push({ id: 'shrine_weeping', name: 'Weeping Shrine', x: hx, z: hz + 10, region: 'shrine' });
    // boss altar
    this._interact({ id: 'boss_kagami', type: 'bossAltar', x: hx, z: hz + 2, boss: 'kagami' });
    // graveyard with 8 lanterns (circle)
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      const x = cx + 18 + Math.cos(a) * 11, z = cz + 16 + Math.sin(a) * 11;
      const y = this.heightAt(x, z);
      const grave = box(.7, .9, .2, this._mat(0x7a7a70, { rough: 1 }), x, y + .45, z);
      grave.rotation.y = a + Math.PI / 2;
      this.group.add(grave);
      const lan = this._stoneLantern(i % 2 === 0);
      lan.position.set(x + Math.cos(a) * 1.6, y, z + Math.sin(a) * 1.6);
      this.group.add(lan);
      this._registerLantern(x + Math.cos(a) * 1.6, z + Math.sin(a) * 1.6, lan);
      this._interact({ id: 'grave_lantern_' + i, type: 'lantern', x: lan.position.x, z: lan.position.z, lantern: lan, quest: 'sq_lanterns' });
    }
    this._npcSpawn('gravedigger', cx + 16, cz + 8, -1);
    // mossy rocks + dead trees
    for (let i = 0; i < 18; i++) {
      const a = R() * Math.PI * 2, d = 25 + R() * 60;
      this._rock(cx + Math.cos(a) * d, cz + Math.sin(a) * d, .8 + R() * 2.4, 0x62655a);
    }
    // enemies: skeletons on the road
    this._spawn('skeleton', -180, -25, 18); this._spawn('skeleton', -195, -40, 18);
    this._spawn('skeleton', -205, -55, 18); this._spawn('skeleton', -212, -68, 16);
    this._spawn('kitsune', -170, 10, 25);
    // scroll 3
    this._interact({ id: 'scroll_shrine', type: 'pickup', item: 'scroll', x: -245, z: -40, collectible: 'scroll' });
    // chest
    this._interact({ id: 'chest_shrine1', type: 'chest', x: -238, z: -100, loot: { gold: [90, 160], items: ['kitsune_mask', 'ghost_ember'], rarity: 'rare' } });
    this._interact({ id: 'lore4', type: 'lore', x: -200, z: -95, lore: 'lore4' });
  }

  // ---------------- snow ----------------
  _snowRegion() {
    const R = this.rng;
    // snowy pines (instanced: trunk + 2 cone layers)
    const trunkGeo = new THREE.CylinderGeometry(.16, .26, 2.4, 6); trunkGeo.translate(0, 1.2, 0);
    const folGeo = new THREE.ConeGeometry(1.5, 3.4, 7); folGeo.translate(0, 3.4, 0);
    const snowGeo = new THREE.ConeGeometry(1.1, 1.6, 7); snowGeo.translate(0, 4.6, 0);
    const N = 260;
    const trunkI = new THREE.InstancedMesh(trunkGeo, this._mat(0x3a2c1e, { rough: .95 }), N);
    const folI = new THREE.InstancedMesh(folGeo, this._mat(0x2c4a34, { rough: .95 }), N);
    const snowI = new THREE.InstancedMesh(snowGeo, this._mat(0xe8eef4, { rough: .8 }), N);
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < N * 4 && placed < N; i++) {
      const a = R() * Math.PI * 2, d = R() * 175;
      const x = 240 + Math.cos(a) * d, z = -240 + Math.sin(a) * d;
      const h = this.heightAt(x, z);
      if (h < 6 || h > 80) continue;
      if (Math.hypot(x - 205, z + 195) < 26) continue; // camp
      if (Math.hypot(x - 250, z + 250) < 20) continue; // queen arena
      dummy.position.set(x, h, z);
      dummy.rotation.y = R() * 6;
      dummy.scale.setScalar(.7 + R() * .9);
      dummy.updateMatrix();
      trunkI.setMatrixAt(placed, dummy.matrix);
      folI.setMatrixAt(placed, dummy.matrix);
      snowI.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    trunkI.count = folI.count = snowI.count = placed;
    for (const im of [trunkI, folI, snowI]) { im.castShadow = true; this.group.add(im); }

    // hunter camp
    const campX = 205, campZ = -195;
    this._tent(200, -190, .6); this._tent(211, -192, 2.4); this._campfire(205, -195, true);
    this._interact({ id: 'shrine_snow', type: 'shrine', x: 209, z: -199, name: 'Pass Shrine', region: 'snow' });
    this.shrines.push({ id: 'shrine_snow', name: 'Pass Shrine', x: 209, z: -199, region: 'snow' });
    this._npcSpawn('hunter_chief', 203, -198, 1.2);
    // trapped hunter (side/ch3)
    const trapX = 232, trapZ = -168;
    const cage = new THREE.Group();
    const cageM = this._mat(0x4a4238, { rough: .8, metal: .3 });
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      const bar = cyl(.05, .05, 2.2, 4, cageM, Math.cos(a) * .9, 1.1, Math.sin(a) * .9);
      cage.add(bar);
    }
    const cageTop = new THREE.Mesh(new THREE.ConeGeometry(1.1, .5, 8), cageM); cageTop.position.y = 2.3; cage.add(cageTop);
    cage.position.set(trapX, this.heightAt(trapX, trapZ), trapZ);
    this.group.add(cage);
    this._interact({ id: 'trapped_hunter', type: 'trapped', x: trapX, z: trapZ, cage });
    this._npcSpawn('hunter', trapX, trapZ, 0);
    // wolves
    for (let i = 0; i < 6; i++) {
      const a = R() * Math.PI * 2, d = 40 + R() * 90;
      this._spawn('wolf', 240 + Math.cos(a) * d, -200 - R() * 80, 22);
    }
    this._spawn('yuki_onna', 265, -285, 40);
    this._spawn('yuki_onna', 200, -300, 40);
    // Fubuki arena near peak
    this._interact({ id: 'boss_fubuki', type: 'bossAltar', x: 250, z: -250, boss: 'fubuki' });
    // ice rocks
    for (let i = 0; i < 20; i++) {
      const a = R() * Math.PI * 2, d = 20 + R() * 150;
      this._rock(240 + Math.cos(a) * d, -240 + Math.sin(a) * d, 1 + R() * 3, 0x9ab0c0);
    }
    // scrolls & lore
    this._interact({ id: 'scroll_snow', type: 'pickup', item: 'scroll', x: 285, z: -200, collectible: 'scroll' });
    this._interact({ id: 'lore7', type: 'lore', x: 190, z: -270, lore: 'lore7' });
    this._interact({ id: 'chest_snow1', type: 'chest', x: 220, z: -300, loot: { gold: [120, 200], items: ['wolf_helm', 'ember_charm'], rarity: 'rare' } });
    // frozen lake patch: small pond
    const pond = cyl(14, 14, .1, 16, this._mat(0xbfd8e8, { rough: .15, metal: .4 }), 180, this.heightAt(180, -150) + .05, -150);
    this.group.add(pond);
  }

  // ---------------- cave hills ----------------
  _caveHills() {
    const R = this.rng;
    // rock formation with dark mouth
    const cx = -240, cz = -245;
    for (let i = 0; i < 14; i++) {
      const a = R() * Math.PI * 2, d = 8 + R() * 26;
      this._rock(cx + Math.cos(a) * d, cz + Math.sin(a) * d, 3 + R() * 6, 0x4a4f44);
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(4.2, 1.4, 6, 10, Math.PI), this._mat(0x3a3f36, { rough: 1 }));
    const ay = this.heightAt(cx + 14, cz + 12);
    arch.position.set(cx + 14, ay + 2, cz + 12);
    arch.rotation.y = -.7;
    this.group.add(arch);
    const mouth = box(7, 6.5, .4, this._mat(0x050505, { rough: 1 }), cx + 14, ay + 2.6, cz + 12);
    mouth.rotation.y = -.7;
    this.group.add(mouth);
    // glowing crystals
    const crysM = this._mat(0xff6633, { emissive: 0xff4411, emissiveIntensity: 1.6, rough: .3 });
    for (let i = 0; i < 10; i++) {
      const a = R() * Math.PI * 2, d = 10 + R() * 30;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const crys = new THREE.Mesh(new THREE.ConeGeometry(.3 + R() * .4, 1.4 + R() * 1.6, 5), crysM);
      crys.position.set(x, this.heightAt(x, z) + .7, z);
      crys.rotation.set((R() - .5) * .5, R() * 6, (R() - .5) * .5);
      this.group.add(crys);
    }
    const glowPl = new THREE.PointLight(0xff5522, 12, 30, 2);
    glowPl.position.set(cx + 14, ay + 3, cz + 12);
    this.group.add(glowPl);
    this.lights.push({ light: glowPl, x: cx + 14, z: cz + 12, base: 12 });
    // shrine + entrance portal
    this._interact({ id: 'shrine_cave', type: 'shrine', x: cx + 8, z: cz + 20, name: 'Deepember Shrine', region: 'cave' });
    this.shrines.push({ id: 'shrine_cave', name: 'Deepember Shrine', x: cx + 8, z: cz + 20, region: 'cave' });
    this._interact({ id: 'cave_entrance', type: 'portal', x: cx + 14, z: cz + 11, to: 'cave', name: 'The Emberdeep' });
    // enemies around
    this._spawn('golem', -215, -225, 25); this._spawn('golem', -265, -260, 25);
    this._spawn('skeleton', -230, -215, 20); this._spawn('skeleton', -250, -270, 20);
    this._spawn('oni', -270, -215, 30);
    // scroll 4
    this._interact({ id: 'scroll_cave', type: 'pickup', item: 'scroll', x: -200, z: -270, collectible: 'scroll' });
    this._interact({ id: 'lore6', type: 'lore', x: -258, z: -230, lore: 'lore6' });
    this._interact({ id: 'chest_cave1', type: 'chest', x: -225, z: -265, loot: { gold: [100, 180], items: ['oni_helm', 'iron_ore', 'iron_ore'], rarity: 'rare' } });
  }

  // ---------------- castle ----------------
  _castleRegion() {
    const R = this.rng;
    const cx = 0, cz = -310, cy = this.heightAt(cx, cz); // plateau ~34
    const wallM = this._mat(0x3a3a38, { rough: .9 });
    const darkM = this._mat(0x24221e, { rough: .85 });
    const tileM = this._mat(0x2c3038, { rough: .8 });
    // curtain wall: ring of wall segments with gate to the south
    const WR = 88;
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * Math.PI * 2;
      if (a > 1.35 && a < 1.79) continue; // gate gap (south = +z direction => angle ~pi/2*... )
      const x = cx + Math.cos(a) * WR, z = cz + Math.sin(a) * WR;
      const seg = box(15, 9, 3, wallM, x, this.heightAt(x, z) + 4.5, z);
      seg.rotation.y = -a + Math.PI / 2;
      this.group.add(seg);
      this._addCollider(x, z, 7);
      // wall top
      const top = box(15, 1, 4, tileM, x, this.heightAt(x, z) + 9.4, z);
      top.rotation.y = seg.rotation.y;
      this.group.add(top);
    }
    // gatehouse
    const gx = cx, gz = cz + WR;
    const gateL = box(7, 12, 6, wallM, gx - 8, this.heightAt(gx - 8, gz) + 6, gz);
    const gateR = gateL.clone(); gateR.position.x = gx + 8;
    const gateArch = box(10, 4, 6.4, wallM, gx, this.heightAt(gx, gz) + 10, gz);
    const gateRoof = new THREE.Mesh(new THREE.ConeGeometry(8, 3, 4), tileM);
    gateRoof.position.set(gx, this.heightAt(gx, gz) + 13.5, gz); gateRoof.rotation.y = Math.PI / 4;
    this.group.add(gateL, gateR, gateArch, gateRoof);
    this._addCollider(gx - 8, gz, 4.5); this._addCollider(gx + 8, gz, 4.5);
    // the black gate door
    const gate = box(9, 8, .6, darkM, gx, this.heightAt(gx, gz) + 4, gz);
    gate.material = this._mat(0x141210, { rough: .5, metal: .4 });
    this.group.add(gate);
    this.gateMesh = gate;
    this._interact({ id: 'castle_gate', type: 'gate', x: gx, z: gz + 4, gate });
    // inner keep: big multi-tier tower north
    const kx = cx, kz = cz - 30;
    const ky = this.heightAt(kx, kz);
    const keep = new THREE.Group();
    let tierW = 16, tierY = 0;
    for (let t = 0; t < 4; t++) {
      const h = 6;
      const body = box(tierW, h, tierW * .8, t % 2 ? darkM : wallM, 0, tierY + h / 2, 0);
      keep.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(tierW * .95, 2.6, 4), tileM);
      roof.position.y = tierY + h + 1.1; roof.rotation.y = Math.PI / 4;
      keep.add(roof);
      tierY += h + 1.4; tierW *= .78;
    }
    const finial = new THREE.Mesh(new THREE.SphereGeometry(.9, 8, 8), this._mat(0xd4a94e, { metal: .8, rough: .2, emissive: 0x552200, emissiveIntensity: .5 }));
    finial.position.y = tierY + 1.2;
    keep.add(finial);
    keep.position.set(kx, ky, kz);
    this.group.add(keep);
    this._addCollider(kx, kz, 13);
    // throne platform (final arena) in front of keep
    const tx = cx, tz = cz + 8;
    const ty = this.heightAt(tx, tz);
    const platform = cyl(16, 17, 1.4, 10, this._mat(0x55504a, { rough: .95 }), tx, ty + .7, tz);
    this.group.add(platform);
    const throne = new THREE.Group();
    const seat = box(2.4, 1.2, 2, darkM, 0, .6, 0);
    const back = box(2.4, 4, .4, darkM, 0, 2.6, -.9);
    const crown = new THREE.Mesh(new THREE.TorusGeometry(.7, .09, 5, 10), this._mat(0x9933ff, { emissive: 0x7722cc, emissiveIntensity: 1.4, metal: .6, rough: .3 }));
    crown.position.set(0, 4.8, -.9);
    throne.add(seat, back, crown);
    throne.position.set(tx, ty + 1.4, tz - 6);
    this.group.add(throne);
    this._addCollider(tx, tz - 6, 2);
    // braziers
    for (const [bx, bz] of [[-12, 14], [12, 14], [-12, 2], [12, 2]]) {
      this._campfire(cx + bx, cz + bz + 20, false);
    }
    // banners
    for (let i = 0; i < 6; i++) this._banner(cx - 25 + i * 10, cz + 40, 0, i % 2 ? 0x141210 : 0x5a1810, 7);
    // throne zone interactable marker (region trigger handled by REGIONS 'throne')
    this._interact({ id: 'boss_shogun', type: 'bossAltar', x: tx, z: tz + 2, boss: 'shogun' });
    // shrine before gate
    this._interact({ id: 'shrine_castle', type: 'shrine', x: cx - 12, z: cz + 105, name: 'Gatekeeper Shrine', region: 'castle' });
    this.shrines.push({ id: 'shrine_castle', name: 'Gatekeeper Shrine', x: cx - 12, z: cz + 105, region: 'castle' });
    // defenders
    this._spawn('skeleton', -30, -250, 26); this._spawn('skeleton', 30, -250, 26);
    this._spawn('ronin', -40, -230, 26); this._spawn('ronin', 40, -230, 26);
    this._spawn('skeleton', -60, -280, 30); this._spawn('skeleton', 60, -280, 30);
    this._spawn('ninja', 0, -240, 30);
    this._spawn('oni', -70, -320, 30);
    this._spawn('skeleton', -40, -330, 24); this._spawn('skeleton', 40, -330, 24);
    // inside walls extra guards
    this._spawn('skeleton', -20, -350, 25); this._spawn('ronin', 20, -360, 25);
    // scroll 5
    this._interact({ id: 'scroll_castle', type: 'pickup', item: 'scroll', x: 55, z: -355, collectible: 'scroll' });
    this._interact({ id: 'lore8', type: 'lore', x: -55, z: -290, lore: 'lore8' });
    this._interact({ id: 'chest_castle1', type: 'chest', x: -60, z: -360, loot: { gold: [200, 350], items: ['moonlight_katana', 'elixir'], rarity: 'rare' } });
  }

  // ---------------- pale wood (general forest) ----------------
  _forestRegion() {
    const R = this.rng;
    // scattered pines + rocks across non-region areas
    const trunkGeo = new THREE.CylinderGeometry(.15, .24, 2.2, 5); trunkGeo.translate(0, 1.1, 0);
    const folGeo = new THREE.ConeGeometry(1.4, 3.6, 6); folGeo.translate(0, 3.2, 0);
    const N = 340;
    const trunkI = new THREE.InstancedMesh(trunkGeo, this._mat(0x4a3826, { rough: .95 }), N);
    const folI = new THREE.InstancedMesh(folGeo, this._mat(0x35502e, { rough: .95 }), N);
    const dummy = new THREE.Object3D();
    let placed = 0;
    const inRegion = (x, z) => {
      for (const r of REGIONS) if (Math.hypot(x - r.x, z - r.z) < r.r * .8) return true;
      return false;
    };
    for (let i = 0; i < N * 5 && placed < N; i++) {
      const a = R() * Math.PI * 2, d = 60 + R() * 320;
      const x = Math.cos(a) * d, z = WORLD.isle.z + Math.sin(a) * d;
      const h = this.heightAt(x, z);
      if (h < 2.5 || h > 45) continue;
      if (inRegion(x, z)) continue;
      // avoid castle road
      if (Math.abs(x) < 12 && z < 100 && z > -280) continue;
      dummy.position.set(x, h, z);
      dummy.rotation.y = R() * 6;
      dummy.scale.setScalar(.6 + R() * .9);
      dummy.updateMatrix();
      trunkI.setMatrixAt(placed, dummy.matrix);
      folI.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    trunkI.count = folI.count = placed;
    for (const im of [trunkI, folI]) { im.castShadow = true; this.group.add(im); }
    // rocks + shrubs
    for (let i = 0; i < 60; i++) {
      const a = R() * Math.PI * 2, d = 80 + R() * 300;
      const x = Math.cos(a) * d, z = WORLD.isle.z + Math.sin(a) * d;
      const h = this.heightAt(x, z);
      if (h < 1) continue;
      this._rock(x, z, .6 + R() * 2.2, 0x6a6a60);
    }
    // wandering monk on the south road
    this._npcSpawn('monk', 14, -120, Math.PI);
    // chests along the way
    this._interact({ id: 'chest_wood1', type: 'chest', x: 150, z: 200, loot: { gold: [60, 110], items: ['leather_do', 'healing_sake'], rarity: 'uncommon' } });
    this._interact({ id: 'chest_wood2', type: 'chest', x: -170, z: 180, loot: { gold: [80, 140], items: ['hunters_spear', 'spirit_incense'], rarity: 'uncommon' } });
    // wolves pack in wood
    this._spawn('wolf', 100, 260, 30); this._spawn('wolf', 130, 240, 30); this._spawn('wolf', 90, 230, 30);
    // mochi the cat locations
    this._interact({ id: 'mochi1', type: 'cat', x: 8, z: 152, name: 'Mochi' });       // village well top
    this._interact({ id: 'mochi2', type: 'cat', x: -96, z: 14, name: 'Mochi' });       // lake dock
    this._interact({ id: 'mochi3', type: 'cat', x: 208, z: -190, name: 'Mochi' });     // hunter camp fire
    // lore 2,3
    this._interact({ id: 'lore2', type: 'lore', x: -40, z: 200, lore: 'lore2' });
    this._interact({ id: 'lore3', type: 'lore', x: 60, z: -60, lore: 'lore3' });
  }

  // ---------------- secrets ----------------
  _placeSecrets() {
    // extra scattered chests
    const R = this.rng;
    const chestSpots = [
      [70, 180, { gold: [30, 70], items: ['healing_sake'], rarity: 'common' }],
      [-90, -30, { gold: [50, 90], items: ['wind_charm'], rarity: 'uncommon' }],
      [120, -120, { gold: [60, 100], items: ['crimson_mane', 'silk'], rarity: 'uncommon' }],
      [-150, -150, { gold: [90, 150], items: ['snowpine_spear'], rarity: 'rare' }],
      [280, 30, { gold: [70, 120], items: ['spirit_beads', 'iron_ore'], rarity: 'rare' }],
      [-300, 40, { gold: [40, 80], items: ['healing_sake', 'healing_sake'], rarity: 'common' }],
      [60, 280, { gold: [80, 130], items: ['iron_talisman'], rarity: 'uncommon' }],
      [-60, -180, { gold: [100, 160], items: ['ember_charm', 'ghost_ember'], rarity: 'rare' }],
      [300, -120, { gold: [110, 170], items: ['moonlacquer'], rarity: 'legendary' }],
      [-280, -140, { gold: [90, 150], items: ['willow_katana', 'silk'], rarity: 'uncommon' }],
      [200, 200, { gold: [60, 100], items: ['healing_sake', 'kunai', 'kunai'], rarity: 'common' }],
      [-200, 120, { gold: [70, 110], items: ['crane_katana', 'iron_ore'], rarity: 'uncommon' }],
      [40, -220, { gold: [120, 180], items: ['elixir', 'elixir'], rarity: 'rare' }],
      [-120, 260, { gold: [50, 90], items: ['healing_sake'], rarity: 'common' }],
      [260, -60, { gold: [80, 130], items: ['silk', 'silk', 'iron_ore'], rarity: 'common' }],
    ];
    for (const [x, z, loot] of chestSpots) {
      this._interact({ id: 'chest_auto_' + Math.round(x) + '_' + Math.round(z), type: 'chest', x, z, loot });
    }
  }

  // ---------------- dungeon: sanctuary ----------------
  _buildSanctuary() {
    const { x: cx, z: cz } = DUNGEON.sanctuary;
    const g = new THREE.Group();
    const stoneM = this._mat(0x4a4a44, { rough: .95 });
    const floor = cyl(90, 90, 1, 24, this._mat(0x3a3f3a, { rough: .9 }), cx, -.3, cz);
    g.add(floor);
    // walls
    const wallGeo = new THREE.CylinderGeometry(90, 90, 40, 24, 1, true);
    const wall = new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ color: 0x2c302c, roughness: 1, side: THREE.BackSide }));
    wall.position.set(cx, 20, cz);
    g.add(wall);
    const ceil = new THREE.Mesh(new THREE.CircleGeometry(90, 24), this._mat(0x181c18, { rough: 1 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, 38, cz);
    g.add(ceil);
    // shallow water floor effect
    const water = cyl(80, 80, .1, 24, this._mat(0x1c3a3c, { rough: .1, metal: .5, transparent: true, opacity: .55 }), cx, .25, cz);
    g.add(water);
    // glowing fox statues ring
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const x = cx + Math.cos(a) * 40, z = cz + Math.sin(a) * 40;
      const st = new THREE.Group();
      const base = box(2, 1, 2, stoneM, 0, .5, 0);
      const body = box(1, 2.4, .8, stoneM, 0, 2.2, 0);
      const head = box(.9, .9, 1, stoneM, 0, 3.9, .2);
      const glowM = this._mat(0x66d9e8, { emissive: 0x44bbcc, emissiveIntensity: 2 });
      const eye = box(.5, .12, .05, glowM, 0, 4, .72);
      st.add(base, body, head, eye);
      st.position.set(x, .2, z);
      st.rotation.y = -a + Math.PI / 2;
      g.add(st);
      const pl = new THREE.PointLight(0x55ccdd, 14, 40, 2);
      pl.position.set(x, 5, z);
      g.add(pl);
      this.lights.push({ light: pl, x, z, base: 14 });
    }
    // central altar with mirror shard
    const altar = new THREE.Group();
    const step = cyl(6, 7, 1, 10, stoneM, 0, .5, 0);
    const pillar = box(1.6, 4, 1.6, stoneM, 0, 3, 0);
    const shardM = this._mat(0x222233, { emissive: 0x8888ff, emissiveIntensity: 1.2, metal: .8, rough: .2 });
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(.9, 0), shardM);
    shard.position.y = 5.6;
    altar.add(step, pillar, shard);
    altar.position.set(cx, .2, cz);
    g.add(altar);
    const altarPl = new THREE.PointLight(0x8899ff, 20, 35, 2);
    altarPl.position.set(cx, 6, cz);
    g.add(altarPl);
    this.lights.push({ light: altarPl, x: cx, z: cz, base: 20 });
    this.shardMesh = shard;
    this._interact({ id: 'mirror_shard_altar', type: 'altar', x: cx, z: cz + 3, item: 'mirror_shard', altar: true, region: 'sanctuary' });
    // exit portal
    this._interact({ id: 'portal_out_sanctuary', type: 'portal', x: cx, z: cz + 70, to: 'surface', returnX: 262, returnZ: 132, region: 'sanctuary', name: 'Return to the grove' });
    // guardians
    this._spawn('golem', cx - 15, cz - 20, 8, 'sanctuary');
    this._spawn('golem', cx + 15, cz - 20, 8, 'sanctuary');
    // treasure
    this._interact({ id: 'chest_sanctuary', type: 'chest', x: cx - 55, z: cz + 30, loot: { gold: [250, 400], items: ['fox_fangs', 'spirit_shroud', 'elixir'], rarity: 'legendary' }, region: 'sanctuary' });
    this._interact({ id: 'lore_sanc', type: 'lore', x: cx + 50, z: cz - 40, lore: 'lore5', region: 'sanctuary' });
    this.group.add(g);
  }

  // ---------------- dungeon: cave ----------------
  _buildCaveDungeon() {
    const { x: cx, z: cz } = DUNGEON.cave;
    const g = new THREE.Group();
    const rockM = this._mat(0x38322c, { rough: 1 });
    const floor = cyl(110, 110, 1, 24, this._mat(0x2e2822, { rough: 1 }), cx, -.3, cz);
    g.add(floor);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(110, 110, 60, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x241e18, roughness: 1, side: THREE.BackSide }));
    wall.position.set(cx, 28, cz);
    g.add(wall);
    const ceil = new THREE.Mesh(new THREE.CircleGeometry(110, 24), this._mat(0x14100c, { rough: 1 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, 55, cz);
    g.add(ceil);
    // lava cracks
    const lavaM = this._mat(0xff4400, { emissive: 0xff3300, emissiveIntensity: 2, rough: .5 });
    for (let i = 0; i < 14; i++) {
      const a = this.rng() * Math.PI * 2, d = 15 + this.rng() * 80;
      const crack = box(1 + this.rng() * 5, .06, .3 + this.rng() * .5, lavaM, cx + Math.cos(a) * d, .25, cz + Math.sin(a) * d);
      crack.rotation.y = this.rng() * 6;
      g.add(crack);
    }
    // stalagmites
    for (let i = 0; i < 30; i++) {
      const a = this.rng() * Math.PI * 2, d = 20 + this.rng() * 85;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const hgt = 3 + this.rng() * 9;
      const st = new THREE.Mesh(new THREE.ConeGeometry(.8 + this.rng() * 1.6, hgt, 6), rockM);
      st.position.set(x, hgt / 2, z);
      st.rotation.x = (this.rng() - .5) * .15;
      st.castShadow = true;
      g.add(st);
      if (this.rng() > .6) this._addCollider(x, z, 1.4);
    }
    // glowing lava pools + lights
    for (const [lx, lz] of [[-40, -30], [50, 20], [-20, 60], [30, -60]]) {
      const pool = cyl(7, 7, .12, 10, lavaM, cx + lx, .3, cz + lz);
      g.add(pool);
      const pl = new THREE.PointLight(0xff5522, 30, 60, 2);
      pl.position.set(cx + lx, 4, cz + lz);
      g.add(pl);
      this.lights.push({ light: pl, x: cx + lx, z: cz + lz, base: 30, fire: true });
    }
    // boss altar
    const sealM = this._mat(0xd4a94e, { emissive: 0xaa6622, emissiveIntensity: .8, metal: .7, rough: .3 });
    const seal = new THREE.Mesh(new THREE.TorusKnotGeometry(.7, .18, 40, 6), sealM);
    seal.position.set(cx, 5, cz - 40);
    g.add(seal);
    this.sealMesh = seal;
    this._interact({ id: 'oni_seal_altar', type: 'altar', x: cx, z: cz - 37, item: 'oni_seal', altar: true, region: 'cave' });
    // exit
    this._interact({ id: 'portal_out_cave', type: 'portal', x: cx + 60, z: cz + 70, to: 'surface', returnX: -226, returnZ: -233, region: 'cave', name: 'Climb out' });
    // treasure
    this._interact({ id: 'chest_cave2', type: 'chest', x: cx - 60, z: cz + 40, loot: { gold: [300, 500], items: ['guardians_reach', 'oni_hide', 'elixir'], rarity: 'legendary' }, region: 'cave' });
    this.group.add(g);
  }

  _finalize() {
    this.boundsR = 400;
    // ---- visible meshes for interactables ----
    const woodM = this._mat(0x6a4a28, { rough: .9 });
    const metalM = this._mat(0x8a7a4a, { metal: .6, rough: .4 });
    const stoneM = this._mat(0x7a7a70, { rough: .95 });
    const glowBlue = this._mat(0x88bbff, { emissive: 0x5588ff, emissiveIntensity: 1.8, rough: .3 });
    const glowGold = this._mat(0xffdd88, { emissive: 0xffaa33, emissiveIntensity: 1.4, rough: .4 });
    const scrollM = this._mat(0xe8dcc0, { rough: .8 });
    this._animProps = [];
    for (const it of this.interactables) {
      if (it.type === 'chest') {
        const g = new THREE.Group();
        const base = box(1.1, .55, .75, woodM, 0, .28, 0);
        const band1 = box(1.14, .12, .79, metalM, 0, .3, 0);
        const lidPivot = new THREE.Group(); lidPivot.position.set(0, .55, -.37);
        const lid = box(1.1, .24, .75, woodM, 0, .12, .37);
        const band2 = box(1.14, .1, .79, metalM, 0, .16, .37);
        lidPivot.add(lid, band2);
        g.add(base, band1, lidPivot);
        g.position.set(it.x, this.groundAt(it.x, it.z), it.z);
        g.rotation.y = ((it.x * 7 + it.z * 13) % 62) / 10;
        this.group.add(g);
        it.mesh = g; it.lid = lidPivot;
      } else if (it.type === 'lore') {
        const g = new THREE.Group();
        const stele = box(.9, 1.5, .3, stoneM, 0, .75, 0);
        const runes = box(.5, .9, .06, glowBlue, 0, .85, .17);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(.75, .5, 4), stoneM);
        cap.position.y = 1.7; cap.rotation.y = Math.PI / 4;
        g.add(stele, runes, cap);
        g.position.set(it.x, this.heightAt(it.x, it.z), it.z);
        g.rotation.y = this.rng() * 6;
        this.group.add(g);
        it.mesh = g;
      } else if (it.type === 'pickup') {
        const g = new THREE.Group();
        const scroll = cyl(.09, .09, .7, 7, scrollM, 0, .5, 0);
        scroll.rotation.z = Math.PI / 2;
        const ribbon = box(.1, .1, .72, this._mat(0xc8321e, { rough: .7 }), 0, .5, 0);
        const glow = sphere(.16, glowGold, 0, .5, 0, 6);
        glow.material = glowGold.clone();
        g.add(scroll, ribbon, glow);
        g.position.set(it.x, this.heightAt(it.x, it.z) + .1, it.z);
        this.group.add(g);
        it.mesh = g;
        this._animProps.push({ kind: 'pickup', mesh: g, baseY: g.position.y, seed: it.x * 3.1 });
      } else if (it.type === 'cat') {
        const g = new THREE.Group();
        const fur = this._mat(0xf0e8dc, { rough: .95 });
        const body = sphere(.17, fur, 0, .17, 0, 7); body.scale.set(1.4, .9, 1);
        const head = sphere(.11, fur, 0, .3, .2, 7);
        const earL = new THREE.Mesh(new THREE.ConeGeometry(.04, .09, 4), fur); earL.position.set(-.05, .4, .17);
        const earR = earL.clone(); earR.position.x = .05;
        const tail = cyl(.02, .035, .3, 5, fur, 0, .24, -.2); tail.rotation.x = -.9;
        const collar = new THREE.Mesh(new THREE.TorusGeometry(.09, .015, 4, 8), this._mat(0xc8321e)); collar.position.set(0, .26, .12); collar.rotation.x = .4;
        g.add(body, head, earL, earR, tail, collar);
        g.position.set(it.x, this.heightAt(it.x, it.z), it.z);
        g.rotation.y = this.rng() * 6;
        this.group.add(g);
        it.mesh = g;
      } else if (it.type === 'clue') {
        const g = new THREE.Group();
        const wisp = new THREE.Mesh(new THREE.OctahedronGeometry(.22, 0), glowBlue.clone());
        wisp.position.y = 1.1;
        const base = box(.5, .3, .5, stoneM, 0, .15, 0);
        g.add(wisp, base);
        g.position.set(it.x, this.heightAt(it.x, it.z), it.z);
        this.group.add(g);
        it.mesh = g; it.wisp = wisp;
        this._animProps.push({ kind: 'wisp', mesh: wisp, seed: it.x * 1.7 });
      } else if (it.type === 'secret') {
        // faint glowing ring at the fox statues (hint)
        const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3, 24), new THREE.MeshBasicMaterial({ color: 0xffaa55, transparent: true, opacity: .25, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(it.x, this.heightAt(it.x, it.z) + .15, it.z);
        this.group.add(ring);
        it.ring = ring;
        this._animProps.push({ kind: 'ring', mesh: ring });
      }
    }
  }

  // ---------------- queries ----------------
  regionAt(x, z) {
    // subregions first (they are smaller and nested inside main regions)
    for (const r of SUBREGIONS) {
      if (Math.hypot(x - r.x, z - r.z) < r.r) return r;
    }
    let best = null, bestD = 1e9;
    for (const r of REGIONS) {
      const d = Math.hypot(x - r.x, z - r.z);
      if (d < r.r && d < bestD) { bestD = d; best = r; }
    }
    if (best) return best;
    // fallback biome naming by position
    const h = this.heightAt(x, z);
    if (h < WORLD.water) return { id: 'water', name: 'The Drowned Coast', jp: '沈み浜', sub: '', ambient: 'forest', music: 'explore', r: 0 };
    if (x < -180 && z < -150) return REGIONS[5];
    return { id: 'wilds', name: 'The Forgotten Wilds', jp: '忘れられた野', sub: 'No banner claims this ground', ambient: 'forest', music: 'explore', r: 0 };
  }

  nearestInteractable(x, z, maxD = 3.2, filter = null) {
    let best = null, bestD = maxD;
    for (const it of this.interactables) {
      if (it.disabled) continue;
      if (filter && !filter(it)) continue;
      const d = Math.hypot(x - it.x, z - it.z);
      if (d < bestD) { bestD = d; best = it; }
    }
    return best;
  }

  _spawn(enemy, x, z, r, dungeon = null) {
    this.enemySpawns.push({ enemy, x, z, r, region: dungeon ? dungeon : this.regionAt(x, z).id });
  }

  // ---------------- per-frame ----------------
  update(dt, time) {
    this.time = time;
    // animated props (wisps, rings)
    for (const a of this._animProps) {
      if (a.kind === 'wisp') { a.mesh.position.y = 1.1 + Math.sin(time * 2 + a.seed) * .15; a.mesh.rotation.y = time * .8; }
      else if (a.kind === 'ring') a.mesh.material.opacity = .16 + Math.sin(time * 1.5) * .09;
      else if (a.kind === 'pickup') { a.mesh.position.y = a.baseY + Math.sin(time * 1.8 + a.seed) * .07; a.mesh.rotation.y = time * .5; }
    }
    // banners wave
    for (const f of this.flags) {
      f.mesh.rotation.y = Math.sin(time * 1.7 + f.phase) * .18 + .1;
      f.mesh.position.z = Math.sin(time * 2.3 + f.phase) * .06;
    }
    // water shimmer
    if (this.water2) {
      this.water2.position.y = WORLD.water - .29 + Math.sin(time * .7) * .05;
      this.water2.material.opacity = .22 + Math.sin(time * .9) * .08;
    }
    // fire flicker
    for (const l of this.lights) {
      if (l.fire) l.light.intensity = l.base * (0.82 + Math.sin(time * 11 + l.x) * .12 + Math.sin(time * 23 + l.z) * .07);
    }
    // shard/seal rotation
    if (this.shardMesh) this.shardMesh.rotation.y = time * .6;
    if (this.sealMesh) { this.sealMesh.rotation.y = time * .4; this.sealMesh.rotation.x = Math.sin(time * .3) * .3; }
  }

  // ---------------- minimap ----------------
  renderMinimap(size = 320) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(size, size);
    const step = WORLD.size / size;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const x = -WORLD.half + px * step, z = -WORLD.half + py * step;
        const h = this.heightAt(x, z);
        let r, g, b;
        if (h < WORLD.water) { r = 26; g = 58; b = 74; }
        else if (h > 52) { r = 214; g = 222; b = 230; }
        else if (h > 30) { r = 96; g = 100; b = 90; }
        else if (h < 1.6) { r = 150; g = 132; b = 96; }
        else {
          const v = 60 + ((this.noise.get(x * .05, z * .05) + 1) * 18);
          r = v * .8; g = v + 22; b = v * .6;
        }
        const shade = .82 + clamp(h / 60, 0, .35);
        const i = (py * size + px) * 4;
        img.data[i] = clamp(r * shade, 0, 255); img.data[i + 1] = clamp(g * shade, 0, 255); img.data[i + 2] = clamp(b * shade, 0, 255); img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }
}

// helper box/cyl/sphere used above (local, minimal)
function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
}
function cyl(rt, rb, h, seg, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
}
function sphere(r, m, x = 0, y = 0, z = 0, seg = 7) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), m);
  mesh.position.set(x, y, z); mesh.castShadow = true; return mesh;
}