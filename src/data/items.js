// ============================================================
// data/items.js — weapons, armor, charms, consumables, materials
// ============================================================
export const ITEMS = {};
export function def(item) { ITEMS[item.id] = item; return item; }

const W = (id, name, jp, type, rarity, dmg, speed, reach, stam, value, desc, extra = {}) =>
  def({ id, name, jp, kind: 'weapon', type, rarity, dmg, speed, reach, stam, value, desc, upgradeable: true, ...extra });

// ---------------- WEAPONS ----------------
W('worn_katana', 'Worn Katana', '傷んだ刀', 'katana', 'common', 12, 1.0, 2.5, 10, 40,
  'A chipped family blade, wrapped in faded cloth. It has seen better centuries.');
W('crane_katana', "Crane's Wing Katana", '鶴の翼', 'katana', 'uncommon', 17, 1.05, 2.5, 10, 220,
  'Light and balanced, forged by the mountain smiths of the north wind.');
W('willow_katana', 'Iron Willow Katana', '鉄の柳', 'katana', 'uncommon', 20, 0.98, 2.6, 11, 380,
  'Flexible as a willow branch, stubborn as iron. Village guardsmen favor it.');
W('moonlight_katana', 'Moonlit Katana', '月光丸', 'katana', 'rare', 26, 1.06, 2.6, 10, 900,
  'The hamon ripples like moonlight on still water. Cuts deeper at night.');
W('ashen_phoenix', 'Ashen Phoenix', '灰の不死鳥', 'katana', 'legendary', 34, 1.04, 2.7, 10, 0,
  'Reforged from your broken blade in ember-steel. It remembers every strike it has taken.');
W('dawnbreaker', 'Dawnbreaker', '暁の切割', 'katana', 'legendary', 44, 1.08, 2.7, 9, 0,
  'The legendary blade of the first Shogun. Daylight seems to gather along its edge.');

W('twin_cicadas', 'Twin Cicadas', 'せみの双刃', 'dual', 'uncommon', 9, 1.45, 2.1, 7, 300,
  'Paired blades that sing through the air. Fast hands win duels.');
W('shadow_twinblade', 'Shadow Twinblades', '影の双刃', 'dual', 'rare', 14, 1.5, 2.1, 7, 850,
  'Ninja-forged. They leave afterimages when you spin.');
W('fox_fangs', "Kitsune's Fangs", '狐の牙', 'dual', 'legendary', 19, 1.55, 2.2, 6, 0,
  'Foxfire flickers between the edges. Strikes can ignite the spirit.');

W('hunters_spear', "Hunter's Spear", '猟人の槍', 'spear', 'common', 15, 0.92, 3.6, 11, 120,
  'Long reach, honest steel. Keep them off you.');
W('snowpine_spear', 'Snowpine Spear', '雪松の槍', 'spear', 'rare', 24, 0.95, 3.8, 12, 780,
  'Carved from a mountain pine struck by lightning. Cold to the touch.');
W('guardians_reach', "Guardian's Reach", '守護の長槍', 'spear', 'legendary', 32, 0.9, 4.1, 12, 0,
  'The spear of the temple guard who never fell. It still stands for them.');

W('iron_serpent', 'Iron Serpent', '鉄蛇', 'odachi', 'uncommon', 30, 0.66, 3.2, 18, 700,
  'A greatsword that coils around guards and shatters them.');
W('ganrins_cleaver', "Ganrin's Cleaver", '岩丸の大切刀', 'odachi', 'legendary', 46, 0.64, 3.3, 20, 0,
  'The oni lord\'s blade. Each impact shakes the earth itself.');
W('frostbrand', 'Frostbrand', '氷銘の刀', 'odachi', 'rare', 30, 0.7, 3.2, 17, 950,
  'A glacier-blue odachi from the snow queen\'s forge. Chills what it cuts.');

W('oni_kanabo', "Oni's Kanabo", '鬼の金砕棒', 'club', 'rare', 38, 0.6, 2.8, 22, 900,
  'Studded iron club. Armor is a suggestion.');

