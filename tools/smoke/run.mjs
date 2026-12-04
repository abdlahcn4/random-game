// ============================================================
// run.mjs — headless smoke test: boots the real game, walks the
// full story path (village → bamboo boss → regions → shadow
// lord → victory), exercises combat/save/load, renders PNGs.
// Usage: node tools/smoke/run.mjs
// ============================================================
import { installGlobals, makeCanvas } from './stubs.mjs';

const { gameCanvas } = installGlobals();
const sleep = ms => new Promise(r => setTimeout(r, ms));

let passed = 0, failed = 0;
function ok(cond, label) {
  if (cond) { passed++; console.log('  ✓ ' + label); }
  else { failed++; console.error('  ✗ FAIL: ' + label); }
}

const { Game } = await import('../../src/game.js');
const { WEAPONS } = await import('../../src/data/defs.js');

console.log('== boot ==');
const game = new Game(gameCanvas);
await game.init();
ok(game.state === 'menu', 'boots to menu');
ok(game.world.regions.village, 'all regions built');

console.log('== new game ==');
game.startNewGame({
  name: 'Testron', origin: 'swordsmith', gender: 'male', hairStyle: 'topknot',
  face: 'scar', armorColor: 0x2c3a4a, trimColor: 0xc8321e, cloakColor: 0x5a1810, skin: 0xc99a6a,
});
ok(game.state === 'cinematic', 'intro cinematic plays');
let guard = 0;
while (game.ui._dlg && guard++ < 30) game.ui._dlgNext();
ok(game.state === 'play', 'intro closes into play');
const p = game.player;
ok(p && p.hp === p.maxHp, 'player spawned with full hp');
ok(Math.abs(p.pos.x - 2) < .01, 'player at village spawn');

const step = (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) game.frame(dt); };
const press = code => { game.input.pressed.add(code); };
const hold = (code, on) => { if (on) game.input.keys.add(code); else game.input.keys.delete(code); };

console.log('== movement ==');
const x0 = p.pos.x;
hold('KeyD', true);
step(120);
ok(p.pos.x > x0 + 3, 'walks right (A/D)');
hold('KeyD', false);
const yBefore = p.pos.y;
press('Space');
step(6);
ok(p.pos.y > yBefore + .3 || !p.actor.grounded, 'jump lifts off');
step(50);
ok(p.actor.grounded, 'lands again');
// double jump
press('Space'); step(10);
const yMid = p.pos.y;
press('Space'); step(6);
ok(p.pos.y > yMid - .1 && p.actor.jumpsUsed === 2, 'double jump fires');
step(60);

console.log('== combat ==');
// teleport to first raider and fight
p.pos.set(23, 0.2);
game.gfx.cam.snapTo(p.pos.x, p.pos.y + 2);
step(30);
const raider = game.enemies.find(e => e.type === 'raider' && e.alive);
ok(!!raider, 'raider exists');
if (raider) {
  raider.pos.set(24.6, 0);
  raider.staggerT = 3;   // freeze for a deterministic hit check
  const hp0 = raider.hp;
  press('KeyJ');
  step(24);
  ok(raider.hp < hp0 || !raider.alive, 'light attack damages enemy (J)');
  // heavy
  if (raider.alive) {
    press('KeyK');
    step(40);
    ok(raider.hp < hp0, 'heavy attack damages (K)');
  }
  // kill it
  let g2 = 0;
  while (raider.alive && g2++ < 40) {
    p.pos.set(raider.pos.x - 1, raider.pos.y);
    raider.pos.y = p.pos.y;
    press('KeyJ');
    step(22);
  }
  ok(!raider.alive, 'raider can be killed');
  ok(game.stats.kills >= 1, 'kill counted');
  ok(p.xp > 0, 'xp awarded');
}
// player takes damage
p.pos.set(30, 0);
p.hp = p.maxHp;
const foe = game.spawnEnemy('samurai', 31, 0, {});
foe.alert = true;
let dmgTaken = false;
for (let i = 0; i < 400 && !dmgTaken; i++) { p.pos.set(30.2, 0); game.frame(1 / 60); if (p.hp < p.maxHp) dmgTaken = true; }
ok(dmgTaken, 'enemy attacks hurt the player');
ok(p.actor.state === 'hit' || p.hp < p.maxHp, 'hit state registered');

console.log('== roll / block / special ==');
p.hp = p.maxHp;
game.input.pressed.add('ShiftLeft');
step(4);
ok(p.actor.rollT > 0 || p.actor.state === 'roll', 'roll fires (SHIFT)');
step(30);
game.input.keys.add('KeyQ');
step(4);
ok(p.actor.blocking, 'block raises (Q)');
game.input.keys.delete('KeyQ');
step(4);
p.spirit = 100;
press('KeyL');
step(10);
ok(p.spirit < 100, 'special consumes spirit (L)');
step(40);

console.log('== checkpoint + quest ==');
p.pos.set(106, 4.2);
step(10);
ok(game._cps.size >= 1, 'checkpoint activated');
ok(game._lastCheckpoint && game._lastCheckpoint.region === 'village', 'checkpoint stored');
// kill quest step
const q = game.quests;
console.log('   quest chapter', q.chapter, 'step', q.currentStep?.id);

console.log('== gate to bamboo ==');
p.pos.set(191, 0.5);
step(6);
ok(game._interactAction !== null, 'gate interaction offered');
game._interactAction();
await sleep(1500);
ok(game._regionId === 'bamboo', 'traveled to bamboo forest');
ok(game.enemies.some(e => e.type === 'ninja'), 'bamboo ninjas spawned');
step(60);

