// ============================================================
// data/bestiary.js — enemy archetypes, attacks, bosses
// rig: options passed to the humanoid/wolf/spirit builder
// ============================================================
export const ENEMIES = {};
const E = e => { ENEMIES[e.id] = e; return e; };

// Attack templates:
// type: 'slash' | 'thrust' | 'aoe' | 'ranged' | 'charge' | 'combo' | 'summon-free'
E({
  id: 'raider', name: 'Ashen Raider', jp: '灰の略奪者', tier: 1,
  hp: 46, dmg: 8, speed: 3.4, xp: 22, gold: [6, 18], sight: 26, atkRange: 2.2, radius: .45,
  rig: { build: 'human', skin: 0x8a6a52, armor: 0x4a3a2c, trim: 0x772222, hair: 0x221a12, helmet: null },
  behavior: 'melee', aggression: .6,
  attacks: [
    { id: 'slash1', type: 'slash', windup: .5, active: .18, recover: .55, dmg: 8, range: 2.3, arc: 1.4, sfx: 'swing' },
    { id: 'slash2', type: 'slash', windup: .42, active: .18, recover: .7, dmg: 9, range: 2.3, arc: 1.6, sfx: 'swing' },
  ],
  drops: [{ item: 'iron_ore', chance: .25 }, { item: 'healing_sake', chance: .12 }],
});

E({
  id: 'ronin', name: 'Rōnin Blademaster', jp: '浪人', tier: 2,
  hp: 78, dmg: 12, speed: 3.9, xp: 42, gold: [14, 40], sight: 30, atkRange: 2.6, radius: .45,
  rig: { build: 'human', skin: 0x9a7a5c, armor: 0x2c3a4a, trim: 0xc8a24a, hair: 0x14100c, helmet: 'topknot' },
  behavior: 'duelist', aggression: .7, canParry: true,
  attacks: [
    { id: 'combo3', type: 'combo', windup: .45, active: .5, recover: .6, dmg: 11, range: 2.6, arc: 1.5, hits: 3, sfx: 'swing' },
    { id: 'thrust', type: 'thrust', windup: .55, active: .2, recover: .75, dmg: 15, range: 3.2, arc: .7, sfx: 'swingHeavy' },
  ],
  drops: [{ item: 'iron_ore', chance: .35 }, { item: 'silk', chance: .2 }, { item: 'crane_katana', chance: .06 }],
});

E({
  id: 'ninja', name: 'Shadow of the Bamboo', jp: '忍び', tier: 2,
  hp: 58, dmg: 11, speed: 5.6, xp: 46, gold: [18, 50], sight: 32, atkRange: 2.4, radius: .4,
  rig: { build: 'human', skin: 0x6a5040, armor: 0x18181c, trim: 0x3a3a52, hair: null, helmet: 'hood', scarf: 0x18181c },
  behavior: 'skirmisher', aggression: .85, canTeleport: true,
  attacks: [
    { id: 'flurry', type: 'combo', windup: .35, active: .4, recover: .5, dmg: 9, range: 2.3, arc: 1.4, hits: 3, sfx: 'swing' },
    { id: 'kunai', type: 'ranged', windup: .4, active: .1, recover: .6, dmg: 9, range: 24, projSpeed: 26, sfx: 'throwKnife', projectile: 'kunai' },
    { id: 'smoke', type: 'teleport', windup: .3, active: .1, recover: .3, dmg: 0, range: 30, sfx: 'smokeBomb' },
  ],
  drops: [{ item: 'kunai', chance: .5 }, { item: 'shadow_twinblade', chance: .05 }, { item: 'silk', chance: .25 }],
});

E({
  id: 'skeleton', name: 'Cursed Warrior', jp: '呪われた戦士', tier: 2,
  hp: 92, dmg: 14, speed: 2.9, xp: 50, gold: [10, 30], sight: 24, atkRange: 2.7, radius: .45,
  rig: { build: 'skeleton', bone: 0xcfc4a8, armor: 0x3a2a3a, trim: 0x8844aa, glow: 0x9955ff },
  behavior: 'melee', aggression: .55, undead: true,
  attacks: [
    { id: 'cleave', type: 'slash', windup: .75, active: .22, recover: .8, dmg: 15, range: 2.8, arc: 1.7, sfx: 'swingHeavy' },
    { id: 'twin', type: 'combo', windup: .6, active: .5, recover: .7, dmg: 11, range: 2.7, arc: 1.5, hits: 2, sfx: 'swing' },
  ],
  drops: [{ item: 'ghost_ember', chance: .3 }, { item: 'iron_ore', chance: .3 }],
});

