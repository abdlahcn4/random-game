import { installGlobals } from './stubs.mjs';
installGlobals();
let fails = 0;
const ok = (cond, label, extra='') => { if (!cond) { fails++; console.log('FAIL:', label, extra); } };

// ---------- data ----------
const items = await import('../../src/data/items.js');
const skills = await import('../../src/data/skills.js');
const bestiary = await import('../../src/data/bestiary.js');
const quests = await import('../../src/data/quests.js');
const actor = await import('../../src/actor.js');

const { ITEMS, weaponDamage, armorDef, upgradeCost, RARITY_COLOR } = items;
ok(Object.keys(ITEMS).length > 30, 'item count', Object.keys(ITEMS).length);
const weaponTypes = new Set();
for (const it of Object.values(ITEMS)) {
  ok(it.id && it.name && it.kind, 'item fields', it.id);
  ok(RARITY_COLOR[it.rarity] !== undefined || !it.rarity, 'rarity color', it.id + ' ' + it.rarity);
  if (it.kind === 'weapon') {
    weaponTypes.add(it.type);
    ok(typeof it.dmg === 'number' && it.dmg > 0, 'weapon dmg', it.id);
    ok(typeof it.speed === 'number' && it.speed > 0, 'weapon speed', it.id);
    ok(typeof it.reach === 'number', 'weapon reach', it.id);
    ok(Number.isFinite(weaponDamage(it, 0)) && Number.isFinite(weaponDamage(it, 3)), 'weaponDamage', it.id);
  }
  if (it.kind === 'armor') {
    ok(['helm','body','cloak','charm'].includes(it.slot), 'armor slot', it.id);
    ok(Number.isFinite(armorDef(it, 0)), 'armorDef', it.id);
  }
  if (it.kind === 'consumable') ok(['heal','elixir','spirit','kunai'].includes(it.use), 'consumable use', it.id + ' ' + it.use);
}
const uc = upgradeCost(1, 'rare');
ok(uc && uc.gold > 0 && typeof uc.ore === 'number', 'upgradeCost shape');
ok(actor.WEAPON_MOVES, 'WEAPON_MOVES exported');
for (const t of weaponTypes) ok(actor.WEAPON_MOVES[t], 'moves for weapon type', t);
ok(ITEMS.ghost_ember, 'ghost_ember exists');

// skills
const { SKILLS, SKILL_MAP, ARTS } = skills;
ok(Object.keys(SKILL_MAP).length === SKILLS.length, 'skill map size');
for (const s of SKILLS) {
  ok(['blade','shadow','spirit'].includes(s.branch), 'skill branch', s.id);
  for (const r of (s.requires || [])) ok(SKILL_MAP[r], 'skill requires exists', s.id + '->' + r);
}
for (const a of Object.values(ARTS)) if (a.skill) ok(SKILL_MAP[a.skill], 'art skill gate', a.id + '->' + a.skill);

// bestiary
const { ENEMIES, BOSSES, enemyScale } = bestiary;
const ATTACK_TYPES = new Set(['slash','thrust','aoe','ranged','charge','combo','teleport','teleportSlash','barrage','quake','aoeFlame','blizzard']);
const BUILDS = new Set(['human','skeleton','oni','spirit','wolf','golem']);
for (const [id, e] of Object.entries(ENEMIES)) {
  ok(BUILDS.has(e.rig?.build ?? e.rig), 'enemy rig build', id);
  for (const a of (e.attacks || [])) ok(ATTACK_TYPES.has(a.type), 'enemy attack type', id + ' ' + (a.id || a.type));
  ok(typeof e.hp === 'number' && e.hp > 0, 'enemy hp', id);
  ok(Array.isArray(e.gold) && e.gold.length === 2, 'enemy gold range', id);
  for (const d of (e.drops || [])) ok(ITEMS[d.item], 'enemy drop item', id + ' ' + d.item);
  ok(typeof e.xp === 'number', 'enemy xp', id);
  ok(['melee','duelist','skirmisher','beast','caster','brute'].includes(e.behavior), 'enemy behavior', id + ' ' + e.behavior);
}
for (const [id, b] of Object.entries(BOSSES)) {
  ok(b.intro && b.intro.lines && b.intro.lines.length, 'boss intro', id);
  ok(BUILDS.has(b.rig?.build ?? b.rig), 'boss rig build', id);
  let lastHp = 1.01;
  const cumIds = new Set();
  for (const p of b.phases) {
    ok(p.hp < lastHp, 'boss phase hp descending', id);
    lastHp = p.hp;
    for (const ad of (p.attackDefs || [])) {
      ok(ATTACK_TYPES.has(ad.type), 'boss attack type', id + ' ' + ad.id + ' ' + ad.type);
      cumIds.add(ad.id);
    }
    for (const m of (p.moves || [])) ok(cumIds.has(m), 'boss move defined (cumulative)', id + ' ' + m);
  }
  for (const r of (b.rewards?.items || [])) ok(ITEMS[r], 'boss reward item', id + ' ' + r);
  ok(b.rewards?.xp > 0 && b.rewards?.gold > 0, 'boss rewards xp/gold', id);
  ok(b.deathLine, 'boss deathLine', id);
}
for (const d of ['story','normal','hard','nightmare']) { const s = enemyScale(d); ok(s && typeof s.hp === 'number', 'enemyScale', d); }

