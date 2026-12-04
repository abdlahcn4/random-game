import { installGlobals } from './stubs.mjs';
installGlobals();
const THREE = await import('../../vendor/three.module.js');
const R = '../../src/';
let fails = 0;
const ok = (c, l, e='') => { if (!c) { fails++; console.log('FAIL:', l, e); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function autoStub(name = 'stub') {
  const fn = function () { return autoStub(name); };
  return new Proxy(fn, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'then') return undefined;
      if (!t.__p) t.__p = {};
      if (!(k in t.__p)) t.__p[k] = autoStub(name + '.' + String(k));
      return t.__p[k];
    },
    set(t, k, v) { if (!t.__p) t.__p = {}; t.__p[k] = v; return true; },
    apply() { return autoStub(name + '()'); }
  });
}

const { Game } = await import(R + 'game.js');
const { World } = await import(R + 'world.js');
const { Weather } = await import(R + 'weather.js');
const { FX, ProjectilePool, SwordTrail } = await import(R + 'effects.js');
const { Player } = await import(R + 'player.js');
const { Enemy } = await import(R + 'enemies.js');
const { NPC } = await import(R + 'npcs.js');
const { UI } = await import(R + 'ui.js');
const { Input } = await import(R + 'input.js');
const { AudioSys } = await import(R + 'audio.js');
const { ENEMIES, BOSSES } = await import(R + 'data/bestiary.js');
const { NPC_DEFS } = await import(R + 'data/quests.js');
const { ITEMS } = await import(R + 'data/items.js');

// ---------- S1 boot ----------
console.log('S1 boot…');
const game = new Game(document.getElementById('game-canvas'));
game.scene = new THREE.Scene();
game.camera = new THREE.PerspectiveCamera(62, 16/9, .1, 1100);
game.renderer = autoStub('renderer');
game.audio = new AudioSys();
game.input = new Input(game.canvas);
game.fx = new FX(game.scene, document.getElementById('app'), game.camera);
game.projectiles = new ProjectilePool(game.scene, game.fx);
game.projectiles.onHit = (p, t) => game._projectileHit(p, t);
game.trail = new SwordTrail(game.scene, 0xbfe8ff);
game.ui = new UI(game);
game.world = new World(game.scene);
await game.world.build(() => {});
game.weather = new Weather(game.scene, game.camera, game.renderer);
ok(game.ui && game.world && game.weather, 'S1 subsystems');

let now = 0;
function frames(n, drive) {
  for (let i = 0; i < n; i++) {
    now += 16.7;
    try { drive?.(i); } catch (e) { fails++; console.log('FAIL drive:', e.message); }
    try { game._frame(.0167, now); } catch (e) { fails++; console.log('FAIL frame:', e.message, '\n', (e.stack||'').split('\n')[1]); return false; }
    game.input.endFrame();
  }
  return true;
}

// menu frames
game.setState('menu');
ok(frames(60), 'S1 menu frames');

// ---------- S2 new game ----------
console.log('S2 startNewGame…');
game.startNewGame({ name: 'Kaito', origin: 'swordsmith', appearance: { gender: 'male', hairStyle: 'topknot', face: 'scar' } });
await sleep(1200); // startNewGame body runs in a fade setTimeout
ok(game.player, 'S2 player created');
ok(game.state === 'playing', 'S2 state playing', game.state);
ok(game.npcs.length >= 5, 'S2 npcs spawned', game.npcs.length);
console.log('S2 active enemies at start:', game.enemies.length);
const p0 = game.player.pos.clone();
ok(frames(30), 'S2 settle frames');

// ---------- S3 movement ----------
console.log('S3 movement…');
const inp = game.input;
inp.keys.KeyW = true; inp.keys.ShiftLeft = true;
ok(frames(120, i => { inp.mouse.dx = .01 * Math.sin(i * .1); }), 'S3 sprint frames');
ok(game.player.pos.distanceTo(p0) > 8, 'S3 moved', game.player.pos.distanceTo(p0).toFixed(1));
inp.keys.KeyW = false; inp.keys.ShiftLeft = false;
inp.pressed.Space = true; frames(4); // jump
inp.pressed.KeyF = true; frames(6); // roll
ok(frames(30), 'S3 air/roll frames');