E({
  id: 'wolf', name: 'Ghost-Wolf', jp: '幽狼', tier: 1,
  hp: 40, dmg: 9, speed: 6.2, xp: 26, gold: [2, 8], sight: 30, atkRange: 1.8, radius: .5,
  rig: { build: 'wolf', fur: 0x8a8f96, mane: 0xc8ccd2, glow: 0x66ccff },
  behavior: 'beast', aggression: .9, pack: true,
  attacks: [
    { id: 'bite', type: 'slash', windup: .32, active: .15, recover: .45, dmg: 9, range: 1.9, arc: 1.2, sfx: 'swing' },
    { id: 'lunge', type: 'charge', windup: .5, active: .5, recover: .8, dmg: 13, range: 12, chargeSpeed: 13, sfx: 'roll' },
  ],
  drops: [],
});

E({
  id: 'yuki_onna', name: 'Yuki-onna', jp: '雪女', tier: 3,
  hp: 88, dmg: 13, speed: 3.6, xp: 64, gold: [20, 60], sight: 30, atkRange: 18, radius: .45,
  rig: { build: 'spirit', robe: 0xdfeaf5, trim: 0x9fc8e8, skin: 0xe8eef5, glow: 0x88ccff, longHair: true },
  behavior: 'caster', aggression: .6, float: true,
  attacks: [
    { id: 'shards', type: 'ranged', windup: .6, active: .15, recover: .7, dmg: 12, range: 22, projSpeed: 17, sfx: 'iceShot', projectile: 'ice', count: 3, spread: .35 },
    { id: 'nova', type: 'aoe', windup: 1.1, active: .3, recover: 1.0, dmg: 16, range: 5.5, sfx: 'iceShot' },
    { id: 'slice', type: 'slash', windup: .4, active: .2, recover: .5, dmg: 11, range: 2.2, arc: 1.5, sfx: 'swing' },
  ],
  drops: [{ item: 'ghost_ember', chance: .4 }, { item: 'frostbrand', chance: .05 }, { item: 'frost_silk', chance: .06 }],
});

E({
  id: 'kitsune', name: 'Kitsune Spirit', jp: '狐の妖', tier: 2,
  hp: 62, dmg: 10, speed: 4.4, xp: 48, gold: [10, 35], sight: 28, atkRange: 16, radius: .4,
  rig: { build: 'spirit', robe: 0xe8622a, trim: 0xffb347, skin: 0xf5e6d0, glow: 0xff8844, foxEars: true },
  behavior: 'caster', aggression: .65, float: true, canTeleport: true,
  attacks: [
    { id: 'foxfire', type: 'ranged', windup: .5, active: .15, recover: .6, dmg: 10, range: 20, projSpeed: 15, sfx: 'spiritOrb', projectile: 'foxfire', count: 2, spread: .3 },
    { id: 'blinkslash', type: 'slash', windup: .3, active: .18, recover: .5, dmg: 12, range: 2.2, arc: 1.6, sfx: 'swing' },
  ],
  drops: [{ item: 'ghost_ember', chance: .35 }, { item: 'spirit_incense', chance: .2 }],
});

