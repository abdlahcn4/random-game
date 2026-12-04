// ============================================================
// world.js — strictly 2D world engine.
// One continuous island map (900×900 units) painted into a
// baked terrain canvas + crisp detail chips + y-sorted pixel
// props, plus two underground dungeon planes. All level data
// (prop placements, interactables, spawn tables, lights) lives
// in data/level.js and is replayed 1:1.
// The API surface (heightAt/groundAt/inWater/regionAt/
// nearestInteractable/colliders/interactables/…/renderMinimap)
// is unchanged so the rest of the game keeps working.
// ============================================================
import { Noise2D, mulberry32, clamp, lerp, smoothstep } from './util.js';
import { LEVEL } from './data/level.js';
import { PROPS, getProp } from './sprites.js';
import { rgba } from './vec.js';

export const WORLD = { size: 900, half: 450, water: 0, isle: { x: 0, z: -60 }, isleR: 420 };
export const DUNGEON = { sanctuary: { x: 3000, z: 3000, r: 120 }, cave: { x: 3600, z: 3600, r: 150 } };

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

const PATHS = [
  [[0, 140], [-40, 110], [-90, 75], [-130, 40]],
  [[0, 140], [60, 120], [120, 90], [175, 65]],
  [[0, 140], [-70, 90], [-150, 20], [-200, -50], [-215, -75]],
  [[-130, 40], [-40, 30], [60, 40], [170, 55]],
  [[175, 65], [200, 0], [215, 10], [230, -80], [240, -180], [235, -235]],
  [[0, 140], [10, 60], [20, -40], [10, -160], [0, -260], [0, -305]],
  [[-215, -75], [-230, -140], [-238, -200], [-240, -240]],
  [[-130, 40], [-150, 120], [-120, 190], [-40, 210], [60, 220], [120, 220]],
];

const PPU = 2;               // terrain bake: px per world unit (upscaled softly)
const GRID = 2;              // height sample step in world units

// band colors (dark-fantasy palette)
function bandColor(h, x, z, n) {
  const v = n.get(x * .05, z * .05);
  if (h < WORLD.water - 6) return [16, 38, 56];
  if (h < WORLD.water - 1.6) return [22, 52, 72];
  if (h < WORLD.water) return [30, 68, 88];
  if (h < WORLD.water + 1.2) return [122, 108, 78];                    // shore sand
  const dc = Math.hypot(x - 240, z + 240);
  if (dc < 190 && h > 26) return h > 48 ? [214, 224, 234] : [178, 194, 208]; // snow peaks
  if (h > 40) return [96, 96, 92];                                     // high rock
  if (h > 30) return [82, 88, 74];
  const dk = n.fbm(x * .012, z * .012, 2);
  if (dk > .35) return [40, 62, 40];                                   // deep grass
  if (dk < -.3) return [70, 84, 48];                                   // dry grass
  return [56, 76, 46];                                                 // grass
}

export class World {
  constructor() {
    this.noise = new Noise2D(90210);   // same seed as the original design
    this.rng = mulberry32(777);
    this.colliders = [];
    this.interactables = [];
    this.enemySpawns = [];
    this.npcSpawns = [];
    this.shrines = [];
    this.lights = [];
    this.fires = [];
    this.flags = [];
    this.props = [];          // {kind, x, z, s, data, anim}
    this.groundProps = [];    // drawn under entities (grass, petals)
    this.animProps = [];      // {meshless anim state}
    this.spawnPoint = { x: 0, z: 148 };
    this.boundsR = 430;
    this.gate = { x: 0, z: -218, open: 0, target: 0 };
    this.interior = null;
    this.time = 0;
    this.terrainCv = null;
    this.dungeonCvs = {};
    this.chips = null;
    this.minimapCv = null;
    this._built = false;
  }

  // ---------------- terrain math (identical to the original design) ----------------
  heightAt(x, z) {
    const n = this.noise;
    let h = n.fbm(x * 0.0045, z * 0.0045, 4) * 13 + 9;
    h += n.get(x * 0.02, z * 0.02) * 0.7;
    const dc = Math.hypot(x - WORLD.isle.x, z - WORLD.isle.z);
    h -= smoothstep(320, 460, dc) * 78;
    const blend = (cx, cz, r, inner, target) => {
      const d = Math.hypot(x - cx, z - cz);
      const w = 1 - smoothstep(r * inner, r, d);
      if (w > 0) h = lerp(h, typeof target === 'function' ? target(d, x, z) : target, w);
    };
    blend(0, 140, 90, .5, 6.5);
    blend(-130, 40, 135, .55, (d, x, z) => 9 + n.fbm(x * .01, z * .01, 2) * 2);
    blend(-60, 8, 46, .5, -4.5);
    blend(180, 60, 145, .55, (d, x, z) => 10 + n.ridge(x * .008, z * .008, 3) * 5);
    blend(-215, -75, 105, .45, d => 12 + 20 * Math.pow(Math.max(0, 1 - d / 105), 1.4));
    blend(240, -240, 185, .5, d => 8 + 96 * Math.pow(Math.max(0, 1 - d / 185), 1.7));
    blend(-240, -245, 95, .45, d => 10 + 36 * Math.pow(Math.max(0, 1 - d / 95), 1.5));
    blend(0, -310, 140, .62, d => d < 92 ? 34 : 34 - (d - 92) * 1.1);
    blend(205, -195, 30, .5, 30);
    return h;
  }
  // 2D walk plane: y is 0 everywhere above ground; dungeons have a floor
  groundAt(x, z) {
    for (const key in DUNGEON) {
      const d = DUNGEON[key];
      if (Math.hypot(x - d.x, z - d.z) < d.r) return 0;
    }
    return 0;
  }
  inDungeon(x, z) {
    for (const key in DUNGEON) {
      const d = DUNGEON[key];
      if (Math.hypot(x - d.x, z - d.z) < d.r + 20) return key;
    }
    return null;
  }
  inWater(x, z) { return this.heightAt(x, z) < WORLD.water - .25 && !this.inDungeon(x, z); }