// ---------- S4 combat vs raiders ----------
console.log('S4 combat…');
const pl = game.player;
const e1 = new Enemy(game, 'raider', pl.pos.x + 2.2, pl.pos.z);
game.enemies.push(e1);
let atks = 0;
for (let s = 0; s < 24; s++) {
  frames(10, i => {
    pl.hp = pl.maxHp; // keep the test subject alive
    e1.pos.set(pl.pos.x + 1.6, pl.pos.y, pl.pos.z);
    pl.yaw = Math.atan2(e1.pos.x - pl.pos.x, e1.pos.z - pl.pos.z); // face the raider
    if (i % 3 === 0) { pl.tryLightAttack(); atks++; }
    if (i % 7 === 0) pl.tryHeavyAttack();
    if (i % 11 === 0) { inp.pressed.KeyQ = true; } // parry/block
  });
  if (!e1.alive) break;
}
ok(atks > 5, 'S4 attacks issued', atks);
ok(e1.hp < e1.maxHp || !e1.alive, 'S4 raider took damage', e1.hp + '/' + e1.maxHp);
if (e1.alive) { e1.takeDamage({ amount: 9999, fromPos: pl.pos, dir: { x: 0, z: 1 } }); frames(180); }
ok(!e1.alive, 'S4 raider died');
ok(game.quests.stats.kills >= 1, 'S4 kill counted', game.quests.stats.kills);

// ---------- S5 every enemy type ----------
console.log('S5 enemy roster…');
for (const id of Object.keys(ENEMIES)) {
  const ex = pl.pos.x + 4, ez = pl.pos.z + 4;
  const e = new Enemy(game, id, ex, ez, { hpMult: 30 });
  game.enemies.push(e);
  const alive = frames(100, () => { pl.hp = pl.maxHp; e.pos.x += (Math.random()-.5)*.05; });
  if (!alive) { ok(false, 'S5 frames crashed for ' + id); continue; }
  ok(e.state !== 'error', 'S5 ran ' + id, e.state);
  for (let k = 0; k < 3 && !e.dead && game.enemies.includes(e); k++) {
    e.takeDamage({ amount: 1e9, fromPos: pl.pos, dir: { x: 1, z: 0 } });
    frames(120);
  }
  ok(e.dead || !game.enemies.includes(e), 'S5 removed after death: ' + id);
}
ok(game.enemies.every(e => e.alive !== false || e.dying), 'S5 cleanup sane');

// ---------- S6 bosses ----------
console.log('S6 bosses…');
for (const id of ['kagami', 'ganrin', 'fubuki']) {
  const b = new Enemy(game, id, pl.pos.x + 8, pl.pos.z + 8);
  game.enemies.push(b);
  ok(frames(60, () => { pl.hp = pl.maxHp; }), 'S6 boss idle ' + id);
  // force phase transitions
  const phases = BOSSES[id].phases.length;
  const settle = (n = 240) => { let g = 0; while ((b.phaseTransition > 0 || b.dying) && g++ < n) frames(1); };
  for (let ph = 1; ph < phases; ph++) {
    const target = BOSSES[id].phases[ph].hp * b.maxHp + 1;
    let guard = 0;
    while (b.hp > target && guard++ < 200) {
      if (b.phaseTransition <= 0) b.takeDamage({ amount: b.maxHp * .07, fromPos: pl.pos, dir: { x: 1, z: 0 }, stagger: false });
      frames(1);
    }
    settle();
    ok(b.phaseIdx >= ph, 'S6 phase reached ' + id + ' p' + ph, 'phaseIdx=' + b.phaseIdx + ' hp=' + b.hp);
    ok(frames(60, () => { pl.hp = pl.maxHp; }), 'S6 phase combat ' + id + ' p' + ph);
  }
  settle();
  b.takeDamage({ amount: 1e9, fromPos: pl.pos, dir: { x: 1, z: 0 } });
  ok(frames(300), 'S6 boss death sequence ' + id);
  settle();
  ok(game.bossesDefeated.includes(id), 'S6 boss recorded ' + id, JSON.stringify(game.bossesDefeated));
  ok(!game.enemies.includes(b) || b.dead, 'S6 boss removed ' + id);
}
ok(Number.isFinite(game.player.gold) && (game.player.gold > 0 || game.quests.stats.goldEarned > 0), 'S6 rewards given', 'gold=' + game.player.gold);