E({
  id: 'oni', name: 'Rogue Oni', jp: '鬼', tier: 3,
  hp: 210, dmg: 22, speed: 3.1, xp: 120, gold: [60, 140], sight: 26, atkRange: 3.4, radius: .85,
  rig: { build: 'oni', skin: 0x9c2c20, horn: 0xe8d8b0, armor: 0x2a2018, trim: 0xd4a94e },
  behavior: 'brute', aggression: .75,
  attacks: [
    { id: 'smash', type: 'aoe', windup: .9, active: .25, recover: .9, dmg: 24, range: 4.2, arc: 2.4, sfx: 'swingHeavy' },
    { id: 'sweep', type: 'slash', windup: .7, active: .25, recover: .8, dmg: 20, range: 3.6, arc: 2.6, sfx: 'swingHeavy' },
    { id: 'charge', type: 'charge', windup: .8, active: .7, recover: 1.0, dmg: 18, range: 16, chargeSpeed: 9, sfx: 'gateRumble' },
  ],
  drops: [{ item: 'iron_ore', chance: .8 }, { item: 'oni_kanabo', chance: .12 }, { item: 'oni_hide', chance: .04 }],
});

E({
  id: 'golem', name: 'Corrupted Guardian', jp: '侵された守護者', tier: 3,
  hp: 160, dmg: 17, speed: 2.2, xp: 85, gold: [30, 70], sight: 20, atkRange: 3.0, radius: .8,
  rig: { build: 'golem', stone: 0x5a5f52, glow: 0x55ffaa, moss: 0x3a5230 },
  behavior: 'brute', aggression: .5,
  attacks: [
    { id: 'pound', type: 'aoe', windup: 1.0, active: .3, recover: 1.0, dmg: 19, range: 3.6, arc: 2.0, sfx: 'swingHeavy' },
    { id: 'swipe', type: 'slash', windup: .8, active: .25, recover: .9, dmg: 15, range: 3.0, arc: 2.2, sfx: 'swingHeavy' },
  ],
  armor: .25, // flat damage reduction
  drops: [{ item: 'iron_ore', chance: .9 }, { item: 'guardians_reach', chance: .05 }],
});

// ---------------- BOSSES ----------------
export const BOSSES = {};
const B = b => { BOSSES[b.id] = b; return b; };

B({
  id: 'kagami', name: 'Kagami-hime', jp: '鏡姫', title: 'The Weeping Shrine',
  hp: 460, dmg: 14, speed: 4.6, xp: 420, gold: [220, 320], radius: .5,
  region: 'shrine', level: 6,
  rig: { build: 'spirit', robe: 0xf0ead8, trim: 0xc8321e, skin: 0xe8e0d0, glow: 0x66d9e8, longHair: true, shrineMaiden: true },
  intro: {
    lines: [
      { who: 'Kagami-hime', text: 'Another nameless soul climbs my stairs... Do you shine, or do you rust?' },
      { who: 'You', text: 'I was told this shrine weeps. I came to learn why.' },
      { who: 'Kagami-hime', text: 'Then learn this — ' },
    ],
    roar: true,
  },
  phases: [
    {
      hp: 1.0, moves: ['mirrorFan', 'veilSlash', 'summonShards'],
      attackDefs: [
        { id: 'mirrorFan', type: 'ranged', windup: .8, active: .2, recover: .9, dmg: 12, range: 26, projSpeed: 16, sfx: 'spiritOrb', projectile: 'mirror', count: 7, spread: 1.1 },
        { id: 'veilSlash', type: 'combo', windup: .5, active: .55, recover: .6, dmg: 13, range: 3.0, arc: 1.7, hits: 3, sfx: 'swing' },
        { id: 'summonShards', type: 'ranged', windup: 1.15, active: .4, recover: 1.35, dmg: 9, range: 28, projSpeed: 12, sfx: 'spiritOrb', projectile: 'mirror', count: 5, spread: 2.4 },
      ],
    },
    {
      hp: .5, moves: ['mirrorFan', 'veilSlash', 'teleSlash', 'mirrorStorm'],
      attackDefs: [
        { id: 'teleSlash', type: 'teleportSlash', windup: .55, active: .3, recover: .7, dmg: 17, range: 30, sfx: 'iai' },
        { id: 'mirrorStorm', type: 'barrage', windup: .9, active: 1.6, recover: .8, dmg: 10, range: 30, projSpeed: 14, sfx: 'spiritOrb', projectile: 'mirror', rate: .18 },
      ],
      speedMult: 1.25, dmgMult: 1.2,
      line: 'The mirror shows me you broken. Let us see if it lies!',
    },
  ],
  rewards: { xp: 420, gold: 280, items: ['tear_of_moon'], skillPoints: 1 },
  deathLine: 'At last... the reflection rests. Take her tears, nameless one.',
});

