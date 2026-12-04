// ============================================================
// world.js — the six regions of CURSE OF THE LAST SAMURAI.
// Side-scrolling levels: solid/one-way platform collision rects,
// pre-rendered terrain canvases, parallax backdrops, props,
// hazards, spawns, checkpoints, gates. All painted 2D.
// ============================================================
import { mulberry32, clamp, lerp } from './util.js';
import { css, shadeHex, mixHex } from './vec.js';
import { ART_PER_UNIT } from './sprites.js';
import { bakeProp } from './props.js';

export const REGION_IDS = ['village', 'bamboo', 'temple', 'snow', 'castle', 'shadow'];

export const PALETTES = {
  village: { skyTop: 0x2a3a52, skyBot: 0x8a6a4a, far: 0x3a3a4a, mid: 0x2e3a30, ground: 0x4a5a38, groundDark: 0x38442a, top: 0x5f7245, accent: 0x8a6a3a, fog: 0x8a7a5a, amb: [16, 18, 30] },
  bamboo: { skyTop: 0x1e3a30, skyBot: 0x4a7a5a, far: 0x24483a, mid: 0x1c3828, ground: 0x3a5232, groundDark: 0x2a3e26, top: 0x4a6a3c, accent: 0x5a8a3a, fog: 0x4a7a5a, amb: [12, 20, 18] },
  temple: { skyTop: 0x3a1418, skyBot: 0x8a3a24, far: 0x4a1c18, mid: 0x38140f, ground: 0x5a3a2a, groundDark: 0x422a1e, top: 0x6e4a34, accent: 0xc8321e, fog: 0x8a4a2a, amb: [26, 12, 10] },
  snow: { skyTop: 0x2a3a52, skyBot: 0x9ab0c8, far: 0x5a7088, mid: 0x8a9aa8, ground: 0x9ab0c0, groundDark: 0x7a90a4, top: 0xe8f0f6, accent: 0x88b0d0, fog: 0xb8ccd8, amb: [18, 24, 36] },
  castle: { skyTop: 0x14141e, skyBot: 0x3a3040, far: 0x24202c, mid: 0x1a1620, ground: 0x44404a, groundDark: 0x322e38, top: 0x565260, accent: 0x8a1a1a, fog: 0x3a3040, amb: [14, 12, 20] },
  shadow: { skyTop: 0x0a0612, skyBot: 0x241028, far: 0x180c1c, mid: 0x120814, ground: 0x2a2030, groundDark: 0x1c1420, top: 0x3a2c44, accent: 0xc8321e, fog: 0x241028, amb: [10, 6, 16] },
};

// ------------------------------------------------------------
// small builder helpers
// ------------------------------------------------------------
function mkRegion(id) {
  const R = {
    id, name: '', bounds: { x0: -20, x1: 200 }, spawn: { x: 4, y: 2 }, killY: -14,
    solids: [], oneWays: [], hazards: [], props: [], lights: [], spawns: [],
    items: [], chests: [], checkpoints: [], its: [], boss: null, rng: null,
    terrainCv: null, bgFar: [], bgMid: [], music: 'explore', weather: 'clear',
  };
  R.ground = (x0, x1, top) => { R.solids.push({ x: x0, y: top - 26, w: x1 - x0, h: 26 }); };
  R.gap = () => {};
  R.plat = (x, y, w) => { R.oneWays.push({ x, y, w, h: .6 }); };
  R.block = (x, y, w, h) => { R.solids.push({ x, y, w, h }); };
  R.prop = (p, x, y, o = {}) => { R.props.push({ p, x, y, flip: !!o.flip, s: o.s || 1, seed: (R.rng() * 1e6) | 0 }); };
  R.light = (x, y, r, color, inten = .8, flick = .5) => { R.lights.push({ x, y, r, color, inten, flick }); };
  R.mob = (type, x, y, o = {}) => { R.spawns.push({ type, x, y, ...o }); };
  R.coin = (x, y, n = 3) => { for (let i = 0; i < n; i++) R.items.push({ kind: 'coin', x: x + i * .9, y }); };
  R.gem = (x, y) => { R.items.push({ kind: 'gem', x, y }); };
  R.chest = (x, y, data = {}) => { R.chests.push({ x, y, ...data }); };
  R.cp = (x, y, name) => { R.checkpoints.push({ x, y, name }); };
  R.it = (type, x, y, data = {}) => { R.its.push({ type, x, y, ...data }); };
  return R;
}