// ---------- S7 NPCs + dialogue ----------
console.log('S7 npcs…');
for (const id of Object.keys(NPC_DEFS)) {
  const n = new NPC(game, id, pl.pos.x + 3, pl.pos.z - 3, 1);
  game.npcs.push(n);
}
ok(frames(60), 'S7 npc frames');
for (const id of Object.keys(NPC_DEFS)) {
  try {
    game.ui.startNPCDialogue(id);
    ok(game.ui.dialogueOpen, 'S7 dialogue open ' + id);
    let guard = 0;
    while (game.ui.dialogueOpen && guard++ < 60) {
      if (game.ui._dlg && game.ui._dlg.choices) game.ui.dialogueChoice(0);
      else game.ui._dlgAdvance();
    }
    ok(!game.ui.dialogueOpen, 'S7 dialogue closed ' + id);
  } catch (e) { fails++; console.log('FAIL S7 dialogue', id, e.message); }
}
game.ui.startCustom({ name: 'T', portrait: 'T', lines: ['a', 'b'], choices: [{ text: 'x', do: () => {} }], onChoice: (i, c) => { c.do(); game.ui._endDialogue(); }, onEnd: () => {} });
frames(2);
let g2 = 0;
while (game.ui.dialogueOpen && g2++ < 60) {
  if (game.ui._dlg && game.ui._dlg.choices) game.ui.dialogueChoice(0);
  else game.ui._dlgAdvance();
}
ok(!game.ui.dialogueOpen, 'S7 custom dialogue closes');

// ---------- S8 weather ----------
console.log('S8 weather…');
for (const w of ['clear', 'rain', 'storm', 'snow', 'fog', 'wind']) {
  try {
    game.weather.setWeather(w, true);
    frames(40, () => { pl.hp = pl.maxHp; });
  } catch (e) { fails++; console.log('FAIL S8', w, e.message); }
}
for (const t of [.02, .25, .5, .75, .95]) { game.weather.timeOfDay = t; frames(20); }
try { game.weather.onThunder?.(); } catch (e) { fails++; console.log('FAIL S8 thunder', e.message); }
game.weather.setWeather('clear', true);

// ---------- S9 FX + projectiles ----------
console.log('S9 fx…');
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const fp = pl.pos;
try {
  game.fx.spawnBurst(V(fp.x, fp.y+1, fp.z), { count: 10, color: 0xff0000, speed: 3 });
  game.fx.spawnGlow(fp.x, fp.y+1, fp.z, 0x00ff00, .3, .5, -2);
  game.fx.swordHit(V(fp.x+1, fp.y+1, fp.z), { crit: true });
  game.fx.parryFlash(V(fp.x, fp.y+1, fp.z));
  game.fx.smokePuff(V(fp.x, fp.y+1, fp.z), 6, 0x444444);
  game.fx.ectoplasm(V(fp.x, fp.y+1, fp.z), 0x88ffcc);
  game.fx.sakuraBurst(V(fp.x, fp.y+1, fp.z), 12);
  game.fx.emberColumn(V(fp.x, fp.y+1, fp.z), 3);
  game.fx.damageNumber(V(fp.x, fp.y+1.5, fp.z), '42', 'crit');
  game.fx.damageNumber(V(fp.x, fp.y+1.5, fp.z), 'heal', 'heal');
  game.fx.rings.spawn(V(fp.x, fp.y, fp.z), { color: 0xffffff, maxR: 3, dur: .5, y: 0 });
  game.fx.shake(.4, .3); game.fx.hitStop(.1, .05); game.fx.setTimeScale(.5, .2);
  frames(30);
  game.fx.setTimeScale(1, .01);
} catch (e) { fails++; console.log('FAIL S9 fx', e.message); }
try {
  const enemy = new Enemy(game, 'raider', fp.x + 10, fp.z);
  game.enemies.push(enemy);
  game.projectiles.fire({ pos: V(fp.x, fp.y+1, fp.z), dir: V(1, 0, 0), speed: 20, color: 0xffcc00, kind: 'kunai', dmg: 25, radius: .5, life: 2, owner: pl, fromPlayer: true });
  frames(60, () => { pl.hp = pl.maxHp; });
  console.log('S9 projectile ok, enemy hp', enemy.hp + '/' + enemy.maxHp);
  enemy.takeDamage({ amount: 1e9, fromPos: pl.pos, dir: { x: 1, z: 0 } }); frames(200);
} catch (e) { fails++; console.log('FAIL S9 projectile', e.message); }