console.log('== save / load ==');
game.quickSave(true);
const { loadGame } = await import('../../src/save.js');
const save = loadGame(0);
ok(save && save.player && save.player.level === p.level, 'save round-trip (level)');
ok(save.region === 'bamboo', 'save round-trip (region)');

console.log('== boss: Old Tusk ==');
p.pos.set(141, 1.5);
game.gfx.cam.snapTo(p.pos.x, p.pos.y + 2);
step(10);
ok(game._bossFight === 'boarChieftain', 'boss trigger fires');
await sleep(900);
guard = 0;
while (game.ui._dlg && guard++ < 30) game.ui._dlgNext();
await sleep(50);
ok(game.state === 'play', 'boss intro closes');
const boss = game.enemies.find(e => e.isBoss);
ok(!!boss, 'boss enemy spawned');
if (boss) {
  ok(boss.hp === boss.maxHp, 'boss full hp bar');
  boss.hp = Math.round(boss.maxHp * .4);
  step(80); // phase transition
  ok(boss.phase >= 1, 'boss phase shift at 40% hp');
  let g3 = 0;
  while (boss.alive && g3++ < 120) {
    p.pos.set(boss.pos.x - 1.1, boss.pos.y);
    p.hp = p.maxHp;
    boss.hp = Math.max(1, boss.hp - 4);
    press('KeyJ');
    step(20);
  }
  ok(!boss.alive, 'boss can be slain');
  ok(game._bosses.has('boarChieftain'), 'boss marked defeated');
  ok(game.stats.bosses >= 1, 'boss stat counted');
}
step(60);

console.log('== all regions render ==');
for (const rid of ['temple', 'snow', 'castle', 'shadow', 'village']) {
  game.gotoRegion(rid);
  await sleep(1500);
  step(90);
  ok(game._regionId === rid, 'region ' + rid + ' loads and renders');
}

console.log('== shadow lord + victory ==');
game.gotoRegion('shadow');
await sleep(1500);
game._bosses.delete('shadowLord');
p.pos.set(130, 0.5);
game.gfx.cam.snapTo(p.pos.x, p.pos.y + 2);
step(10);
ok(game._bossFight === 'shadowLord', 'final boss triggers');
await sleep(900);
guard = 0;
while (game.ui._dlg && guard++ < 30) game.ui._dlgNext();
await sleep(50);
const lord = game.enemies.find(e => e.type === 'shadowLord');
ok(!!lord, 'Kagewaru spawned');
if (lord) {
  let g4 = 0;
  while (lord.alive && g4++ < 200) {
    p.pos.set(lord.pos.x - 1.2, lord.pos.y);
    p.hp = p.maxHp;
    lord.hp = Math.max(1, lord.hp - 6);
    press('KeyJ');
    step(20);
  }
  ok(!lord.alive, 'final boss slain');
}
guard = 0;
while (game.ui._dlg && guard++ < 30) game.ui._dlgNext();
await sleep(100);
ok(game.state === 'victory', 'victory screen reached');

console.log('== game over path ==');
game.quitToMenu();
game.startNewGame({ name: 'Doomed', origin: 'temple' });
guard = 0;
while (game.ui._dlg && guard++ < 30) game.ui._dlgNext();
const p2 = game.player;
p2.takeHitRaw(9999, 1, 'test');
ok(p2.dead, 'lethal damage kills player');
await sleep(1800);
ok(game.state === 'dead', 'game over screen');
game.respawnAtCheckpoint();
await sleep(1200);
ok(game.state === 'play' && !game.player.dead, 'respawn at checkpoint works');

console.log('== render preview PNGs ==');
import { writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/claws-shots', { recursive: true });
async function shot(name) {
  game.frame(1 / 60);
  writeFileSync('/tmp/claws-shots/' + name + '.png', gameCanvas.encodeSync('png'));
}
game.quitToMenu();
game.startNewGame({ name: 'Shot', origin: 'swordsmith' });
guard = 0;
while (game.ui._dlg && guard++ < 30) game.ui._dlgNext();
game.player.pos.set(8, 0.2);
game.gfx.cam.snapTo(8, 3);
step(30);
await shot('01-village-street');
game.player.pos.set(106, 4.2);
game.gfx.cam.snapTo(106, 6);
game.player.actor.vel.y = 4;
step(20);
await shot('02-village-shrine');
game.gotoRegion('bamboo');
await sleep(1500);
game.player.pos.set(40, 5);
game.gfx.cam.snapTo(40, 7);
step(40);
await shot('03-bamboo');
game.gotoRegion('temple');
await sleep(1500);
game.player.pos.set(95, 2);
game.gfx.cam.snapTo(95, 4);
step(40);
await shot('04-temple-spikes');
game.gotoRegion('snow');
await sleep(1500);
game.player.pos.set(70, 5);
game.gfx.cam.snapTo(70, 7);
step(40);
await shot('05-snow');
game.gotoRegion('castle');
await sleep(1500);
game.player.pos.set(110, 7);
game.gfx.cam.snapTo(110, 9);
step(40);
await shot('06-castle');
game.gotoRegion('shadow');
await sleep(1500);
game.player.pos.set(140, 0.5);
game.gfx.cam.snapTo(140, 3);
game.player.actor.noGravity = false;
step(30);
// force night + fog for mood
game.weather.timeOfDay = .85;
game.weather.setWeather('fog', true);
step(30);
await shot('07-shadow-night');
console.log('   wrote 7 PNGs to /tmp/claws-shots');

console.log('');
console.log(failed === 0 ? `ALL PASS (${passed})` : `FAILURES: ${failed} / passed ${passed}`);
process.exit(failed === 0 ? 0 : 1);