// scattered ground decor along a ground run
function decorate(R, x0, x1, top, kinds, density = .5) {
  let x = x0 + 2;
  while (x < x1 - 2) {
    if (R.rng() < density) {
      const k = kinds[(R.rng() * kinds.length) | 0];
      R.prop(k, x, top, { flip: R.rng() < .5 });
    }
    x += 2.5 + R.rng() * 4;
  }
}

// ------------------------------------------------------------
// region builders
// ------------------------------------------------------------
function buildVillage() {
  const R = mkRegion('village');
  R.name = 'The Forgotten Village';
  R.rng = mulberry32(101);
  R.music = 'village';
  R.bounds = { x0: -16, x1: 196 };
  R.spawn = { x: 2, y: 1.2 };
  // opening: burnt village street
  R.ground(-16, 40, 0);
  R.prop('houseBurnt', 6, 0); R.prop('houseBurnt', 20, 0, { flip: true }); R.prop('well', 30, 0);
  R.prop('signPost', 5, 0); R.it('sign', 5, 0, { text: 'A/D move · SPACE jump · J attack · K heavy · SHIFT roll · E interact' });
  R.cp(10, 0, 'Ashen Hamlet');
  R.mob('raider', 26, 0, { patrol: 6 });
  R.prop('cart', 34, 0);
  // first gap + climb
  R.ground(44, 62, 0); R.plat(41, 2.2, 3); R.plat(46, 4.2, 3);
  R.mob('raider', 52, 0, { patrol: 5 });
  R.coin(47, 5.4, 3);
  R.ground(66, 96, 1.5);
  decorate(R, 66, 96, 1.5, ['grassTuft', 'bush', 'rock'], .6);
  R.prop('house', 74, 1.5); R.prop('lanternStone', 70, 1.5); R.light(70, 3, 6, 0xffaa55, .7, .3);
  R.it('elder', 80, 1.5);
  R.chest(88, 1.5, { gold: 40 });
  R.mob('archer', 92, 1.5, { patrol: 3 });
  // shrine hill + guardian-less checkpoint
  R.plat(97, 2.6, 3);
  R.ground(100, 118, 4);
  R.prop('shrineCp', 106, 4); R.cp(106, 4, 'Hinomura Wayside Shrine'); R.light(106, 6, 8, 0x88d8e8, .8, .2);
  R.it('cat', 103.5, 4);
  R.prop('torii', 102, 4);
  R.mob('raider', 112, 4, { patrol: 4 });
  // descent to the forge and the gate
  R.ground(122, 150, 1);
  R.prop('forge', 130, 1); R.light(130, 3, 9, 0xff7722, .9, .5); R.it('forge', 130, 1);
  R.prop('stall', 140, 1); R.it('merchant', 140, 1);
  R.prop('banner', 146, 1); R.prop('banner', 150, 1);
  decorate(R, 122, 150, 1, ['grassTuft', 'fence', 'barrel'], .5);
  R.ground(154, 196, 0);
  R.prop('torii', 160, 0); R.prop('sakura', 168, 0); R.prop('sakura', 186, 0, { flip: true });
  R.mob('ninja', 176, 0, { patrol: 8 });
  R.it('gate', 192, 0, { to: 'bamboo', label: 'Bamboo Forest' });
  R.prop('signPost', 188, 0); R.it('sign', 188, 0, { text: 'North: the Bamboo Forest. Ninjas walk there after dark.' });
  return R;
}