W('fists', 'Bare Hands', '素手', 'fists', 'common', 6, 1.6, 1.6, 4, 0, 'Unarmed. For the desperate and the wise.', { noDrop: true });

export const WEAPONS = Object.values(ITEMS).filter(i => i.kind === 'weapon');

// ---------------- ARMOR ----------------
const A = (id, name, jp, slot, rarity, defV, value, desc, bonuses = {}) =>
  def({ id, name, jp, kind: 'armor', slot, rarity, def: defV, value, desc, bonuses, upgradeable: true });

A('kasa', 'Straw Kasa', '藁笠', 'helm', 'common', 2, 20, 'A weathered hat. Hides your face from the sun — and from rumors.');
A('kitsune_mask', 'Kitsune Mask', '狐面', 'helm', 'uncommon', 4, 260, 'A fox spirit\'s grin. Something watches through the eyeholes.', { spiritGain: .1 });
A('wolf_helm', 'Wolf Skull Helm', '狼骨の兜', 'helm', 'rare', 8, 720, 'The skull of the alpha who challenged you and lost.', { maxHp: 15 });
A('oni_helm', 'Horned Oni Helm', '鬼角の兜', 'helm', 'legendary', 14, 0, 'Ganrin\'s own helm. Enemies feel your rage before they see you.', { dmg: .08 });
A('shogun_coronet', 'forgotten Coronet', '忘れられた冠', 'helm', 'legendary', 18, 0, 'The seal of the empire that fell. It hums with remembered power.', { maxHp: 30, dmg: .05 });

A('travel_kimono', 'Traveling Kimono', '旅用の着物', 'body', 'common', 3, 30, 'Indigo cloth, road-worn, still proud.');
A('leather_do', 'Leather Cuirass', '革の胴', 'body', 'uncommon', 7, 300, 'Boiled leather plates laced with crimson cord.');
A('iron_do', 'Iron Do Armor', '鉄の胴', 'body', 'rare', 12, 800, 'Lacquered iron scales. Heavy, honest protection.', { maxStam: -10 });
A('frost_silk', 'Frost-Silk Haori', '氷丝の羽織', 'body', 'rare', 10, 850, 'Woven by the snow queen\'s court. Warm as a hearth.', { maxHp: 20 });
A('oni_hide', 'Oni-Hide Armor', '鬼皮の鎧', 'body', 'legendary', 18, 0, 'Spiked and terrible. The weak-kneed flee from it.', { dmg: .1 });
A('moonlacquer', 'Moonlight Lacquer', '月光漆', 'body', 'legendary', 22, 0, 'Armor black as a moonless night, edged in silver dawn.', { maxHp: 25, dmg: .06 });

A('worn_cloak', 'Worn Cloak', '古来たまゆみ', 'cloak', 'common', 1, 10, 'Every fold keeps a road\'s memory.');
A('crimson_mane', 'Crimson Mane', '紅の鬣', 'cloak', 'uncommon', 3, 350, 'A bounty hunter\'s trophy, repurposed into style.');
A('wolf_pelt', 'Wolf Pelt Cloak', '狼毛のマント', 'cloak', 'rare', 5, 700, 'Warm. Fierce. The mountain respects it.', { maxStam: 10 });
A('spirit_shroud', 'Spirit Shroud', '霊の衣', 'cloak', 'legendary', 7, 0, 'It drifts as if underwater. Ghosts cannot tell you apart.', { spiritGain: .25 });

const C = (id, name, jp, rarity, value, desc, bonuses = {}) =>
  def({ id, name, jp, kind: 'charm', slot: 'charm', rarity, value, desc, bonuses });