// quests / dialogue
const { CHAPTERS, SIDE_QUESTS, LORE_SHARDS, ACHIEVEMENTS, NPC_DEFS, DIALOGUE } = quests;
const npcIds = Object.keys(NPC_DEFS);
for (const id of npcIds) ok(DIALOGUE[id], 'dialogue exists for npc', id);
const stepIds = [];
for (const ch of CHAPTERS) for (const s of ch.steps) { stepIds.push(s.id); ok(s.text && s.type && s.target, 'chapter step fields', s.id + ' ' + JSON.stringify(s)); }
ok(new Set(stepIds).size === stepIds.length, 'unique step ids');
ok(Array.isArray(SIDE_QUESTS) && SIDE_QUESTS.length >= 5, 'side quests array');
for (const q of SIDE_QUESTS) for (const s of q.steps) ok(s.id && s.text && s.type && s.target, 'side step fields', q.id + ' ' + s.id);
for (const l of LORE_SHARDS) ok(l.id && l.title && l.text, 'lore shard', l.id);
ok(new Set(ACHIEVEMENTS.map(a => a.id)).size === ACHIEVEMENTS.length, 'unique achievements');
for (const a of ACHIEVEMENTS) ok(a.icon && a.name && a.desc, 'achievement fields', a.id);

const ctxSamples = [
  { chapter: 0, step: null, flags: {}, talked: {}, sideActive: () => false, sideStep: () => null },
  { chapter: 3, step: 'c3s4', flags: { hunterFreed: true, embersteelGiven: false }, talked: { hunter_chief: 1 }, sideActive: () => false, sideStep: () => null },
  { chapter: 3, step: 'c3s2', flags: { hunterFreed: true }, talked: {}, sideActive: id => id === 'sq_crates', sideStep: id => (id === 'sq_crates' ? 'sqc2' : null) },
  { chapter: 5, step: 'c5s6', flags: { hunterFreed: true, embersteelGiven: true, shardTaken: true }, talked: {}, sideActive: () => true, sideStep: () => 'done' },
];
for (const [npc, tree] of Object.entries(DIALOGUE)) {
  ok(typeof tree.pick === 'function', 'dialogue pick fn', npc);
  ok(tree.nodes && Object.keys(tree.nodes).length, 'dialogue has nodes', npc);
  const returnsDefault = ctxSamples.some(c => { try { return tree.pick(c) === 'default'; } catch { return false; } }); if (returnsDefault) ok('default' in tree.nodes, 'has default node', npc);
  for (const ctx of ctxSamples) {
    let b;
    try { b = tree.pick(ctx); } catch (e) { fails++; console.log('FAIL: pick throws', npc, e.message); continue; }
    ok(typeof b === 'string' && tree.nodes[b], 'pick returns valid node', npc + ' -> ' + b);
  }
  for (const [nk, lines] of Object.entries(tree.nodes)) {
    ok(Array.isArray(lines) && lines.length, 'node lines array', npc + '.' + nk);
    for (const ln of lines) ok(ln && typeof ln.text === 'string' && ln.text.length, 'line text', npc + '.' + nk);
  }
}
console.log(fails === 0 ? 'DATA: all pass' : `DATA: ${fails} failures`);