function buildBamboo() {
  const R = mkRegion('bamboo');
  R.name = 'The Bamboo Forest';
  R.rng = mulberry32(202);
  R.music = 'bamboo';
  R.weather = 'fog';
  R.bounds = { x0: -10, x1: 220 };
  R.spawn = { x: 0, y: 1 };
  R.ground(-10, 30, 0);
  decorate(R, -10, 30, 0, ['bambooCluster', 'bambooCluster', 'bush', 'grassTuft'], .75);
  R.cp(2, 0, 'Bamboo Gate');
  R.prop('torii', 6, 0); R.light(6, 2, 5, 0xffaa55, .6, .3);
  R.it('kitsune', 24, 0);
  R.it('sign', 8, 0, { text: 'The grove hides a treasure. Look up.' });
  R.mob('ninja', 18, 0, { patrol: 6 });
  R.mob('ninja', 26, 0, { patrol: 5 });
  // climbing section with hidden upper path
  R.ground(34, 52, 0);
  R.plat(36, 2.4, 4); R.plat(42, 4.4, 4); R.plat(36, 6.6, 5); R.plat(44, 8.8, 6);
  R.gem(46, 10); R.chest(47, 9.4, { weapon: 'dual', name: 'Twin Crane Blades' });
  decorate(R, 34, 52, 0, ['bambooCluster', 'rock'], .6);
  R.mob('archer', 40, 0, { patrol: 4 });
  R.ground(56, 78, 2);
  R.prop('bambooCluster', 60, 2); R.prop('bambooCluster', 66, 2, { flip: true });
  R.it('dig', 62, 2, { id: 'bamboo' });
  R.mob('ninja', 64, 2, { patrol: 6 });
  R.plat(54, 1.6, 3); R.plat(79, 1.6, 3);
  R.ground(82, 108, 0);
  R.cp(86, 0, 'Whispering Grove');
  R.prop('lanternStone', 84, 0); R.light(84, 2, 6, 0xffaa55, .7, .3);
  R.prop('trapCage', 96, 0); R.it('cage', 96, 0, { villager: 'hunter' });
  R.mob('ninja', 92, 0, { patrol: 5 }); R.mob('raider', 100, 0, { patrol: 5 });
  R.ground(112, 132, 3);
  R.plat(109, 1.5, 3); R.plat(116, 5.5, 4); R.plat(124, 5.5, 4);
  R.coin(117, 6.6, 4); R.coin(125, 6.6, 4);
  decorate(R, 112, 132, 3, ['bambooCluster', 'bush'], .7);
  R.mob('ninja', 120, 3, { patrol: 8 });
  // optional boss clearing: Old Tusk
  R.ground(136, 168, 1);
  R.boss = { type: 'boarChieftain', x: 152, y: 1, triggerX: 140, arena: [138, 166], name: 'Old Tusk', title: 'Boar Chieftain', optional: true };
  decorate(R, 136, 168, 1, ['bambooCluster', 'deadTree', 'rock'], .5);
  R.ground(172, 220, 0);
  decorate(R, 172, 220, 0, ['bambooCluster', 'grassTuft', 'bush'], .75);
  R.mob('ninja', 180, 0, { patrol: 6 }); R.mob('archer', 196, 0, { patrol: 4 });
  R.plat(170, 1.6, 3);
  R.prop('torii', 204, 0);
  R.it('gate', 214, 0, { to: 'temple', label: 'Crimson Temple' });
  return R;
}