B({
  id: 'ganrin', name: 'Ganrin', jp: '岩丸', title: 'The Oni Lord of the Deep',
  hp: 720, dmg: 20, speed: 3.6, xp: 850, gold: [400, 600], radius: 1.0,
  region: 'cave', level: 10,
  rig: { build: 'oni', skin: 0x7c1f16, horn: 0xf0e0b8, armor: 0x1a1410, trim: 0xd4a94e, scale: 2.1, fire: 0xff5522 },
  intro: {
    lines: [
      { who: 'Ganrin', text: 'The little light that crawls into my dark. You carry a dead shogun\'s seal... or you smell like one.' },
      { who: 'You', text: 'I carry my own name. And I will take what the empire lost.' },
      { who: 'Ganrin', text: 'HA! Then bleed, and the mountain will remember your color!' },
    ],
    roar: true,
  },
  phases: [
    {
      hp: 1.0, moves: ['cleaverSmash', 'onslaught', 'quake'],
      attackDefs: [
        { id: 'cleaverSmash', type: 'aoe', windup: .85, active: .3, recover: .85, dmg: 24, range: 5.0, arc: 2.2, sfx: 'swingHeavy' },
        { id: 'onslaught', type: 'charge', windup: .7, active: 1.0, recover: .9, dmg: 20, range: 26, chargeSpeed: 12, sfx: 'gateRumble' },
        { id: 'quake', type: 'quake', windup: 1.0, active: .4, recover: 1.1, dmg: 18, range: 9, sfx: 'thunder' },
      ],
    },
    {
      hp: .55, moves: ['flameCleaver', 'onslaught', 'quake', 'meteorRain'],
      attackDefs: [
        { id: 'flameCleaver', type: 'aoeFlame', windup: .75, active: .35, recover: .8, dmg: 26, range: 5.4, arc: 2.4, sfx: 'fireWhoosh' },
        { id: 'meteorRain', type: 'barrage', windup: .8, active: 1.8, recover: .7, dmg: 14, range: 30, projSpeed: 0, sfx: 'fireWhoosh', projectile: 'meteor', rate: .3, aoe: 2.6 },
      ],
      speedMult: 1.15, dmgMult: 1.25, fire: true,
      line: 'MY MOUNTAIN BURNS WITH ME!',
    },
  ],
  rewards: { xp: 850, gold: 520, items: ['oni_seal', 'ganrins_cleaver'], skillPoints: 1 },
  deathLine: 'The deep... accepts you. Take my seal, little light. End this empire\'s long night.',
});

B({
  id: 'fubuki', name: 'Fubuki', jp: '吹雪', title: 'Queen of the Snow Storm',
  hp: 520, dmg: 15, speed: 4.8, xp: 600, gold: [260, 380], radius: .5,
  region: 'snow', level: 12, optional: true,
  rig: { build: 'spirit', robe: 0xeaf4ff, trim: 0x6fa8d8, skin: 0xdfe8f0, glow: 0x88ccff, longHair: true, crown: true },
  intro: {
    lines: [
      { who: 'Fubuki', text: 'The hunters whisper my name when the wind howls. Tonight the wind wears your shape.' },
      { who: 'You', text: 'Then let it howl. I climb mountains for a living.' },
      { who: 'Fubuki', text: 'Good. The cold keeps only what is worthy.' },
    ],
    roar: false,
  },
  phases: [
    {
      hp: 1.0, moves: ['iceLances', 'blizzard', 'frostStep'],
      attackDefs: [
        { id: 'iceLances', type: 'ranged', windup: .6, active: .2, recover: .7, dmg: 13, range: 28, projSpeed: 20, sfx: 'iceShot', projectile: 'ice', count: 5, spread: .8 },
        { id: 'blizzard', type: 'blizzard', windup: 1.3, active: 2.6, recover: .9, dmg: 7, range: 40, sfx: 'windGust' },
        { id: 'frostStep', type: 'teleportSlash', windup: .45, active: .3, recover: .6, dmg: 15, range: 24, sfx: 'iceShot' },
      ],
    },
    {
      hp: .5, moves: ['iceLances', 'blizzard', 'frostNova', 'frostStep'],
      attackDefs: [
        { id: 'frostNova', type: 'aoe', windup: .9, active: .3, recover: .9, dmg: 20, range: 7, sfx: 'iceShot' },
      ],
      speedMult: 1.3, dmgMult: 1.15,
      line: 'Winter does not negotiate!',
    },
  ],
  rewards: { xp: 600, gold: 320, items: ['frost_silk', 'frostbrand'], skillPoints: 1 },
  deathLine: '...The storm bows to a warmer heart. Wear my silk, climber.',
});