// ---------- S10 UI screens ----------
console.log('S10 ui…');
const ui = game.ui;
try {
  ui.openInventory(); frames(2); ui.hideScreen('inventory');
  ui.openSkills(); frames(2); ui.hideScreen('skills');
  for (const tab of ['quests', 'lore', 'bestiary', 'achievements']) { ui.openJournal(tab); frames(2); }
  ui.hideScreen('journal');
  ui.toggleMap(); frames(2); ui.hideScreen('map');
  ui.openShop('merchant', { stock: ['healing_sake', 'iron_ore', 'crane_katana'], gold: 500 }); frames(2); ui.hideScreen('shop');
  ui.openShop('forge'); frames(2); ui.hideScreen('shop');
  ui.updateHud(); ui.updateAbilityRow(); ui.updateWeaponRow(); ui.updateQuestTracker();
  ui.setInteract('Press E — Rest'); ui.setInteract(null);
  ui.toast('Test', 'body', 'loot'); ui.hint('hint <b>html</b>'); ui.subtitle('Name', 'line of dialogue');
  ui.damageFlash(); ui.levelUpFlare(5); ui.regionCard({ name: 'Test Region', jp: '試験', sub: 'sub' });
  const fakeBoss = { def: { name: 'Test Boss', title: 'the Tester', phases: [{}, {}] }, hp: 80, maxHp: 100, phaseIdx: 1 };
  ui.showBossBar(fakeBoss); ui.updateBossBar(fakeBoss); ui.updateBossBar(); ui.hideBossBar();
  ui.setLoading(true, .5, 'x'); ui.setLoading(false);
  ui.fps('60 fps');
  ui.confirm('T?', 'text', () => {}); frames(2); ui.hideScreen('confirm');
  ui.openCreation(); frames(2); ui.hideScreen('create');
  console.log('S10 ui ok');
} catch (e) { fails++; console.log('FAIL S10 ui', e.message, (e.stack||'').split('\n')[1]); }

// ---------- S11 interactables sweep ----------
console.log('S11 interact…');
game.player.pos.set(game.world.spawnPoint.x, game.world.groundAt(game.world.spawnPoint.x, game.world.spawnPoint.z), game.world.spawnPoint.z);
const seen = new Set();
for (const it of [...game.world.interactables]) {
  if (seen.has(it.type)) continue;
  seen.add(it.type);
  try {
    game.player.pos.set(it.x + 1, game.world.groundAt(it.x + 1, it.z), it.z);
    pl.hp = pl.maxHp;
    game._handleInteract(it);
    // run cinematics/dialogues to completion
    let guard = 0;
    while ((game.state === 'cinematic' || game.ui.dialogueOpen) && guard++ < 60) {
      if (game.ui.dialogueOpen) game.ui._dlgAdvance();
      inp.pressed.Space = true; inp.pressed.KeyE = true;
      frames(4, () => { pl.hp = pl.maxHp; });
    }
    if (game.state === 'dead') { game.respawn(); frames(5); }
    ok(game.state === 'playing' || game.state === 'ending' || game.state === 'cinematic', 'S11 state after ' + it.type, game.state);
    if (game.state === 'ending') { game.endingContinue?.(); frames(5); }
  } catch (e) { fails++; console.log('FAIL S11', it.id, it.type, e.message, (e.stack||'').split('\n')[1]); }
}
console.log('S11 types swept:', [...seen].join(','));

// ---------- S12 save/load ----------
console.log('S12 save…');
try {
  pl.addGold(123); pl.addXp(500);
  game.saveGame('auto');
  const lvl = pl.level, name = pl.name, chapter = game.quests.chapter, savedGold = pl.gold;
  pl.addGold(777); // mutate — continue must restore the saved value
  game.continueGame();
  await sleep(1200); // continueGame body runs in a fade setTimeout
  ok(game.player, 'S12 player restored');
  ok(game.player.name === name && game.player.level === lvl, 'S12 identity', game.player?.name + ' ' + game.player?.level);
  ok(game.player.gold === savedGold, 'S12 gold restored', game.player?.gold + ' vs ' + savedGold);
  ok(game.quests.chapter === chapter, 'S12 chapter', game.quests.chapter);
  frames(60);
} catch (e) { fails++; console.log('FAIL S12', e.message, (e.stack||'').split('\n')[1]); }

console.log(fails === 0 ? 'ALL PART2 PASS' : `PART2 FAILS: ${fails}`);
process.exit(fails ? 1 : 0);