  regionAt(x, z) {
    for (const r of SUBREGIONS) if (Math.hypot(x - r.x, z - r.z) < r.r) return r;
    let best = null, bestD = 1e9;
    for (const r of REGIONS) {
      const d = Math.hypot(x - r.x, z - r.z);
      if (d < r.r && d < bestD) { bestD = d; best = r; }
    }
    if (best) return best;
    for (const r of SUBREGIONS) if (Math.hypot(x - r.x, z - r.z) < r.r) return r;
    return { id: 'wilds', name: 'The Wilds', jp: '野', sub: '', x, z, r: 50, ambient: 'field', music: 'explore' };
  }

  // ---------------- queries ----------------
  nearestInteractable(x, z, range = 4, filter = null) {
    let best = null, bd = range * range;
    for (const it of this.interactables) {
      if (it.disabled || it.hidden) continue;
      if (filter && !filter(it)) continue;
      const dx = it.x - x, dz = it.z - z;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }

  openCastleGate() { this.gate.target = 1; }

  // ---------------- build ----------------
  async build(onProgress) {
    const steps = [
      ['Reading the old maps', () => this._loadLevel()],
      ['Painting the island', () => this._bakeTerrain()],
      ['Scattering the wilds', () => this._scatter()],
      ['Walling Kurogane', () => this._castleWalls()],
      ['Carving the deep places', () => this._bakeDungeons()],
      ['Lighting lanterns', () => this._finalizeProps()],
    ];
    for (let i = 0; i < steps.length; i++) {
      onProgress?.(i / steps.length, steps[i][0]);
      await new Promise(r => setTimeout(r, 16));
      steps[i][1]();
    }
    onProgress?.(1, 'Ready');
    this._built = true;
    return this;
  }

  _loadLevel() {
    this.colliders = LEVEL.colliders.map(c => ({ ...c }));
    this.interactables = LEVEL.interactables.map(i => ({ ...i }));
    this.enemySpawns = LEVEL.enemySpawns.map(s => ({ ...s }));
    this.npcSpawns = LEVEL.npcSpawns.map(s => ({ ...s }));
    this.shrines = LEVEL.shrines.map(s => ({ ...s }));
    this.lights = LEVEL.lights.map(l => ({ ...l }));
    this.fires = LEVEL.fires.map(f => ({ ...f }));
    this.spawnPoint = { ...LEVEL.spawnPoint };
    this.boundsR = LEVEL.boundsR || 430;
    // gate position from its interactable
    const g = this.interactables.find(i => i.id === 'castle_gate');
    if (g) { this.gate.x = g.x; this.gate.z = g.z; }
    // replay recorded prop placements
    for (const p of LEVEL.prims) {
      if (p.f === 'fence') {
        // fence: a run of posts — store endpoints
        this.props.push({ kind: 'fence', x: (p.x1 + p.x2) / 2, z: (p.z1 + p.z2) / 2, x1: p.x1, z1: p.z1, x2: p.x2, z2: p.z2, n: p.n || 8 });
      } else {
        this.props.push({ kind: p.f, x: p.x, z: p.z, s: p.s ?? p.scale ?? 1, yaw: p.yaw || 0, data: p });
      }
    }
    // house sprites need size from opts.big
    for (const p of this.props) {
      if (p.kind === 'house') p.big = !!(p.data && p.data.opts && p.data.opts.big);
    }
  }

  _bakeTerrain() {
    const S = WORLD.size;
    const cv = document.createElement('canvas');
    cv.width = S / GRID * PPU; cv.height = S / GRID * PPU;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const n = this.noise;
    const cell = PPU; // each sample paints cell×cell px
    // base bands
    for (let gz = 0; gz < S / GRID; gz++) {
      for (let gx = 0; gx < S / GRID; gx++) {
        const x = -S / 2 + gx * GRID + GRID / 2, z = -S / 2 + gz * GRID + GRID / 2;
        const h = this.heightAt(x, z);
        const [r, g, b] = bandColor(h, x, z, n);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect((gx * cell), (gz * cell), cell, cell);
      }
    }
    // shoreline foam + depth darkening pass
    ctx.globalAlpha = .5;
    for (let gz = 1; gz < S / GRID - 1; gz += 1) {
      for (let gx = 1; gx < S / GRID - 1; gx += 1) {
        const x = -S / 2 + gx * GRID, z = -S / 2 + gz * GRID;
        const h = this.heightAt(x, z);
        if (h > WORLD.water - 1.4 && h < WORLD.water + .3 && ((gx + gz) & 3) === 0) {
          ctx.fillStyle = 'rgba(190,220,230,.35)';
          ctx.fillRect(gx * cell, gz * cell, cell, cell);
        }
      }
    }
    ctx.globalAlpha = 1;
    // paths: soft dirt strokes
    const px = (x) => (x + S / 2) / GRID * cell, pz = (z) => (z + S / 2) / GRID * cell;
    for (const path of PATHS) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(96,78,52,.85)';
      ctx.lineWidth = 3.4 / GRID * cell;
      ctx.beginPath();
      path.forEach(([x, z], i) => i ? ctx.lineTo(px(x), pz(z)) : ctx.moveTo(px(x), pz(z)));
      ctx.stroke();
      ctx.strokeStyle = 'rgba(122,100,66,.5)';
      ctx.lineWidth = 2.2 / GRID * cell;
      ctx.stroke();
    }
    // village plaza + castle courtyard: packed earth discs
    ctx.fillStyle = 'rgba(110,90,60,.5)';
    ctx.beginPath(); ctx.arc(px(0), pz(140), 16 / GRID * cell, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(px(0), pz(-310), 20 / GRID * cell, 0, 7); ctx.fill();
    this.terrainCv = cv;

    // detail chips (crisp overlay): 8×8-unit tiles, 4 art-px per unit
    const chipPx = 32; // 8 units × 4
    const mk = (paint) => { const c = document.createElement('canvas'); c.width = c.height = chipPx; const cc = c.getContext('2d'); paint(cc); return c; };
    const speck = (cc, colors, count, size = 1) => {
      for (let i = 0; i < count; i++) {
        cc.fillStyle = colors[i % colors.length];
        cc.fillRect((this.rng() * chipPx) | 0, (this.rng() * chipPx) | 0, size, size);
      }
    };
    this.chips = {
      grass: [mk(cc => speck(cc, ['#4a6a3c', '#61804a', '#3c5a34', '#6e8a52'], 46)), mk(cc => speck(cc, ['#54743f', '#41603a', '#7a9455'], 34, 1)), mk(cc => { speck(cc, ['#4a6a3c', '#61804a'], 26); cc.fillStyle = '#c85a7a'; for (let i = 0; i < 3; i++) cc.fillRect((this.rng() * 30) | 0, (this.rng() * 30) | 0, 1.6, 1.6); })],
      dry: [mk(cc => speck(cc, ['#7a8a4e', '#8a9456', '#6a7a44'], 40))],
      deep: [mk(cc => speck(cc, ['#33512e', '#2a4426', '#3e5e34'], 50))],
      sand: [mk(cc => speck(cc, ['#8a7a58', '#9a8a64', '#7a6a4c'], 42))],
      rock: [mk(cc => { speck(cc, ['#5a5a56', '#6a6a64'], 30); cc.strokeStyle = '#4a4a46'; cc.beginPath(); cc.moveTo(4, 20); cc.lineTo(14, 12); cc.lineTo(26, 18); cc.stroke(); })],
      snow: [mk(cc => { speck(cc, ['#dce6ee', '#c8d4e0', '#eef4f8'], 40); cc.fillStyle = '#ffffff'; for (let i = 0; i < 5; i++) cc.fillRect((this.rng() * 30) | 0, (this.rng() * 30) | 0, 1, 1); })],
      dirt: [mk(cc => speck(cc, ['#6a5638', '#7a6440', '#5c4a30'], 44))],
      water: [mk(cc => { cc.strokeStyle = 'rgba(140,190,210,.25)'; for (let i = 0; i < 3; i++) { cc.beginPath(); cc.moveTo(0, 6 + i * 10); cc.lineTo(32, 4 + i * 10); cc.stroke(); } })],
    };
  }

  _scatter() {
    const rng = mulberry32(4242);
    const near = (x, z, list, d) => list.some(c => Math.hypot(c.x - x, c.z - z) < d);
    const onPath = (x, z) => {
      for (const path of PATHS) for (let i = 0; i < path.length - 1; i++) {
        const [ax, az] = path[i], [bx, bz] = path[i + 1];
        const dx = bx - ax, dz = bz - az;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < 4) return true;
      }
      return false;
    };
    const free = (x, z, pad = 2.5) => {
      if (this.inWater(x, z)) return false;
      if (Math.hypot(x, z + 60) > WORLD.isleR - 10) return false;
      if (near(x, z, this.colliders, 0)) return false;
      for (const c of this.colliders) if (Math.hypot(c.x - x, c.z - z) < c.r + pad) return false;
      for (const p of this.props) if (Math.hypot(p.x - x, p.z - z) < 3) return false;
      for (const it of this.interactables) if (Math.hypot(it.x - x, it.z - z) < 3.5) return false;
      if (onPath(x, z)) return false;
      return true;
    };
    const inBand = (x, z, cx, cz, r) => Math.hypot(x - cx, z - cz) < r;
    const dens = (x, z) => this.noise.fbm(x * .02, z * .02, 2);

    // bamboo grove clusters
    let placed = 0;
    for (let i = 0; i < 2600 && placed < 130; i++) {
      const x = 180 + (rng() - .5) * 290, z = 60 + (rng() - .5) * 290;
      if (!inBand(x, z, 180, 60, 142) || dens(x, z) < .05) continue;
      if (!free(x, z, 2)) continue;
      this.props.push({ kind: 'bamboo', x, z, s: .8 + rng() * .5 });
      placed++;
    }
    // snow pines + frozen rocks
    placed = 0;
    for (let i = 0; i < 3200 && placed < 170; i++) {
      const x = 240 + (rng() - .5) * 360, z = -240 + (rng() - .5) * 360;
      if (!inBand(x, z, 240, -240, 178) || this.heightAt(x, z) < WORLD.water + 1) continue;
      if (!free(x, z, 3)) continue;
      if (rng() < .62) this.props.push({ kind: 'pine', x, z, s: .8 + rng() * .7 });
      else this.props.push({ kind: 'snowRock', x, z, s: .7 + rng() * .8 });
      placed++;
    }
    // pale wood: dead trees + pale pines
    placed = 0;
    for (let i = 0; i < 2600 && placed < 130; i++) {
      const x = 120 + (rng() - .5) * 250, z = 220 + (rng() - .5) * 250;
      if (!inBand(x, z, 120, 220, 122) || !free(x, z, 3)) continue;
      this.props.push({ kind: rng() < .55 ? 'deadTree' : 'pine', x, z, s: .8 + rng() * .6, pale: rng() < .5 });
      placed++;
    }
    // cave hills: dark pines + rocks
    placed = 0;
    for (let i = 0; i < 1800 && placed < 80; i++) {
      const x = -240 + (rng() - .5) * 200, z = -245 + (rng() - .5) * 200;
      if (!inBand(x, z, -240, -245, 100) || !free(x, z, 3)) continue;
      this.props.push({ kind: rng() < .6 ? 'pine' : 'rock', x, z, s: .8 + rng() * .7, dark: true });
      placed++;
    }
    // sakura fields: extra maples + bushes
    placed = 0;
    for (let i = 0; i < 1600 && placed < 60; i++) {
      const x = -130 + (rng() - .5) * 260, z = 40 + (rng() - .5) * 260;
      if (!inBand(x, z, -130, 40, 128) || !free(x, z, 3)) continue;
      const r = rng();
      this.props.push({ kind: r < .4 ? 'maple' : r < .75 ? 'bush' : 'sakura', x, z, s: .75 + rng() * .5 });
      placed++;
    }
    // shrine hill: mossy rocks + dead pines
    placed = 0;
    for (let i = 0; i < 1200 && placed < 45; i++) {
      const x = -215 + (rng() - .5) * 200, z = -75 + (rng() - .5) * 200;
      if (!inBand(x, z, -215, -75, 100) || !free(x, z, 3)) continue;
      this.props.push({ kind: rng() < .5 ? 'rock' : 'deadTree', x, z, s: .7 + rng() * .6 });
      placed++;
    }
    // reeds along the shore
    placed = 0;
    for (let i = 0; i < 2400 && placed < 110; i++) {
      const x = (rng() - .5) * 800, z = (rng() - .5) * 800 - 40;
      const h = this.heightAt(x, z);
      if (h < WORLD.water - .6 || h > WORLD.water + 1.4) continue;
      if (near(x, z, this.interactables, 4)) continue;
      this.props.push({ kind: 'reeds', x, z, s: .8 + rng() * .5 });
      placed++;
    }
    // ground-level grass tufts (drawn under entities)
    for (let i = 0; i < 900; i++) {
      const x = (rng() - .5) * 860, z = (rng() - .5) * 860 - 40;
      const h = this.heightAt(x, z);
      if (h < WORLD.water + .4 || h > 44) continue;
      const snow = Math.hypot(x - 240, z + 240) < 185 && h > 24;
      this.groundProps.push({ kind: snow ? 'snowBush' : rng() < .12 ? 'bush' : 'grass', x, z, s: .6 + rng() * .7 });
    }
  }