function buildTemple() {
  const R = mkRegion('temple');
  R.name = 'The Crimson Temple';
  R.rng = mulberry32(303);
  R.music = 'temple';
  R.bounds = { x0: -10, x1: 210 };
  R.spawn = { x: 0, y: 1 };
  R.ground(-10, 26, 0);
  R.prop('templeGate', 8, 0);
  R.cp(2, 0, 'Temple Steps');
  R.it('sign', 6, 0, { text: 'The Crimson Temple guards the second seal. Its monks do not parley.' });
  R.mob('samurai', 18, 0, { patrol: 5 });
  R.ground(30, 52, 2);
  R.plat(27, 1.2, 3); R.plat(34, 4, 4); R.plat(42, 6, 4); R.plat(48, 3.4, 4);
  R.hazards.push({ x: 34, y: 2, w: 12, kind: 'spikes' });
  R.prop('spikes', 38, 2); R.prop('spikes', 42, 2);
  decorate(R, 30, 52, 2, ['pillar', 'lanternStone', 'bush'], .45);
  R.light(34, 3.4, 6, 0xff7722, .7, .4); R.prop('torch', 34, 2);
  R.mob('armored', 40, 2, { patrol: 5 });
  R.mob('samurai', 48, 2, { patrol: 4 });
  R.ground(56, 84, 0);
  R.prop('templeHall', 66, 0);
  R.chest(60, 0, { weapon: 'odachi', name: 'Ember Fang Odachi' });
  R.cp(62, 0, 'Inner Court');
  R.it('dig', 65, 0, { id: 'temple' });
  R.mob('samurai', 72, 0, { patrol: 6 }); R.mob('armored', 80, 0, { patrol: 4 });
  R.light(62, 2, 6, 0xff7722, .7, .4); R.prop('torch', 62, 0);
  // spike gauntlet
  R.ground(88, 116, 1);
  R.hazards.push({ x: 92, y: 1, w: 6, kind: 'spikes' }, { x: 104, y: 1, w: 6, kind: 'spikes' });
  R.prop('spikes', 94, 1); R.prop('spikes', 106, 1);
  R.plat(92, 3.4, 4); R.plat(98, 4.6, 4); R.plat(104, 3.4, 4);
  R.coin(99, 5.6, 4);
  R.mob('ninja', 96, 1, { patrol: 4 }); R.mob('archer', 110, 1, { patrol: 4 });
  R.plat(117, 1.8, 3);
  R.ground(120, 148, 3);
  R.prop('pillar', 124, 3); R.prop('pillar', 140, 3);
  R.prop('statueFox', 130, 3); R.light(130, 4.4, 6, 0x88d8e8, .7, .3);
  R.it('elder2', 132, 3);
  R.mob('armored', 126, 3, { patrol: 5 }); R.mob('samurai', 142, 3, { patrol: 5 });
  // boss hall
  R.ground(152, 210, 0);
  R.boss = { type: 'crimsonGuard', x: 180, y: 0, triggerX: 158, arena: [154, 206], name: 'Kurogane', title: 'Crimson Guardian', optional: false };
  R.prop('templeHall', 186, 0);
  R.light(160, 2, 7, 0xff7722, .8, .5); R.prop('torch', 160, 0);
  R.light(200, 2, 7, 0xff7722, .8, .5); R.prop('torch', 200, 0);
  R.it('gate', 206, 0, { to: 'snow', label: 'Frozen Mountains' });
  return R;
}

function buildSnow() {
  const R = mkRegion('snow');
  R.name = 'The Frozen Mountains';
  R.rng = mulberry32(404);
  R.music = 'snow';
  R.weather = 'snow';
  R.bounds = { x0: -10, x1: 220 };
  R.spawn = { x: 0, y: 1 };
  R.ground(-10, 34, 0);
  decorate(R, -10, 34, 0, ['snowPine', 'snowRock', 'snowBush'], .55);
  R.cp(2, 0, 'Snowline Camp');
  R.prop('campfire', 8, 0); R.light(8, 2, 8, 0xff8833, .9, .6);
  R.it('sign', 6, 0, { text: 'Beyond the pass, the Snow Queen sings. Keep your blade warm.' });
  R.mob('wolf', 20, 0, { patrol: 6 }); R.mob('wolf', 28, 0, { patrol: 6 });
  // icy climb
  R.ground(38, 58, 2);
  R.plat(40, 4.4, 4); R.plat(46, 6.6, 4); R.plat(52, 8.8, 4);
  R.chest(53, 9.4, { weapon: 'cursed', name: 'Whisperfang, the Cursed Blade' });
  decorate(R, 38, 58, 2, ['iceTree', 'snowRock', 'iceShard'], .5);
  R.mob('giant', 46, 2, { patrol: 5 });
  R.ground(62, 86, 4);
  R.plat(59, 2.6, 3); R.plat(70, 6.4, 4); R.plat(78, 6.4, 4);
  R.coin(71, 7.4, 4); R.coin(79, 7.4, 4);
  decorate(R, 62, 86, 4, ['snowPine', 'iceShard', 'snowBush'], .5);
  R.mob('wolf', 68, 4, { patrol: 6 }); R.mob('archer', 80, 4, { patrol: 4 });
  R.ground(90, 112, 1);
  R.cp(94, 1, 'Windbreak Shelf');
  R.prop('campfire', 96, 1); R.light(96, 3, 8, 0xff8833, .9, .6);
  R.it('dig', 99, 1, { id: 'snow' });
  R.prop('iceTree', 102, 1); R.prop('snowRock', 108, 1);
  R.mob('giant', 104, 1, { patrol: 5 });
  // crevasse jump
  R.plat(114, 1.4, 3); R.plat(120, 2.4, 3); R.plat(126, 1.4, 3);
  R.gem(121, 3.6);
  R.ground(130, 158, 0);
  decorate(R, 130, 158, 0, ['snowPine', 'iceShard', 'snowRock'], .5);
  R.mob('direwolf', 140, 0, { patrol: 6 }); R.mob('wolf', 150, 0, { patrol: 6 });
  R.boss = { type: 'yukiOnna', x: 176, y: 0, triggerX: 162, arena: [160, 208], name: 'Fubuki', title: 'the Snow Queen', optional: false };
  R.ground(160, 220, 0);
  decorate(R, 160, 220, 0, ['iceTree', 'snowPine', 'iceShard'], .6);
  R.light(176, 3, 9, 0x88c8ff, .8, .3);
  R.prop('iceShard', 168, 0); R.prop('iceShard', 196, 0, { flip: true });
  R.it('gate', 214, 0, { to: 'castle', label: 'Cursed Castle' });
  return R;
}

