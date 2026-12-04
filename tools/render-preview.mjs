// ============================================================
// render-preview.mjs — dev tool: renders real PNG frames of the
// 2D game headlessly using @napi-rs/canvas. Not part of the game.
// Usage: node tools/render-preview.mjs [outdir]
// ============================================================
import { createCanvas } from '@napi-rs/canvas';
import { installGlobals } from './smoke/stubs.mjs';
import fs from 'fs';
import path from 'path';

const OUT = process.argv[2] || '/tmp/shots';
fs.mkdirSync(OUT, { recursive: true });

// ---- globals: real canvases everywhere ----
const { document: docStub, win } = installGlobals();
const realCreate = () => {
  const c = createCanvas(8, 8);
  Object.defineProperty(c, 'style', { value: {}, configurable: true });
  return c;
};
const gameCanvas = realCreate();
gameCanvas.width = 1280; gameCanvas.height = 720;
gameCanvas.addEventListener = () => {};
gameCanvas.removeEventListener = () => {};

const elCache = new Map();
globalThis.document = {
  ...docStub,
  createElement: (tag) => (tag === 'canvas' ? realCreate() : docStub.createElement(tag)),
  createElementNS: (ns, tag) => (tag === 'canvas' ? realCreate() : docStub.createElementNS(ns, tag)),
  getElementById: (id) => {
    if (id === 'game-canvas') return gameCanvas;
    if (!elCache.has(id)) elCache.set(id, docStub.getElementById(id));
    return elCache.get(id);
  },
};
win.innerWidth = 1280; win.innerHeight = 720; win.devicePixelRatio = 1;

const R = '../src/';
const { Game } = await import(R + 'game.js');
const { Enemy } = await import(R + 'enemies.js');

const sleep = ms => new Promise(r => setTimeout(r, ms));

// The Game constructor owns gfx/audio/input/fx/ui/world/weather — boot it
// with the real init() and drive frames manually (no internal rAF loop).
globalThis.requestAnimationFrame = () => 0;   // suppress the internal loop
const game = new Game(gameCanvas);
await game.init();
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16);

let now = 0;
function frames(n, drive) {
  for (let i = 0; i < n; i++) {
    now += 16.7;
    try { drive?.(i); } catch (e) { console.log('drive err:', e.message); }
    try { game._frame(.0167, now); } catch (e) { console.log('frame err:', e.message, (e.stack||'').split('\n')[1]); }
    game.input.endFrame();
  }
}
function shot(name) {
  const buf = gameCanvas.encodeSync('png');
  fs.writeFileSync(path.join(OUT, name + '.png'), buf);
  console.log('shot:', name, buf.length, 'bytes');
}

// ---- boot into the world ----
game.startNewGame({ name: 'Kaito', origin: 'swordsmith', appearance: { gender: 'male', hairStyle: 'topknot', face: 'scar', armorColor: 0x2c3a4a, trimColor: 0xc8321e, cloakColor: 0x5a1810 } });
await sleep(1300);
const pl = game.player;
if (!pl) { console.log('FAIL: no player'); process.exit(1); }

function goTo(x, z, settleFrames = 40) {
  pl.pos.set(x, 0, z);
  pl.vel.set(0, 0, 0);
  game._updateRegion(true);
  game.gfx.cam.snapTo(x, z);
  frames(settleFrames);
}

// 1. village, morning
game.weather.timeOfDay = .3;
game.weather.setWeather('clear', true);
goTo(2, 150, 90);
shot('01-village-morning');

// 2. village, dusk with lanterns
game.weather.timeOfDay = .76;
frames(30);
shot('02-village-dusk');

// 3. night village — fireflies + lantern pools
game.weather.timeOfDay = .92;
frames(30);
shot('03-village-night');

// 4. sakura fields, day, petals
game.weather.timeOfDay = .42;
game.weather.setWeather('clear', true);
goTo(-130, 40, 60);
frames(60);
shot('04-sakura-fields');

// 5. bamboo grove
goTo(180, 60, 60);
shot('05-bamboo');

// 6. storm + rain at the weeping shrine
game.weather.setWeather('storm', true);
game.weather.timeOfDay = .55;
goTo(-215, -60, 60);
frames(50);
shot('06-shrine-storm');

// 7. snow mountain pass
game.weather.setWeather('snow', true);
game.weather.timeOfDay = .5;
goTo(240, -235, 60);
frames(40);
shot('07-snow-pass');

// 8. castle approach at dusk — stand just south of the curtain wall
game.weather.setWeather('clear', true);
game.weather.timeOfDay = .72;
goTo(0, -214, 60);
pl.yaw = Math.PI; // face south→north? face the gate (north = -z)
pl.rig.root.rotation.y = Math.PI;
frames(30);
shot('08-castle-approach');

// 9. combat: raiders + sword trail + particles
goTo(0, 120, 30);
const foes = [];
for (let i = 0; i < 3; i++) {
  const e = new Enemy(game, 'raider', -4 + i * 4, 114, { r: 4 });
  e.state = 'chase'; e.alertT = 999;
  game.enemies.push(e);
  foes.push(e);
}
frames(20);
// swing
pl.yaw = 0; pl.rig.root.rotation.y = 0;
pl.tryLightAttack();
frames(6);
shot('09-combat-swing');
frames(10);
shot('10-combat-impact');

// 11. boss: kagami at her altar-ish spot in the castle
game.enemies.length = 0;
goTo(0, -293, 40);
const boss = new Enemy(game, 'kagami', 0, -306, { r: 6 });
boss.state = 'chase'; boss.alertT = 999;
game.enemies.push(boss);
pl.yaw = 0; pl.rig.root.rotation.y = 0;
game.weather.timeOfDay = .85;
frames(30);
shot('11-boss-kagami');

// 12. sanctuary dungeon
goTo(3000, 3010, 40);
game.enemies.length = 0;
frames(20);
shot('12-sanctuary');

// 13. Emberdeep cave dungeon with ganrin
goTo(3600, 3610, 40);
const gan = new Enemy(game, 'ganrin', 3600, 3600, { r: 6 });
gan.state = 'chase'; gan.alertT = 999;
game.enemies.push(gan);
frames(25);
shot('13-emberdeep-ganrin');

// prop census (sanity: castle walls etc.)
{
  const counts = {};
  for (const p of game.world.props) counts[p.kind] = (counts[p.kind] || 0) + 1;
  console.log('PROP CENSUS:', JSON.stringify(counts));
}

// 14. menu backdrop
game.enemies.length = 0;
pl.pos.set(2, 0, 150);
game.setState('menu');
game.weather.timeOfDay = .74;
frames(50);
shot('14-menu-dusk');

console.log('DONE — shots in', OUT);
process.exit(0);