C('lucky_bell', 'Lucky Cat Bell', '招き鈴', 'uncommon', 280, 'Enemies drop more coin. Merchants trust you slightly more.', { goldFind: .25 });
C('wind_charm', 'Wind Charm', '風の守り', 'common', 150, 'Stamina recovers 30% faster.', { stamRegen: .3 });
C('ember_charm', 'Ember Charm', '熾火の守り', 'rare', 650, 'Deal +35% damage while below half health.', { lowDmg: .35 });
C('spirit_beads', 'Spirit Beads', '霊珠', 'rare', 620, 'Spirit gauge fills 40% faster.', { spiritGain: .4 });
C('iron_talisman', 'Iron Talisman', '鉄の札', 'uncommon', 320, 'Taken damage reduced by 12%.', { dr: .12 });
C('crimson_jade', 'Crimson Jade', '紅玉', 'rare', 880, 'Critical hits deal +60% damage and stagger harder.', { critDmg: .6 });
C('phoenix_feather', 'Phoenix Feather', '不死鳥の羽', 'legendary', 0, 'Once per life: fatal wounds leave you at 1 HP instead.', { revive: 1 });

// ---------------- CONSUMABLES / MATERIALS / KEYS ----------------
const I = (id, name, jp, type, value, desc, extra = {}) => def({ id, name, jp, kind: type, value, desc, ...extra });

I('healing_sake', 'Healing Sake', '回復の酒', 'consumable', 35, 'Restores 45% health. Tastes like campfire and home.', { heal: .45, use: 'heal' });
I('greater_healing', 'Greater Healing Sake', '秘伝の酒', 'consumable', 90, 'Restores 80% health.', { heal: .8, use: 'heal' });
I('elixir', 'Spirit Elixir', '霊薬', 'consumable', 160, 'Fully restores health and stamina.', { heal: 1, stam: 1, use: 'elixir' });
I('spirit_incense', 'Spirit Incense', '霊香', 'consumable', 50, 'Instantly fills half your spirit gauge.', { spirit: .5, use: 'spirit' });
I('kunai', 'Kunai', '苦無', 'consumable', 12, 'Throwing blade. Deals damage from range. (X to throw when equipped as tool — use from inventory)', { use: 'kunai', dmg: 22 });

I('iron_ore', 'Iron Ore', '鉄鉱石', 'material', 18, 'Raw ore for the forge.');
I('silk', 'Silk Spool', '糸巻', 'material', 25, 'Fine silk for armor repairs and upgrades.');
I('ghost_ember', 'Ghost Ember', '幽火の余烬', 'material', 30, 'An ember that never went out, shed by things that refused to die. The forge hums near one.');
I('embersteel', 'Ember-Steel Ingot', '熾鋼の延べ鉄', 'material', 0, 'Metal that never cools. Only a master forge can shape it.', { key: 1 });
I('mirror_shard', 'Mirror Shard', '鏡の欠片', 'material', 0, 'A fragment of the Obsidian Mirror. It reflects a sky that no longer exists.', { key: 1 });
I('tear_of_moon', 'Tear of the Moon', '月の涙', 'material', 0, 'A pearl of condensed moonlight, wept by a grieving spirit.', { key: 1 });
I('oni_seal', 'Oni Seal', '鬼の印', 'material', 0, 'The brand of the Oni Lord. The castle\'s inner gate obeys it.', { key: 1 });
I('scroll', 'Daimyō Scroll', '大名の巻物', 'material', 0, 'A sealed scroll bearing the marks of the old empire. Five were lost.', { collectible: 1 });
I('memory', 'Memory Shard', '記憶の欠片', 'material', 0, 'A crystallized echo of the empire\'s last days. Read them in the Journal.', { collectible: 1 });

export const RARITY_COLOR = { common: '#cfc6b8', uncommon: '#8fd07f', rare: '#6fb7e8', legendary: '#e8a33d' };
export const RARITY_NAME = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', legendary: 'Legendary' };

export function upgradeCost(level, rarity) {
  const mult = { common: 1, uncommon: 1.4, rare: 2, legendary: 3 }[rarity] || 1;
  return { gold: Math.round((70 + level * 90) * mult), ore: level + 1, silk: Math.ceil(level / 2), ember: rarity === 'legendary' ? level : 0 };
}
export function weaponDamage(item, upLevel) { return Math.round(item.dmg * (1 + .13 * upLevel)); }
export function armorDef(item, upLevel) { return item.def + Math.round(upLevel * 1.5); }

export function getItem(id) { return ITEMS[id] || null; }