function buildCastle() {
  const R = mkRegion('castle');
  R.name = 'The Cursed Castle';
  R.rng = mulberry32(505);
  R.music = 'castle';
  R.bounds = { x0: -10, x1: 240 };
  R.spawn = { x: 0, y: 1 };
  R.ground(-10, 30, 0);
  R.prop('castleWall', 10, 0); R.prop('tower', 24, 0);
  R.cp(2, 0, 'Castle Approach');
  R.it('sign', 6, 0, { text: 'The Masked Warrior holds the castle. Traps walk its halls.' });
  R.mob('armored', 16, 0, { patrol: 5 }); R.mob('archer', 26, 0, { patrol: 4 });
  R.prop('castleGate', 30, 0);
  // inner halls with spike traps
  R.ground(34, 66, 2);
  R.hazards.push({ x: 40, y: 2, w: 5, kind: 'spikes' }, { x: 52, y: 2, w: 5, kind: 'spikes' });
  R.prop('spikes', 42, 2); R.prop('spikes', 54, 2);
  R.plat(40, 4.6, 4); R.plat(48, 5.8, 4); R.plat(56, 4.6, 4);
  R.prop('banner', 44, 2); R.prop('banner', 60, 2);
  R.light(44, 3.6, 6, 0xff7722, .7, .4); R.prop('torch', 44, 2);
  R.mob('samurai', 46, 2, { patrol: 5 }); R.mob('ninja', 58, 2, { patrol: 5 });
  R.ground(70, 100, 0);
  R.prop('castleWall', 76, 0); R.prop('castleWall', 92, 0);
  R.chest(84, 0, { weapon: 'fire', name: 'Hinokami, the Fire Sword', secret: true });
  R.it('secret', 84, 0, { reveal: 'fire' });   // hidden compartment behind wall
  R.cp(78, 0, 'Armory Hall');
  R.prop('forge', 78, 0); R.light(78, 2, 8, 0xff7722, .9, .5);
  R.mob('armored', 88, 0, { patrol: 5 }); R.mob('captain', 96, 0, { patrol: 4 });
  R.it('cage', 90, 0, { id: 'cage2' });
  // vertical shaft climb
  R.ground(104, 122, 0);
  R.plat(106, 3, 4); R.plat(112, 6, 4); R.plat(106, 9, 4); R.plat(114, 12, 5);
  R.gem(116, 13.2);
  R.prop('castleWall', 120, 0);
  R.mob('archer', 112, 6, { patrol: 3 });
  R.ground(126, 156, 12);
  R.prop('tower', 132, 12); R.prop('banner', 140, 12);
  R.mob('captain', 138, 12, { patrol: 6 }); R.mob('ninja', 148, 12, { patrol: 5 });
  R.coin(134, 13, 4);
  R.plat(123, 10.6, 3);
  // optional boss: the Wandering Armor (secret room below)
  R.ground(160, 190, 12);
  R.boss = { type: 'wanderingArmor', x: 176, y: 12, triggerX: 164, arena: [162, 188], name: 'Wandering Armor', title: 'the Hollow Captain', optional: true };
  R.prop('castleWall', 168, 12); R.prop('castleWall', 184, 12);
  // throne: masked rival
  R.ground(194, 240, 14);
  R.boss2 = { type: 'maskedRival', x: 218, y: 14, triggerX: 198, arena: [196, 236], name: 'Kagemaru', title: 'the Masked Warrior', optional: false };
  R.prop('keep', 226, 14);
  R.prop('banner', 204, 14); R.prop('banner', 210, 14);
  R.light(204, 15.6, 7, 0xff7722, .8, .5); R.prop('torch', 204, 14);
  R.mob('captain', 208, 14, { patrol: 4 });
  R.plat(191, 12.6, 3);
  R.it('gate', 236, 14, { to: 'shadow', label: 'The Shadow Realm' });
  return R;
}