  _castleWalls() {
    // curtain wall: dense ring of segments with the south gate gap
    const cx = 0, cz = -310, WR = 88;
    const segs = Math.floor(Math.PI * 2 * WR / 4.6);
    for (let i = 0; i < segs; i++) {
      const a = i / segs * Math.PI * 2;
      if (a > 1.32 && a < 1.82) continue;   // gate gap (south)
      const x = cx + Math.cos(a) * WR, z = cz + Math.sin(a) * WR;
      this.props.push({ kind: 'wallSeg', x, z, s: 1.5 });
      // crenellation hint every other segment
      if (i % 2 === 0) this.props.push({ kind: 'wallTop', x, z, s: 1.5 });
    }
    // gatehouse towers flanking the gate
    this.props.push({ kind: 'tower', x: cx - 8, z: cz + WR, s: 1.6 });
    this.props.push({ kind: 'tower', x: cx + 8, z: cz + WR, s: 1.6 });
    // the keep itself
    this.props.push({ kind: 'keep', x: 0, z: -336, s: 1.7 });
  }

  _bakeDungeons() {
    for (const key in DUNGEON) {
      const d = DUNGEON[key];
      const S = Math.ceil(d.r * 2 + 40);
      const cv = document.createElement('canvas');
      cv.width = cv.height = S * 2;
      const ctx = cv.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      const rng = mulberry32(key === 'cave' ? 99 : 77);
      // base rock
      ctx.fillStyle = key === 'cave' ? '#241c14' : '#1c2028';
      ctx.fillRect(0, 0, cv.width, cv.height);
      for (let i = 0; i < 2600; i++) {
        const x = rng() * cv.width, y = rng() * cv.height;
        const dist = Math.hypot(x - cv.width / 2, y - cv.height / 2) / 2;
        if (dist > d.r + 14) continue;
        ctx.fillStyle = key === 'cave'
          ? (rng() < .1 ? 'rgba(255,110,40,.16)' : `rgba(${40 + rng() * 30 | 0},${30 + rng() * 20 | 0},${20 + rng() * 14 | 0},.5)`)
          : (rng() < .08 ? 'rgba(120,200,220,.12)' : `rgba(${28 + rng() * 22 | 0},${32 + rng() * 22 | 0},${40 + rng() * 24 | 0},.5)`);
        ctx.fillRect(x | 0, y | 0, 2 + (rng() * 5 | 0), 2 + (rng() * 4 | 0));
      }
      // floor tiles near center
      const tcx = cv.width / 2, tcy = cv.height / 2;
      for (let gy = -6; gy <= 6; gy++) for (let gx = -6; gx <= 6; gx++) {
        if (Math.hypot(gx, gy) > 5.4) continue;
        ctx.fillStyle = key === 'cave' ? 'rgba(70,54,38,.5)' : 'rgba(58,64,78,.5)';
        ctx.fillRect(tcx + gx * 16 - 7, tcy + gy * 16 - 7, 14, 14);
      }
      // rim walls
      for (let a = 0; a < 220; a++) {
        const ang = a / 220 * Math.PI * 2;
        const rr = d.r + 8 + Math.sin(ang * 7 + (key === 'cave' ? 2 : 0)) * 3;
        const x = tcx + Math.cos(ang) * rr * 2, y = tcy + Math.sin(ang) * rr * 2;
        ctx.fillStyle = key === 'cave' ? '#33261a' : '#262c38';
        ctx.fillRect(x - 7, y - 7, 14, 14);
        ctx.fillStyle = 'rgba(0,0,0,.4)';
        ctx.fillRect(x - 7, y + 3, 14, 4);
      }
      this.dungeonCvs[key] = { cv, cx: d.x, cz: d.z, S };
    }
  }