B({
  id: 'shogun', name: 'Kagemori', jp: '影盛', title: 'The Forgotten Shogun',
  hp: 1100, dmg: 20, speed: 5.0, xp: 2000, gold: [900, 1200], radius: .55,
  region: 'castle', level: 15, final: true,
  rig: { build: 'human', skin: 0xb8a898, armor: 0x14100e, trim: 0xd4a94e, helmet: 'kabuto', hair: null, aura: 0x9933ff, scale: 1.25 },
  intro: {
    lines: [
      { who: 'Kagemori', text: 'Three hundred years I have sat upon this chair of ash, waiting for someone foolish enough to arrive.' },
      { who: 'Kagemori', text: 'You carry the shards. You carry the seal. You carry... a name? How quaint. Names are what empires are made of — and unmade of.' },
      { who: 'You', text: 'The empire fell by your hand. The land has been dying ever since. I am here to finish what the shards started.' },
      { who: 'Kagemori', text: 'Then rise, ronin. Show me the century has not grown soft.' },
    ],
    roar: false,
  },
  phases: [
    {
      hp: 1.0, moves: ['duelist', 'thousandCuts', 'shadowStep'],
      attackDefs: [
        { id: 'duelist', type: 'combo', windup: .45, active: .6, recover: .55, dmg: 16, range: 3.2, arc: 1.6, hits: 4, sfx: 'swing' },
        { id: 'thousandCuts', type: 'combo', windup: .7, active: 1.0, recover: .8, dmg: 13, range: 3.4, arc: 2.4, hits: 6, sfx: 'swingHeavy' },
        { id: 'shadowStep', type: 'teleportSlash', windup: .4, active: .3, recover: .5, dmg: 18, range: 30, sfx: 'iai' },
      ],
    },
    {
      hp: .66, moves: ['duelist', 'demonWave', 'shadowStep', 'soulDrain'],
      attackDefs: [
        { id: 'demonWave', type: 'quake', windup: .8, active: .5, recover: .8, dmg: 17, range: 14, sfx: 'spiritOrb' },
        { id: 'soulDrain', type: 'ranged', windup: .9, active: .3, recover: .9, dmg: 14, range: 26, projSpeed: 13, sfx: 'spiritOrb', projectile: 'soul', count: 9, spread: 1.6 },
      ],
      speedMult: 1.15, dmgMult: 1.15, auraIntensity: 1,
      line: 'The Black Sun stirs. I will wear your name like a trophy.',
    },
    {
      hp: .33, moves: ['duelist', 'thousandCuts', 'demonWave', 'eclipse'],
      attackDefs: [
        { id: 'eclipse', type: 'barrage', windup: 1.0, active: 2.0, recover: .8, dmg: 12, range: 30, projSpeed: 18, sfx: 'spiritOrb', projectile: 'soul', rate: .12 },
      ],
      speedMult: 1.35, dmgMult: 1.3, auraIntensity: 2,
      line: 'THIS IS THE LAST DUEL OF TWO EMPIRES!',
    },
  ],
  rewards: { xp: 2000, gold: 1000, items: ['dawnbreaker'], skillPoints: 2 },
  deathLine: 'So... the empire ends as it began — in silence, and in cherry blossoms. Remember my name, and forget it.',
});

export function enemyScale(difficulty) {
  return { story: { hp: .7, dmg: .6 }, normal: { hp: 1, dmg: 1 }, nightmare: { hp: 1.5, dmg: 1.6 } }[difficulty] || { hp: 1, dmg: 1 };
}