function buildShadow() {
  const R = mkRegion('shadow');
  R.name = 'The Shadow Realm';
  R.rng = mulberry32(606);
  R.music = 'shadow';
  R.bounds = { x0: -10, x1: 200 };
  R.spawn = { x: 0, y: 1 };
  R.ground(-10, 26, 0);
  decorate(R, -10, 26, 0, ['monolith', 'boneTree', 'shadowCrystal'], .5);
  R.cp(2, 0, 'Veil Threshold');
  R.prop('portal', 8, 0); R.light(8, 2.4, 8, 0x66d9e8, .8, .3);
  R.it('sign', 6, 0, { text: 'The realm remembers every blade it has drunk.' });
  R.mob('shadow', 16, 0, { patrol: 6 }); R.mob('shadow', 22, 0, { patrol: 6 });
  R.ground(30, 56, 2);
  R.plat(32, 4.4, 4); R.plat(40, 6.6, 4); R.plat(48, 4.4, 4);
  R.chest(41, 7.2, { weapon: 'shadow', name: 'Kagekiri, the Shadow Sword' });
  decorate(R, 30, 56, 2, ['monolith', 'shadowCrystal', 'boneTree'], .55);
  R.light(40, 5, 7, 0xc8321e, .7, .4);
  R.mob('shadowBrute', 44, 2, { patrol: 5 });
  R.ground(60, 88, 0);
  R.cp(64, 0, 'Grave of Blades');
  R.prop('boneTree', 66, 0); R.prop('monolith', 70, 0);
  R.mob('shadow', 74, 0, { patrol: 6 }); R.mob('shadowBrute', 82, 0, { patrol: 5 });
  R.plat(89, 1.6, 3);
  R.ground(92, 118, 3);
  R.plat(94, 5.4, 4); R.plat(102, 7.4, 4); R.plat(110, 5.4, 4);
  R.coin(103, 8.4, 4);
  decorate(R, 92, 118, 3, ['monolith', 'shadowCrystal'], .5);
  R.mob('shadow', 100, 3, { patrol: 6 }); R.mob('shadow', 112, 3, { patrol: 6 });
  // final arena
  R.ground(122, 200, 0);
  R.boss = { type: 'shadowLord', x: 162, y: 0, triggerX: 128, arena: [126, 196], name: 'Kagewaru', title: 'the Last Samurai', optional: false, final: true };
  decorate(R, 122, 200, 0, ['monolith', 'boneTree', 'shadowCrystal'], .45);
  R.light(162, 3, 10, 0xc8321e, .8, .4);
  R.prop('monolith', 140, 0); R.prop('monolith', 184, 0, { flip: true });
  return R;
}