  _finalizeProps() {
    // interactable visuals that need prop entries
    for (const it of this.interactables) {
      if (it.type === 'chest') this.props.push({ kind: 'chest', x: it.x, z: it.z, it, anim: 'chest' });
      else if (it.type === 'pickup') this.props.push({ kind: it.collectible === 'scroll' ? 'scrollPickup' : 'shard', x: it.x, z: it.z, it, anim: 'pickup', ph: this.rng() * 6 });
      else if (it.type === 'clue') this.props.push({ kind: 'wisp', x: it.x, z: it.z, it, anim: 'wisp', ph: this.rng() * 6 });
      else if (it.type === 'cat') this.props.push({ kind: 'cat', x: it.x, z: it.z, it, anim: 'cat' });
      else if (it.type === 'mochi') this.props.push({ kind: 'mochi', x: it.x, z: it.z, it, anim: 'pickup', ph: this.rng() * 6 });
      else if (it.type === 'secret') this.props.push({ kind: 'secretRing', x: it.x, z: it.z, it, anim: 'ring' });
      else if (it.type === 'portal') this.props.push({ kind: 'portal', x: it.x, z: it.z, it, anim: 'portal' });
      else if (it.type === 'trial') this.props.push({ kind: 'altarTrial', x: it.x, z: it.z, it, anim: 'none' });
      else if (it.type === 'altar') this.props.push({ kind: 'altar', x: it.x, z: it.z, it, anim: 'none' });
      else if (it.type === 'lore') this.props.push({ kind: 'stele', x: it.x, z: it.z, it, anim: 'none', glowRune: true });
      else if (it.type === 'trapped') this.props.push({ kind: 'trapCage', x: it.x, z: it.z, it, anim: 'cage' });
      else if (it.type === 'crate') this.props.push({ kind: 'crate', x: it.x, z: it.z, it, anim: 'none' });
      else if (it.type === 'shrine') {
        this.props.push({ kind: 'torii', x: it.x, z: it.z, s: .9, anim: 'none' });
        this.props.push({ kind: 'stoneLantern', x: it.x - 2.6, z: it.z + 1.2, s: .9, anim: 'none' });
        this.props.push({ kind: 'stoneLantern', x: it.x + 2.6, z: it.z + 1.2, s: .9, anim: 'none' });
      }
      else if (it.type === 'forge') this.props.push({ kind: 'forge', x: it.x, z: it.z - 1.6, s: 1.2, anim: 'none' });
      else if (it.type === 'merchant') this.props.push({ kind: 'stall', x: it.x, z: it.z - 1.6, s: 1.15, anim: 'none' });
      else if (it.type === 'gate') this.props.push({ kind: 'castleGate', x: it.x, z: it.z, s: 1.25, anim: 'none' });
      else if (it.type === 'lantern') {
        this.props.push({ kind: 'stoneLantern', x: it.x, z: it.z, s: 1, anim: 'none', grave: it.id.startsWith('grave_lantern') });
        if (it.id.startsWith('grave_lantern')) {
          const i = +it.id.slice(-1);
          this.props.push({ kind: 'grave', x: it.x + (i % 2 ? 2.4 : -2.4), z: it.z + 1.6, s: 1, anim: 'none' });
        }
      }
      else if (it.type === 'altar') this.props.push({ kind: it.item === 'oni_seal' ? 'altarOni' : 'altar', x: it.x, z: it.z, s: 1.1, anim: 'none' });
      else if (it.type === 'bossAltar') {
        const oni = it.boss === 'ganrin';
        this.props.push({ kind: oni ? 'altarOni' : 'altar', x: it.x, z: it.z, s: 1.15, anim: 'none' });
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * Math.PI * 2;
          this.props.push({ kind: 'monolith', x: it.x + Math.cos(a) * 8, z: it.z + Math.sin(a) * 8, s: 1 + (i % 3) * .25, anim: 'none' });
        }
      }
    }
    // the two great shrine halls (village + weeping shrine)
    this.props.push({ kind: 'shrineHall', x: -34, z: 150, s: 1.15, anim: 'none' });
    this.props.push({ kind: 'shrineHall', x: -222, z: -92, s: 1.2, anim: 'none' });
    // campfires
    for (const f of this.fires) this.props.push({ kind: 'campfire', x: f.x, z: f.z, s: f.big ? 1.5 : 1, anim: 'fire', big: f.big });
    // banners from prims already; make sure lanterns are visible props
    for (const l of this.lights) {
      if (!this.props.some(p => p.kind === 'lantern' && Math.hypot(p.x - l.x, p.z - l.z) < 1)) {
        this.props.push({ kind: 'lantern', x: l.x, z: l.z, s: 1, light: l });
      }
    }
    // sort props once by baseline for stable draw order (re-sorted per frame with actors anyway)
    this.props.sort((a, b) => a.z - b.z);
  }

  // ---------------- per-frame ----------------
  update(dt, time) {
    this.time = time;
    // gate animation
    const g = this.gate;
    if (g.open !== g.target) g.open = clamp(g.open + Math.sign(g.target - g.open) * dt * .5, 0, 1);
    // chest lids
    for (const p of this.props) {
      if (p.anim === 'chest' && p.it) p.lid = p.it.disabled ? 1 : 0;
      if (p.anim === 'cage' && p.it) p.lid = p.it.disabled ? 1 : 0;
    }
  }

  // prop baseline offset for painter's sort
  _baseline(p) {
    const front = { house: 4, shrineHall: 5, keep: 12, castleGate: 6, forge: 4, stall: 3, tent: 3, wallSeg: 1.5, wallTop: 1.5, tower: 2.5, monolith: .8, torii: 1, sakura: 1, pine: 1, maple: 1, deadTree: 1, bamboo: .5, rock: .8, snowRock: .8, iceShard: .5, caveMouth: 4, chest: .6, lantern: .4, campfire: .6, portal: .5, crate: .5, stele: .5, grave: .4, banner: .3, fence: .6, bridge: 0, altar: .8, trapCage: .6, cat: .2, mochi: .1, scrollPickup: .1, shard: .2, wisp: 0, secretRing: 0, foxStatue: .6, bush: .4, reeds: .2, grass: 0, snowBush: .3 }[p.kind] ?? .5;
    return p.z + front * (p.s || 1);
  }

  draw(ctx, gfx, ppos) {
    if (!this._built) return;
    const p = ppos;
    const dk = p ? this.inDungeon(p.x, p.z) : null;
    this.interior = dk;
    if (dk) { this._drawDungeon(ctx, gfx, dk, p); return; }
    // ----- terrain blit -----
    gfx.ground((c, g) => {
      const S = WORLD.size;
      const srcW = g.canvas.width / g.pxPerUnit, srcH = g.canvas.height / g.pxPerUnit;
      const sx = (g.cam.x + g.cam.lookX - srcW / 2 + S / 2) * (this.terrainCv.width / S);
      const sy = (g.cam.z + g.cam.lookZ - srcH / 2 + S / 2) * (this.terrainCv.height / S);
      const sw = srcW * (this.terrainCv.width / S), sh = srcH * (this.terrainCv.height / S);
      c.imageSmoothingEnabled = true;
      c.drawImage(this.terrainCv, sx, sy, sw, sh, 0, 0, g.canvas.width, g.canvas.height);
      c.imageSmoothingEnabled = false;
      // detail chips
      const chipUnits = 8;
      const chipPx = chipUnits * g.pxPerUnit;
      if (chipPx > 6 && this.chips) {
        const x0 = Math.floor((g.cam.x + g.cam.lookX - srcW / 2) / chipUnits) * chipUnits;
        const z0 = Math.floor((g.cam.z + g.cam.lookZ - srcH / 2) / chipUnits) * chipUnits;
        const n = this.noise;
        for (let z = z0; z < g.cam.z + g.cam.lookZ + srcH / 2 + chipUnits; z += chipUnits) {
          for (let x = x0; x < g.cam.x + g.cam.lookX + srcW / 2 + chipUnits; x += chipUnits) {
            const h = this.heightAt(x + 4, z + 4);
            let set;
            if (h < WORLD.water) set = this.chips.water;
            else if (h < WORLD.water + 1.2) set = this.chips.sand;
            else if (h > 40) set = this.chips.rock;
            else if (Math.hypot(x - 240, z + 240) < 190 && h > 26) set = this.chips.snow;
            else {
              const d = n.fbm((x + 4) * .012, (z + 4) * .012, 2);
              set = d > .35 ? this.chips.deep : d < -.3 ? this.chips.dry : this.chips.grass;
            }
            const chip = set[((x * 7 + z * 13) | 0) % set.length < 0 ? 0 : Math.abs((x * 7 + z * 13) | 0) % set.length];
            const sc = g.worldToScreen(x, z, { x: 0, y: 0 });
            c.globalAlpha = .5;
            c.drawImage(chip, sc.x, sc.y, chipPx, chipPx);
            c.globalAlpha = 1;
          }
        }
      }
      // water shimmer near camera
      c.globalCompositeOperation = 'lighter';
      const t = this.time;
      for (let i = 0; i < 26; i++) {
        const wx = g.cam.x + Math.sin(i * 12.9898) * srcW * .5;
        const wz = g.cam.z + Math.cos(i * 78.233) * srcH * .5;
        if (this.heightAt(wx, wz) < WORLD.water - .5) {
          const sc = g.worldToScreen(wx + Math.sin(t * .7 + i) * 1.5, wz, { x: 0, y: 0 });
          c.globalAlpha = .05 + .05 * Math.sin(t * 2 + i * 2.2);
          c.fillStyle = '#bfe4f0';
          c.fillRect(sc.x - 14, sc.y, 28 + Math.sin(t + i) * 8, 1.6);
          c.globalAlpha = 1;
        }
      }
      c.globalCompositeOperation = 'source-over';
    });

    // ----- ground-level decoration -----
    for (const gp of this.groundProps) {
      if (!gfx.visible(gp.x, gp.z, 2)) continue;
      const pr = getProp(gp.kind === 'grass' ? '_grass' : gp.kind);
      gfx.ground((c, g) => this._blitProp(c, g, gp.kind === 'grass' ? 'grassTuft' : gp.kind, gp.x, gp.z, gp.s || 1));
    }

    // ----- y-sorted props -----
    for (const p of this.props) {
      if (!gfx.visible(p.x, p.z, 14)) continue;
      gfx.push(this._baseline(p), (c, g) => this._drawProp(c, g, p));
    }
  }

  _blitProp(c, g, kind, x, z, s = 1, tint = null, alpha = 1) {
    const pr = getProp(kind);
    if (!pr) return;
    const ppu = g.pxPerUnit;
    const dw = pr.w / 8 * ppu * s, dh = pr.h / 8 * ppu * s;
    const sc = g.worldToScreen(x, z, { x: 0, y: 0 });
    c.globalAlpha = alpha;
    c.drawImage(pr.cv, sc.x - dw / 2, sc.y - dh, dw, dh);
    c.globalAlpha = 1;
  }

  _drawProp(c, g, p) {
    const t = this.time;
    switch (p.kind) {
      case 'campfire': {
        const f = (t * 9 | 0) % 4;
        this._blitProp(c, g, 'campfire', p.x, p.z, p.s || 1);
        break;
      }
      case 'portal': {
        const f = (t * 6 | 0) % 4;
        this._blitProp(c, g, 'portal', p.x, p.z, 1);
        g.addLight(p.x, p.z - 1.6, 7, 0x66d9e8, .8, .3);
        break;
      }
      case 'wisp': {
        if (p.it?.disabled) break;
        const bob = Math.sin(t * 2.4 + p.ph) * .3;
        const sc = g.worldToScreen(p.x, p.z - 1.2 + bob, { x: 0, y: 0 });
        const ppu = g.pxPerUnit;
        c.save();
        c.globalCompositeOperation = 'lighter';
        const grad = c.createRadialGradient(sc.x, sc.y, 0, sc.x, sc.y, ppu * 1.6);
        grad.addColorStop(0, 'rgba(150,220,255,.9)');
        grad.addColorStop(1, 'rgba(150,220,255,0)');
        c.fillStyle = grad;
        c.beginPath(); c.arc(sc.x, sc.y, ppu * 1.6, 0, 7); c.fill();
        c.restore();
        g.addLight(p.x, p.z - 1.2 + bob, 4, 0x88ccff, .5, .4);
        break;
      }
      case 'pickup': {
        if (p.it?.disabled) break;
        const bob = Math.sin(t * 2 + p.ph) * .25;
        const spin = (t * 1.5 + p.ph) % (Math.PI * 2);
        const kind = p.kind === 'shard' ? 'shard' : 'scrollPickup';
        this._blitProp(c, g, kind, p.x, p.z, .9);
        // sparkle
        const sc = g.worldToScreen(p.x, p.z - 1 + bob, { x: 0, y: 0 });
        const ppu = g.pxPerUnit;
        c.save(); c.globalCompositeOperation = 'lighter';
        c.fillStyle = kind === 'shard' ? 'rgba(187,153,255,.5)' : 'rgba(255,220,140,.4)';
        const r = ppu * (.5 + .2 * Math.sin(spin * 3));
        c.beginPath(); c.arc(sc.x, sc.y, r, 0, 7); c.fill();
        c.restore();
        break;
      }
      case 'cat': {
        if (p.it?.disabled) break;
        const f = ((t * 2.5) | 0) % 2;   // idle ↔ tail-flick frames
        const pr = getProp('cat', f);
        const ppu = g.pxPerUnit;
        const sc = g.worldToScreen(p.x, p.z, { x: 0, y: 0 });
        c.drawImage(pr.cv, sc.x - pr.w / 8 * ppu / 2, sc.y - pr.h / 8 * ppu, pr.w / 8 * ppu, pr.h / 8 * ppu);
        break;
      }
      case 'chest': {
        this._blitProp(c, g, p.it?.disabled ? 'chestOpen' : 'chest', p.x, p.z, 1);
        break;
      }
      case 'trapCage': {
        this._blitProp(c, g, 'trapCage', p.x, p.z, 1, null, p.it?.disabled ? .25 : 1);
        break;
      }
      case 'secretRing': {
        if (p.it?.disabled) break;
        const sc = g.worldToScreen(p.x, p.z, { x: 0, y: 0 });
        const ppu = g.pxPerUnit;
        const pulse = .5 + .5 * Math.sin(t * 2);
        c.save();
        c.strokeStyle = `rgba(212,169,78,${.25 + pulse * .3})`;
        c.lineWidth = 2;
        c.beginPath(); c.ellipse(sc.x, sc.y, ppu * 2.4, ppu * 1.1, 0, 0, 7); c.stroke();
        c.restore();
        break;
      }
      case 'lantern': {
        this._blitProp(c, g, 'stoneLantern', p.x, p.z, 1);
        break;
      }
      case 'banner': {
        this._blitProp(c, g, 'banner', p.x, p.z, (p.data?.h || 5) / 5);
        break;
      }
      case 'bamboo': {
        this._blitProp(c, g, 'bamboo', p.x, p.z, p.s || 1);
        break;
      }
      case 'fence': {
        // draw a run of fence segments along the line
        const { x1, z1, x2, z2, n } = p;
        for (let i = 0; i < n; i++) {
          const t2 = i / (n - 1 || 1);
          this._blitProp(c, g, 'fence', lerp(x1, x2, t2), lerp(z1, z2, t2), .8);
        }
        break;
      }
      case 'wallSeg': this._blitProp(c, g, 'wallSeg', p.x, p.z, p.s || 1); break;
      case 'wallTop': this._blitProp(c, g, 'wallTop', p.x, p.z - 1.2, p.s || 1); break;
      case 'tower': this._blitProp(c, g, 'tower', p.x, p.z, p.s || 1); break;
      case 'monolith': this._blitProp(c, g, 'monolith', p.x, p.z, p.s || 1); break;
      case 'house': {
        this._blitProp(c, g, p.big ? 'houseBig' : 'house', p.x, p.z, 1.15);
        break;
      }
      case 'tent': this._blitProp(c, g, 'tent', p.x, p.z, 1.1); break;
      case 'rock': this._blitProp(c, g, p.data?.color === 0xdde8f2 ? 'snowRock' : 'rock', p.x, p.z, p.s || 1); break;
      case 'snowRock': this._blitProp(c, g, 'snowRock', p.x, p.z, p.s || 1); break;
      case 'sakura': this._blitProp(c, g, 'sakura', p.x, p.z, p.s || 1); break;
      case 'pine': this._blitProp(c, g, 'pine', p.x, p.z, p.s || 1); break;
      case 'maple': this._blitProp(c, g, 'maple', p.x, p.z, p.s || 1); break;
      case 'deadTree': this._blitProp(c, g, 'deadTree', p.x, p.z, p.s || 1); break;
      case 'bush': this._blitProp(c, g, 'bush', p.x, p.z, p.s || 1); break;
      case 'snowBush': this._blitProp(c, g, 'snowBush', p.x, p.z, p.s || 1); break;
      case 'reeds': this._blitProp(c, g, 'reeds', p.x, p.z, p.s || 1); break;
      case 'iceShard': this._blitProp(c, g, 'iceShard', p.x, p.z, p.s || 1); break;
      case 'torii': this._blitProp(c, g, 'torii', p.x, p.z, p.s || 1); break;
      case 'caveMouth': this._blitProp(c, g, 'caveMouth', p.x, p.z, 1.4); break;
      case 'keep': this._blitProp(c, g, 'keep', p.x, p.z, p.s || 1.6); break;
      case 'forge': this._blitProp(c, g, 'forge', p.x, p.z, 1.2); g.addLight(p.x, p.z - 1, 8, 0xff7722, .9, .5); break;
      case 'stall': this._blitProp(c, g, 'stall', p.x, p.z, 1.15); break;
      case 'shrineHall': this._blitProp(c, g, 'shrineHall', p.x, p.z, 1.2); break;
      case 'castleGate': {
        const open = this.gate.open;
        this._blitProp(c, g, 'castleGate', p.x, p.z, 1.2);
        if (open > 0) {
          // dark opening grows as the gate opens
          const sc = g.worldToScreen(p.x, p.z, { x: 0, y: 0 });
          const ppu = g.pxPerUnit;
          c.fillStyle = `rgba(8,6,4,${open * .92})`;
          c.fillRect(sc.x - ppu * 3.4, sc.y - ppu * 8.4, ppu * 6.8, ppu * 8.4 * open + 2);
        }
        break;
      }
      case 'altar': this._blitProp(c, g, 'altar', p.x, p.z, 1.1); g.addLight(p.x, p.z - 2, 5, p.data?.kind === 'oni' ? 0xff6622 : 0x9977ff, .7, .3); break;
      case 'altarTrial': this._blitProp(c, g, 'altarTrial', p.x, p.z, 1.1); g.addLight(p.x, p.z - 2, 6, 0xff9944, .7, .4); break;
      case 'crate': this._blitProp(c, g, 'crate', p.x, p.z, 1); break;
      case 'grave': this._blitProp(c, g, 'grave', p.x, p.z, 1); break;
      case 'stele': this._blitProp(c, g, 'stele', p.x, p.z, 1); if (p.glowRune) g.addLight(p.x, p.z - 1.4, 3.4, 0x88aaff, .4, .5); break;
      case 'mochi': this._blitProp(c, g, 'mochi', p.x, p.z, 1); break;
      case 'scrollPickup': this._blitProp(c, g, 'scrollPickup', p.x, p.z, 1); break;
      case 'shard': this._blitProp(c, g, 'shard', p.x, p.z, 1); break;
      case 'foxStatue': this._blitProp(c, g, 'foxStatue', p.x, p.z, 1); break;
      case 'grassTuft': this._blitProp(c, g, 'grassTuft', p.x, p.z, p.s || 1); break;
      case 'bridge': this._blitProp(c, g, 'bridge', p.x, p.z, 1); break;
      default: this._blitProp(c, g, p.kind, p.x, p.z, p.s || 1);
    }
  }

  _drawDungeon(ctx, gfx, dk, p) {
    const d = this.dungeonCvs[dk];
    if (!d) return;
    gfx.ground((c, g) => {
      c.imageSmoothingEnabled = false;
      const ppu = g.pxPerUnit;
      // tile the dungeon floor around the camera
      const srcW = g.canvas.width / ppu, srcH = g.canvas.height / ppu;
      const sx = (g.cam.x + g.cam.lookX - d.cx) + d.S / 2;
      const sy = (g.cam.z + g.cam.lookZ - d.cz) + d.S / 2;
      c.drawImage(d.cv,
        (sx - srcW / 2) * 2, (sy - srcH / 2) * 2, srcW * 2, srcH * 2,
        0, 0, g.canvas.width, g.canvas.height);
      // void beyond the disc
      const sc = g.worldToScreen(d.cx, d.cz, { x: 0, y: 0 });
      const rr = (DUNGEON[dk].r + 12) * ppu;
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.beginPath();
      c.rect(0, 0, g.canvas.width, g.canvas.height);
      c.arc(sc.x, sc.y, rr, 0, Math.PI * 2, true);
      c.fill('evenodd');
      c.restore();
    });
    // dungeon props: stalagmites/embers/bones from interactables of this dungeon + rim rocks
    for (const it of this.interactables) {
      const inHere = Math.hypot(it.x - DUNGEON[dk].x, it.z - DUNGEON[dk].z) < DUNGEON[dk].r + 20;
      if (!inHere) continue;
      if (!gfx.visible(it.x, it.z, 10)) continue;
      gfx.push(this._baseline({ kind: it.type === 'chest' ? 'chest' : it.type === 'portal' ? 'portal' : it.type === 'bossAltar' ? 'altar' : it.type, z: it.z, s: 1 }), (c, g) => {
        const kk = it.type === 'chest' ? (it.disabled ? 'chestOpen' : 'chest')
          : it.type === 'portal' ? 'portal'
            : it.type === 'bossAltar' ? (it.boss === 'ganrin' ? 'altarOni' : 'altar')
              : it.type === 'shrine' ? 'stoneLantern'
                : it.type === 'lore' ? 'stele'
                  : it.type === 'pickup' ? 'scrollPickup'
                    : it.type === 'clue' ? 'wisp'
                      : it.type === 'secret' ? 'secretRing' : null;
        if (!kk) return;
        this._drawProp(c, g, { kind: kk, x: it.x, z: it.z, it, anim: 'none', ph: 1, s: 1 });
      });
    }
    // scattered dungeon rocks (deterministic)
    const rng = mulberry32(dk === 'cave' ? 5 : 6);
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2, rr = DUNGEON[dk].r * (.45 + rng() * .5);
      const x = DUNGEON[dk].x + Math.cos(a) * rr, z = DUNGEON[dk].z + Math.sin(a) * rr;
      if (!gfx.visible(x, z, 6)) continue;
      gfx.push(z, (c, g) => this._blitProp(c, g, dk === 'cave' ? (i % 3 ? 'iceShard' : 'rock') : (i % 2 ? 'rock' : 'grave'), x, z, .7 + rng() * .5));
    }
    // ambient darkness handled by weather.interior
  }

  // ---------------- minimap ----------------
  renderMinimap(size = 320) {
    if (this.minimapCv && this.minimapCv.width === size) return this.minimapCv;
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
        if (h < WORLD.water) { const d = clamp((WORLD.water - h) / 10, 0, 1); r = 26 - d * 10; g = 58 - d * 20; b = 84 - d * 26; }
        else if (h > 52) { r = 214; g = 222; b = 230; }
        else if (h > 40) { r = 96; g = 96; b = 92; }
        else if (h < WORLD.water + 1.2) { r = 122; g = 108; b = 78; }
        else { const v = .8 + this.noise.get(x * .03, z * .03) * .3; r = 56 * v; g = 76 * v; b = 46 * v; }
        const i = (py * size + px) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // paths
    ctx.strokeStyle = 'rgba(150,124,84,.8)';
    ctx.lineWidth = Math.max(1, size / 220);
    for (const path of PATHS) {
      ctx.beginPath();
      path.forEach(([x, z], i) => {
        const mx = (x + WORLD.half) / WORLD.size * size, my = (z + WORLD.half) / WORLD.size * size;
        i ? ctx.lineTo(mx, my) : ctx.moveTo(mx, my);
      });
      ctx.stroke();
    }
    this.minimapCv = cv;
    return cv;
  }
}