// ---------- 2D actors ----------
let rFails = 0;
const { SpriteActor, WEAPONS_2D } = actor;
const { bakePlayer, CHARS, PROPS, getProp } = await import('../../src/sprites.js');
for (const id of Object.keys(CHARS)) {
  for (const opts of [{}, { scale: 1.4 }, { aura: 0x88ccff, glowEyes: true }]) {
    try {
      const set = bakePlayer(id, CHARS[id] ? CHARS[id].pal : {}, opts.scale || 1);
      ok(set && set.baked, 'bake', id);
      const r = new SpriteActor(set, 1, 2, { yaw: .5, build: CHARS[id].painter === 'quad' ? 'wolf' : 'human', ...opts });
      ok(r.root && r.bones && r.move, 'actor api', id);
      ok(r.move.swim !== undefined, 'actor.move.swim', id, String(r.move.swim));
      for (const track of ['slashDown','slashSide','thrust','smash','spin','overhead','roll','hit','stagger','bow','cast','block','jump','swim','death']) r.play(track, .3);
      for (const sp of ['block','combat']) r.setSpecial(sp);
      r.clearSpecial();
      for (let i = 0; i < 5; i++) r.update(.016, i * .016);
      ok(typeof r.isAnimating() === 'boolean', 'isAnimating', id);
      r.isAttack(); r.attackProgress();
      r.setWeapon({ type: 'katana' }, 'R');
      ok(r.bladeTip, 'bladeTip', id);
      r.startDissolve(.5);
      ok(r.updateDissolve(.1) === true, 'dissolve running', id);
      r.updateDissolve(1);
      ok(r.updateDissolve(.1) === false, 'dissolve done', id);
    } catch (e) { rFails++; console.log('FAIL: actor', id, JSON.stringify(opts), '->', e.message, (e.stack||'').split('\n')[1] || ''); }
  }
}
for (const t2 of Object.keys(WEAPONS_2D)) ok(WEAPONS_2D[t2], 'weapon visual', t2);
// prop bakery smoke
for (const name of Object.keys(PROPS)) {
  try { const pr = getProp(name); ok(pr && pr.cv, 'prop bakes', name); }
  catch (e) { rFails++; console.log('FAIL: prop', name, e.message); }
}
console.log(rFails === 0 ? 'RIGS: all pass' : `RIGS: ${rFails} failures`);

// ---------- world ----------
const { World, REGIONS, DUNGEON } = await import('../../src/world.js');
const t0 = Date.now();
const world = new World();
await world.build((p, l) => { if (Math.random() < .02) console.log('  build', Math.round(p*100)+'%', l); });
console.log('WORLD built in', Date.now() - t0, 'ms');
ok(world.colliders.length > 50, 'colliders', world.colliders.length);
ok(world.interactables.length > 30, 'interactables', world.interactables.length);
ok(world.enemySpawns.length > 10, 'enemySpawns', world.enemySpawns.length);
ok(world.npcSpawns.length >= npcIds.length - 4, 'npcSpawns', world.npcSpawns.length, 'npcs:' + npcIds.length);
ok(world.shrines.length > 0, 'shrines');
ok(world.lights.length > 0, 'lights', world.lights.length);
for (const l of world.lights) ok(typeof l.x === 'number' && typeof l.z === 'number', 'light entry');
let bad = 0;
for (let i = 0; i < 300; i++) {
  const x = (Math.random() - .5) * 800, z = (Math.random() - .5) * 800;
  const h = world.heightAt(x, z), g = world.groundAt(x, z);
  if (!isFinite(h) || !isFinite(g)) bad++;
  world.regionAt(x, z); world.inWater(x, z); world.inDungeon(x, z);
}
ok(bad === 0, 'heightAt finite', bad);
ok(world.nearestInteractable(0, 148, 30), 'nearestInteractable near spawn');
for (const s of world.enemySpawns) ok(ENEMIES[s.enemy] || BOSSES[s.enemy], 'spawn enemy id', s.enemy);
for (const s of world.npcSpawns) ok(NPC_DEFS[s.id], 'spawn npc id', s.id);
const need = ['shrine_village','forge','merchant_akemi','trial_ground','portal_sanctuary','cave_entrance','castle_gate','mirror_shard_altar','oni_seal_altar','boss_kagami','boss_fubuki','boss_shogun','trapped_hunter','merchant_crate'];
const have = new Set(world.interactables.map(i => i.id));
for (const n of need) ok(have.has(n), 'interactable present', n);
for (let i = 0; i < 8; i++) ok(have.has('grave_lantern_' + i), 'lantern', i);
for (let i = 1; i <= 3; i++) ok(have.has('mochi' + i), 'mochi', i);
for (const s of ['sakura','bamboo','shrine','snow','cave','castle']) ok(have.has('scroll_' + s), 'scroll', s);
for (let i = 1; i <= 8; i++) ok(have.has('lore' + i), 'lore stone', i);
// every loot table references real items
for (const it of world.interactables) {
  if (it.loot?.items) for (const lid of it.loot.items) ok(ITEMS[lid], 'chest loot item', it.id + ' ' + lid);
  if (it.type === 'pickup' && it.data?.item) ok(ITEMS[it.data.item], 'pickup item', it.id);
}
try { world.renderMinimap(96); } catch (e) { fails++; console.log('FAIL renderMinimap', e.message); }
for (let i = 0; i < 10; i++) world.update(.016, i * .016);
console.log(fails === 0 && rFails === 0 ? 'ALL PART1 PASS' : `PART1 TOTAL FAILS: ${fails + rFails}`);
process.exit(fails + rFails ? 1 : 0);