// ------------------------------------------------------------
// terrain pre-render + parallax silhouettes
// ------------------------------------------------------------
function renderTerrain(R) {
  const pal = PALETTES[R.id];
  const S = ART_PER_UNIT;
  const w = Math.ceil((R.bounds.x1 - R.bounds.x0) * S);
  const h = Math.ceil(48 * S);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  const rng = mulberry32(R.rng() | 0 ^ 77);
  const topOf = y => (22 - y) * S;   // canvas covers world y in [-26, 22]
  for (const s of R.solids) {
    const x = (s.x - R.bounds.x0) * S, y = topOf(s.y + s.h), sw = s.w * S, sh = s.h * S;
    c.fillStyle = css(pal.ground);
    c.fillRect(x, y, sw, sh);
    // strata
    for (let r = 0; r < sh; r += 5) {
      c.fillStyle = css(rng() < .5 ? pal.groundDark : shadeHex(pal.ground, .9));
      c.globalAlpha = .5;
      c.fillRect(x, y + r, sw, 2 + (rng() * 3 | 0));
      c.globalAlpha = 1;
    }
    // speckles
    for (let i = 0; i < sw * sh / 260; i++) {
      c.fillStyle = css(rng() < .5 ? shadeHex(pal.groundDark, .85) : shadeHex(pal.ground, 1.15));
      c.fillRect(x + rng() * sw, y + 4 + rng() * (sh - 4), 2, 2);
    }
    // top crust
    c.fillStyle = css(pal.top);
    c.fillRect(x, y, sw, 4);
    c.fillStyle = css(shadeHex(pal.top, 1.2));
    c.fillRect(x, y, sw, 1.6);
    // crust edge teeth
    for (let i = 0; i < sw; i += 6) {
      if (rng() < .5) c.fillRect(x + i, y + 4, 3, 2 + (rng() * 3 | 0));
    }
  }
  for (const s of R.oneWays) {
    const x = (s.x - R.bounds.x0) * S, y = topOf(s.y + s.h), sw = s.w * S;
    const wood = R.id === 'snow' ? 0x8a9aa4 : R.id === 'castle' ? 0x565260 : 0x6a543c;
    c.fillStyle = css(wood);
    c.fillRect(x, y, sw, 5);
    c.fillStyle = css(shadeHex(wood, 1.25));
    c.fillRect(x, y, sw, 1.6);
    for (let i = 0; i < sw; i += 10) { c.fillStyle = css(shadeHex(wood, .7)); c.fillRect(x + i, y + 1.6, 2, 3.4); }
  }
  R.terrainCv = cv;
  R.terrainH = h; R.terrainTopWorld = 22;   // world y at canvas top
  // parallax silhouettes
  const peaks = (n, hMin, hMax) => {
    const a = [];
    let x = 0;
    while (x < w) {
      const pw = 90 + rng() * 220;
      a.push({ x, w: pw, h: hMin + rng() * (hMax - hMin) });
      x += pw * .6;
    }
    return a;
  };
  R.bgFar = peaks(0, 60, 150);
  R.bgMid = peaks(0, 30, 90);
}

// ------------------------------------------------------------
// World
// ------------------------------------------------------------
export class World {
  constructor() {
    this.regions = {};
    this.current = null;
    this._built = false;
  }
  build(onProgress) {
    if (this._built) return this;
    const builders = { village: buildVillage, bamboo: buildBamboo, temple: buildTemple, snow: buildSnow, castle: buildCastle, shadow: buildShadow };
    let i = 0;
    for (const id of REGION_IDS) {
      const R = builders[id]();
      renderTerrain(R);
      this.regions[id] = R;
      i++;
      onProgress?.(i / REGION_IDS.length, R.name);
    }
    this.current = this.regions.village;
    this._built = true;
    return this;
  }
  load(id) {
    this.current = this.regions[id];
    return this.current;
  }
  get level() { return this.current; }

  // ---------- drawing ----------
  draw(ctx, gfx, ppos) {
    const R = this.current;
    if (!R) return;
    const pal = PALETTES[R.id];
    const cam = gfx.cam;
    const S = ART_PER_UNIT;
    // sky + parallax
    gfx.bg((c, g) => {
      const W = g.canvas.width, H = g.canvas.height;
      const grad = c.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, css(pal.skyTop));
      grad.addColorStop(1, css(pal.skyBot));
      c.fillStyle = grad;
      c.fillRect(0, 0, W, H);
      // sun/moon glow
      const sx = W * .72, sy = H * .26;
      const rg = c.createRadialGradient(sx, sy, 0, sx, sy, H * .5);
      rg.addColorStop(0, 'rgba(255,240,200,.30)');
      rg.addColorStop(1, 'rgba(255,240,200,0)');
      c.fillStyle = rg;
      c.fillRect(0, 0, W, H);
      this._silhouettes(c, g, R.bgFar, pal.far, .18, H * .62);
      this._silhouettes(c, g, R.bgMid, pal.mid, .38, H * .74);
      if (R.id === 'bamboo') this._bambooWall(c, g, pal);
      if (R.id === 'shadow') this._voidMotes(c, g);
    });
    // terrain slice
    gfx.push(-10000, (c, g) => {
      const ppu = g.pxPerUnit;
      const halfW = g.canvas.width / (2 * ppu), halfH = g.canvas.height / (2 * ppu);
      const srcX = (cam.x - halfW - R.bounds.x0) * S;
      const srcY = (R.terrainTopWorld - (cam.y + halfH)) * S;
      const sw = halfW * 2 * S, sh = halfH * 2 * S;
      c.imageSmoothingEnabled = false;
      c.drawImage(R.terrainCv, srcX, srcY, sw, sh, 0, 0, g.canvas.width, g.canvas.height);
      c.imageSmoothingEnabled = true;
    });
    // hazards
    for (const hz of R.hazards) {
      gfx.push(-5000, (c, g) => {
        if (!g.visible(hz.x + hz.w / 2, hz.y + .5, hz.w)) return;
        const pr = bakeProp('spikes');
        const n = Math.ceil(hz.w / 2);
        for (let i = 0; i < n; i++) {
          const p = g.worldToScreen(hz.x + i * 2 + 1, hz.y);
          const dw = 2 * g.pxPerUnit, dh = (pr.ah / S) * g.pxPerUnit;
          g.blit(c, pr.cv, 0, 0, pr.aw, pr.ah, p.x - dw / 2, p.y - dh, dw, dh, false);
        }
      });
    }
    // props + lights
    const t = gfx.time;
    for (const pr of R.props) {
      gfx.push(-pr.x * .001, (c, g) => {
        if (!g.visible(pr.x, pr.y + 1, 14)) return;
        const pp = bakeProp(pr.p);
        if (!pp) return;
        const f = pp.frames > 1 ? ((t * 8 + pr.seed) | 0) % pp.frames : 0;
        const dw = pp.aw / S * g.pxPerUnit * pr.s, dh = pp.ah / S * g.pxPerUnit * pr.s;
        const sc = g.worldToScreen(pr.x, pr.y);
        const dx = sc.x - dw / 2 + (pr.flip ? dw : 0) * 0;
        if (pr.flip) g.blit(c, pp.cv, f * pp.aw, 0, pp.aw, pp.ah, sc.x - dw / 2, sc.y - dh, dw, dh, true);
        else g.blit(c, pp.cv, f * pp.aw, 0, pp.aw, pp.ah, dx, sc.y - dh, dw, dh, false);
      });
    }
    for (const L of R.lights) {
      gfx.push(-9000, (c, g) => {
        if (!g.visible(L.x, L.y, L.r + 2)) return;
        g.addLight(L.x, L.y, L.r, L.color, L.inten, L.flick);
      });
    }
  }
  _silhouettes(c, g, peaks, color, par, baseY) {
    const cam = g.cam;
    const off = -cam.x * par * g.pxPerUnit * .1;
    c.fillStyle = css(color);
    c.beginPath();
    c.moveTo(-10, g.canvas.height);
    for (const p of peaks) {
      const x = p.x * .5 + off * .1;
      c.lineTo(x, baseY);
      c.lineTo(x + p.w / 2, baseY - p.h);
      c.lineTo(x + p.w, baseY);
    }
    c.lineTo(g.canvas.width + 10, g.canvas.height);
    c.closePath();
    c.fill();
  }
  _bambooWall(c, g, pal) {
    const cam = g.cam;
    c.globalAlpha = .5;
    for (let i = 0; i < 40; i++) {
      const x = ((i * 97 - cam.x * 14) % (g.canvas.width + 60) + g.canvas.width + 60) % (g.canvas.width + 60) - 30;
      const hgt = g.canvas.height * (.4 + (i % 5) * .06);
      c.fillStyle = css(i % 2 ? shadeHex(pal.mid, 1.2) : pal.mid);
      c.fillRect(x, g.canvas.height - hgt, 5, hgt);
      c.fillStyle = css(shadeHex(pal.mid, .8));
      for (let s = 0; s < 5; s++) c.fillRect(x - 1, g.canvas.height - hgt + s * hgt / 5, 7, 2);
    }
    c.globalAlpha = 1;
  }
  _voidMotes(c, g) {
    const t = g.time;
    c.globalAlpha = .6;
    for (let i = 0; i < 26; i++) {
      const x = ((i * 173 + Math.sin(t * .3 + i) * 30) % g.canvas.width);
      const y = ((i * 91 + t * 12) % g.canvas.height);
      c.fillStyle = css(i % 3 ? 0x6a4aaa : 0xc8321e);
      c.fillRect(x, g.canvas.height - y, 2, 2);
    }
    c.globalAlpha = 1;
  }
}