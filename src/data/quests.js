// ============================================================
// data/quests.js — story chapters, side quests, dialogue, lore
// Step types: kill / boss / collect / region / talk / interact / craft / choice
// ============================================================

export const CHAPTERS = [
  {
    id: 'ch0', title: 'Embers of Hinomura', jp: '日の村の余燼', chapter: 1,
    region: 'village',
    desc: 'Raiders burn the sun village at dusk. Learn the blade, save who you can, and follow the smoke from your home.',
    steps: [
      { id: 'c0s1', text: 'Speak with Elder Sayo by the great shrine', type: 'talk', target: 'elder' },
      { id: 'c0s2', text: 'Repel the Ashen Raiders', type: 'kill', target: 'raider', count: 5, hint: 'LMB light attacks · RMB heavy · Q block/parry · F dodge' },
      { id: 'c0s3', text: 'Speak with Genzo the swordsmith at the forge', type: 'talk', target: 'genzo' },
      { id: 'c0s4', text: 'Defeat raiders on the north road', type: 'kill', target: 'raider', count: 4 },
      { id: 'c0s5', text: 'Enter the Cherry Blossom Fields', type: 'region', target: 'sakura' },
    ],
    reward: { xp: 120, gold: 60, items: ['healing_sake', 'healing_sake'], skillPoints: 1 },
  },
  {
    id: 'ch1', title: 'Whispers in the Bamboo', jp: '竹のささやき', chapter: 2,
    region: 'bamboo',
    desc: 'Villagers vanish in the Grove of a Thousand Whispers. The fox spirits know more than they say — and something below is waking.',
    steps: [
      { id: 'c1s1', text: 'Search the bamboo grove for signs of the vanished', type: 'interact', target: 'clue', count: 3 },
      { id: 'c1s2', text: 'Speak with the Kitsune spirit at the heart of the grove', type: 'talk', target: 'kitsune_spirit' },
      { id: 'c1s3', text: 'Cut down the Shadow Ninja ambushers', type: 'kill', target: 'ninja', count: 4 },
      { id: 'c1s4', text: 'Follow the fox statues to the hidden passage', type: 'interact', target: 'secret_path' },
      { id: 'c1s5', text: 'Enter the Sunken Sanctuary below', type: 'region', target: 'sanctuary' },
      { id: 'c1s6', text: 'Defeat the Sanctuary Guardians', type: 'kill', target: 'golem', count: 2 },
      { id: 'c1s7', text: 'Claim the Mirror Shard', type: 'collect', target: 'mirror_shard_altar', count: 1 },
      { id: 'c1s8', text: 'Return to the Kitsune spirit with the shard', type: 'talk', target: 'kitsune_spirit' },
    ],
    reward: { xp: 260, gold: 120, items: ['kitsune_mask'], skillPoints: 1 },
  },
  {
    id: 'ch2', title: 'The Weeping Shrine', jp: '泣く神社', chapter: 3,
    region: 'shrine',
    desc: 'The mountain shrine weeps moonlight and bone. Its keeper has not been keeper for a very long time.',
    steps: [
      { id: 'c2s1', text: 'Climb to the Weeping Shrine', type: 'region', target: 'shrine' },
      { id: 'c2s2', text: 'Slay the cursed warriors guarding the torii road', type: 'kill', target: 'skeleton', count: 5 },
      { id: 'c2s3', text: 'Face Kagami-hime in the shrine court', type: 'boss', target: 'kagami' },
      { id: 'c2s4', text: 'Bring the Tear of the Moon to Elder Sayo', type: 'talk', target: 'elder' },
    ],
    reward: { xp: 420, gold: 200, items: ['spirit_incense', 'spirit_incense'], skillPoints: 1 },
  },
  {
    id: 'ch3', title: 'Fangs in the Snow', jp: '雪の牙', chapter: 4,
    region: 'snow',
    desc: 'Only ember-steel can reforge a blade meant to kill a shogun. The mountain hunters possess it — if the ghost-wolves leave them alive.',
    steps: [
      { id: 'c3s1', text: 'Climb to the Frozen Pass', type: 'region', target: 'snow' },
      { id: 'c3s2', text: 'Cull the ghost-wolf pack terrorizing the hunters', type: 'kill', target: 'wolf', count: 6 },
      { id: 'c3s3', text: 'Free the trapped hunter at the hunter camp', type: 'interact', target: 'trapped_hunter' },
      { id: 'c3s4', text: 'Receive the Ember-Steel from Chief Tsurugi', type: 'talk', target: 'hunter_chief' },
      { id: 'c3s5', text: 'Return to Genzo and reforge your blade', type: 'talk', target: 'genzo' },
    ],
    reward: { xp: 520, gold: 240, items: ['greater_healing'], skillPoints: 1 },
  },
  {
    id: 'ch4', title: 'Heart of the Mountain', jp: '山の心臓', chapter: 5,
    region: 'cave',
    desc: 'Beneath the roots of the world, something ancient paces. The Oni Lord guards the seal to the castle\'s inner gate — and his own damnation.',
    steps: [
      { id: 'c4s1', text: 'Find the cave mouth in the western hills', type: 'region', target: 'cave' },
      { id: 'c4s2', text: 'Descend into the Emberdeep', type: 'interact', target: 'cave_entrance' },
      { id: 'c4s3', text: 'Survive the Emberdeep until Ganrin comes', type: 'kill', target: 'skeleton', count: 4 },
      { id: 'c4s4', text: 'Defeat Ganrin, the Oni Lord', type: 'boss', target: 'ganrin' },
      { id: 'c4s5', text: 'Take the Oni Seal', type: 'collect', target: 'oni_seal_altar', count: 1 },
    ],
    reward: { xp: 700, gold: 320, items: ['greater_healing', 'elixir'], skillPoints: 1 },
  },
  {
    id: 'ch5', title: 'The Forgotten Empire', jp: '忘られた帝国', chapter: 6,
    region: 'castle',
    desc: 'Kurogane Castle remembers its shogun. The Black Sun stirs on the throne of ash. This is the last duel of two empires.',
    steps: [
      { id: 'c5s1', text: 'Approach Kurogane Castle', type: 'region', target: 'castle' },
      { id: 'c5s2', text: 'Open the Black Gate with the Oni Seal', type: 'interact', target: 'castle_gate' },
      { id: 'c5s3', text: 'Cut a path through the shogun\'s eternal guard', type: 'kill', target: 'skeleton', count: 6 },
      { id: 'c5s4', text: 'Reach the Throne of Ash', type: 'region', target: 'throne' },
      { id: 'c5s5', text: 'Defeat Kagemori, the Forgotten Shogun', type: 'boss', target: 'shogun' },
      { id: 'c5s6', text: 'Decide the fate of the Black Sun', type: 'choice', target: 'ending_choice' },
    ],
    reward: { xp: 2000, gold: 1000, items: [], skillPoints: 2 },
  },
];

export const SIDE_QUESTS = [
  {
    id: 'sq_crates', title: 'The Merchant\'s Crate', jp: '行商人の荷物', giver: 'akemi', region: 'bamboo',
    desc: 'Akemi the merchant lost a crate of trade goods to raiders camped in the bamboo grove. Retrieve it.',
    steps: [
      { id: 'sqc1', text: 'Find the raiders\' camp in the bamboo grove', type: 'region', target: 'bamboo_camp' },
      { id: 'sqc2', text: 'Defeat the camp\'s defenders', type: 'kill', target: 'raider', count: 4 },
      { id: 'sqc3', text: 'Recover Akemi\'s crate', type: 'interact', target: 'merchant_crate' },
      { id: 'sqc4', text: 'Return the crate to Akemi in the village', type: 'talk', target: 'akemi' },
    ],
    reward: { xp: 180, gold: 220, items: ['lucky_bell'], skillPoints: 0 },
  },
  {
    id: 'sq_lanterns', title: 'Lanterns of the Departed', jp: '冥者の灯籠', giver: 'gravedigger', region: 'shrine',
    desc: 'Old Iso the gravedigger tends the war graves below the shrine. Light all eight spirit lanterns so the dead may find the road.',
    steps: [
      { id: 'sql1', text: 'Light the grave lanterns below the shrine', type: 'interact', target: 'grave_lantern', count: 8 },
    ],
    reward: { xp: 200, gold: 80, items: ['wind_charm'], skillPoints: 1 },
  },
  {
    id: 'sq_scrolls', title: 'The Daimyō Scrolls', jp: '大名の巻物', giver: 'none', region: 'world',
    desc: 'Five scrolls bearing the seal of the old daimyō are hidden across the land. Scholars pay a fortune for any of them.',
    steps: [
      { id: 'sqs1', text: 'Collect hidden Daimyō Scrolls', type: 'collect', target: 'scroll', count: 5 },
    ],
    reward: { xp: 350, gold: 400, items: ['crimson_jade'], skillPoints: 1 },
  },
  {
    id: 'sq_trial', title: 'Trial of Embers', jp: '熾火の試練', giver: 'genzo', region: 'village',
    desc: 'Genzo offers a wager: survive three waves of his training puppets and the Phoenix Feather is yours.',
    steps: [
      { id: 'sqt1', text: 'Survive wave 1 of the Trial', type: 'trial', target: 'trial_1', count: 1 },
      { id: 'sqt2', text: 'Survive wave 2 of the Trial', type: 'trial', target: 'trial_2', count: 1 },
      { id: 'sqt3', text: 'Survive wave 3 of the Trial — the Ember Champion', type: 'trial', target: 'trial_3', count: 1 },
    ],
    reward: { xp: 500, gold: 300, items: ['phoenix_feather'], skillPoints: 1 },
  },
  {
    id: 'sq_cat', title: 'The Cat of Hinomura', jp: '日の村の猫', giver: 'child', region: 'village',
    desc: 'A child\'s cat, Mochi, has wandered off. The village children swear the cat visits strange places.',
    steps: [
      { id: 'sqm1', text: 'Find Mochi — she likes high, warm, strange places', type: 'collect', target: 'mochi', count: 3 },
    ],
    reward: { xp: 120, gold: 50, items: ['healing_sake'], skillPoints: 0 },
  },
];

// ---------------- LORE ----------------
export const LORE_SHARDS = [
  { id: 'lore1', title: 'I. The Black Sun Rises', text: 'In the age of the first Shogun, a meteor of black glass fell into the western hills. The court called it the Heart of Yami — a sun that gave light only to the dead. The Shogun Kagemori built his castle around it, and learned its whisper.' },
  { id: 'lore2', title: 'II. The Thousand-Year Promise', text: 'The Shogun bound the empire to his blood: no generation may die while the Heart beats. The people flourished. Then the generations stopped ending, and the land stopped changing, and the court forgot how to bury its dead.' },
  { id: 'lore3', title: 'III. The Guardian\'s Betrayal', text: 'The shrine keeper\'s line — keepers of the Obsidian Mirror — saw the truth: the Heart was not giving life. It was stealing the future and spending it on the past. They broke the Mirror at the castle gate and died for it, all four hundred of them.' },
  { id: 'lore4', title: 'IV. The Night of Ash', text: 'The empire fell in one night. Fire from without, ice from within. The Shogun did not die; he sat down on his throne of ash and refused to end. The mountains grew cold. The bamboo forgot how to sing. The shrine began to weep.' },
  { id: 'lore5', title: 'V. The Nameless Order', text: 'Those who carried Mirror shards were hunted as heretics. They scattered into the bamboo, the snow, the caves — keepers of fragments, waiting for a blade honest enough to carry them all. You wear their luck whether you know it or not.' },
  { id: 'lore6', title: 'VI. The Oni Who Stayed', text: 'Ganrin was a war-lord\'s champion, granted a demon\'s body to win an unwinnable war. He won. He was never released. Three centuries later he still guards the deep, beating his cleaver on the bones of the world, waiting for an order nobody remembers giving.' },
  { id: 'lore7', title: 'VII. The Snow Queen\'s Bargain', text: 'Fubuki was a village girl sold to the mountain by a starving family. The mountain gave her cold beauty and a crown of rime. She keeps the pass because winter is the only season that never betrays. Show her warmth and she may show you mercy.' },
  { id: 'lore8', title: 'VIII. What the Blade Remembers', text: 'Every sword in this land was folded a thousand times — steel, bone, and memory. The Ashen Phoenix will remember you back. When the final duel comes, do not sheathe first. Some goodbyes only happen once.' },
];

// ---------------- ACHIEVEMENTS ----------------
export const ACHIEVEMENTS = [
  { id: 'ach_first_blood', name: 'First Blood', jp: '初陣', desc: 'Defeat your first enemy.', icon: '🗡' },
  { id: 'ach_parry', name: 'The Mirror Turns', jp: '鏡返し', desc: 'Perform a perfect parry.', icon: '🛡' },
  { id: 'ach_level5', name: 'Rising Blade', jp: '成長', desc: 'Reach level 5.', icon: '⬆' },
  { id: 'ach_level10', name: 'Masterless Master', jp: '無刀流', desc: 'Reach level 10.', icon: '⬆' },
  { id: 'ach_boss1', name: 'The Shrine Falls Silent', jp: '神社', desc: 'Defeat Kagami-hime.', icon: '⛩' },
  { id: 'ach_boss2', name: 'Mountain\'s End', jp: '岩丸', desc: 'Defeat Ganrin, the Oni Lord.', icon: '👹' },
  { id: 'ach_boss3', name: 'Winter\'s Consent', jp: '吹雪', desc: 'Defeat Fubuki, optional queen of storms.', icon: '❄' },
  { id: 'ach_final', name: 'The Forgotten Empire', jp: '帝国', desc: 'Defeat Kagemori and end the long night.', icon: '👑' },
  { id: 'ach_explorer', name: 'Cartographer of Ghosts', jp: '旅人', desc: 'Discover every region of the empire.', icon: '🗾' },
  { id: 'ach_treasure', name: 'Gilded Path', jp: '宝', desc: 'Open 10 treasure chests.', icon: '🎁' },
  { id: 'ach_lore', name: 'Chronicler', jp: '史官', desc: 'Recover all 8 Memory Shards.', icon: '📜' },
  { id: 'ach_skills', name: 'Techniques Mastered', jp: '技術', desc: 'Unlock 8 skills.', icon: '✨' },
  { id: 'ach_legendary', name: 'Legendary Hand', jp: '名刀', desc: 'Wield a legendary weapon.', icon: '⚔' },
  { id: 'ach_finisher', name: 'Mercy Is a Luxury', jp: '断罪', desc: 'Perform a finisher.', icon: '💀' },
  { id: 'ach_cat', name: 'For Mochi', jp: '猫', desc: 'Find all three of the village cat.', icon: '🐈' },
  { id: 'ach_trial', name: 'Trial of Embers', jp: '試練', desc: 'Complete Genzo\'s trial.', icon: '🔥' },
  { id: 'ach_secret', name: 'Below the Whispering Grove', jp: '隠し里', desc: 'Find the Sunken Sanctuary.', icon: '🦊' },
  { id: 'ach_rich', name: 'Dragon\'s Hoard', jp: '富', desc: 'Carry 2000 gold at once.', icon: '◈' },
];

// ---------------- NPCS ----------------
export const NPC_DEFS = {
  elder: { name: 'Elder Sayo', jp: '老・小夜', portrait: '婆', voice: 'elder' },
  genzo: { name: 'Genzo the Smith', jp: '鍛冶・源蔵', portrait: '匠', voice: 'smith' },
  akemi: { name: 'Akemi the Merchant', jp: '商人・明美', portrait: '商', voice: 'merchant' },
  kitsune_spirit: { name: 'The Fox Spirit', jp: '狐の霊', portrait: '狐', voice: 'fox' },
  hunter_chief: { name: 'Chief Tsurugi', jp: '猟長・剣', portrait: '猟', voice: 'hunter' },
  gravedigger: { name: 'Old Iso', jp: '墓守・伊右衛門', portrait: '墓', voice: 'old' },
  child: { name: 'Ren the Child', jp: '子供・蓮', portrait: '童', voice: 'child' },
  hunter: { name: 'Trapped Hunter', jp: '捕われた猟人', portrait: '猟', voice: 'hunter' },
  monk: { name: 'Wandering Monk', jp: '遊行の僧', portrait: '僧', voice: 'monk' },
  guard: { name: 'Village Guard', jp: '村の番人', portrait: '衛', voice: 'guard' },
};

// ---------------- DIALOGUE ----------------
// Each entry: { conds(ctx) -> nodeId | null, nodes: { id: Node } }
// Node: { text, name?, choices?[{text,next,do}], do?, end?, once? }
export const DIALOGUE = {
  elder: {
    pick(ctx) {
      const ch = ctx.chapter;
      if (ch === 0 && !ctx.talked.c0s1) return 'prologue';
      if (ch === 2 && ctx.flags.shardTaken && !ctx.talked.c2s4) return 'tear';
      if (ch === 5) return 'final';
      if (ch >= 3) return 'late';
      return 'default';
    },
    nodes: {
      prologue: [
        { text: 'You saw the smoke too, then. The Ashen raiders — they burn what the empire forgot. Take this blade; it was my father\'s. Break them against us, and Hinomura remembers your name.' },
        { text: 'Speak with Genzo at the forge once the fires are out. He reforges what is broken. That is his way — and ours.' },
      ],
      default: [
        { text: 'The village breathes easier when you are near, young blade. But the empire does not sleep. When you are ready, the roads are.' },
        { text: 'Visit the shrine and rest. What is saved is never lost — not truly. Not while someone remembers.' },
      ],
      tear: [
        { text: 'The Tear of the Moon... so Kagami-hime wept for a stranger\'s sake. That changes what she is. What she was.' },
        { text: 'Take the tear to the mountain. Genzo will know. The ember-steel waits above the snows — Chief Tsurugi\'s people mine it, if the wolves allow it. They will not allow it. Cull them, and the steel is yours.' },
      ],
      final: [
        { text: 'The gate of Kurogane answers to the Oni Seal now, and the Seal is in your hand. Go. End what you began, and the empire will end with gratitude — or not at all.' },
      ],
      late: [
        { text: 'The land is watching you, nameless one. Every region you free whispers your name to the next. Continue.' },
      ],
    },
  },
  genzo: {
    pick(ctx) {
      const ch = ctx.chapter;
      if (ch === 0 && ctx.step === 'c0s2') return 'afterRaid';
      if (ch === 0 && ctx.step === 'c0s3') return 'forge';
      if (ch === 3 && ctx.flags.embersteel) return 'reforge';
      if (ch === 3) return 'needSteel';
      return ctx.flags.trialDone ? 'afterTrial' : 'default';
    },
    nodes: {
      afterRaid: [
        { text: 'You held the line. Barely — but barely is how legends start. Come to the forge when the smoke clears. I have something of your grandfather\'s to give you: his last honest blade.' },
        { text: '(He hands you a katana and a skin of healing sake. "Steel first. Then questions. Questions never sleep well.")' },
      ],
      forge: [
        { text: 'The road north is watched by raiders\' stragglers. Cut through, and reach the blossom fields — the fox spirits are gathering there. I can feel it in the metal.' },
        { text: 'Stop by my forge to upgrade your blade. Iron ore and coin, and I will make it sing louder.' },
      ],
      needSteel: [
        { text: 'A blade to kill a shogun cannot be folded from ordinary hope. You need ember-steel — the mountain\'s own blood-metal. Chief Tsurugi\'s camp has it, high in the Frozen Pass. Bring me some and I will give you a sunrise.' },
      ],
      reforge: [
        { text: 'Give it here. Let me see... yes. The broken spine of it. Three hundred years of ash in the grain. Stand back.' },
        { text: '(The forge roars. When the glow fades, your old blade hangs in the air a moment — Ashen Phoenix, reborn. It is lighter than regret and heavier than promise.)' },
        { text: 'Now the cave. Ganrin holds the castle seal. The oni respects one thing only: a better blow. Go, and bring me back his cleaver as a story.' },
      ],
      default: [
        { text: 'The forge is open, wanderer. Ore, coin, and patience — I make blades out of all three.' },
        { text: 'Word is a trial awaits those who survive chapter four of this dust-ball of a story. Survive my three waves, and the Phoenix Feather is yours.' },
      ],
      afterTrial: [
        { text: 'You took my waves like weather. The Feather was never the point — the point was you noticed it was offered.' },
        { text: 'The forge remains open. A smith and his best customer should stay friends.' },
      ],
    },
  },
  akemi: {
    pick(ctx) {
      if (ctx.sideStep('sq_crates') === 'sqc4') return 'return';
      if (ctx.sideActive('sq_crates')) return 'quest';
      return 'shop';
    },
    nodes: {
      quest: [
        { text: 'Strangers! Thank the gods. Bandits took my trade crate — all my good silks and my mother\'s bells — into the bamboo grove, east of here. Their camp is where the bamboo turns red.' },
        { text: 'Bring it home and I will make it worth your while. More than worth. I have a Lucky Cat Bell that winks when enemies drop coin — truly!' },
      ],
      return: [
        { text: 'My crate! My beautiful crate! Here — your reward, and the bell. Hold it near a dying bandit and watch the coins multiply. It is witchcraft, but honest witchcraft.' },
      ],
      shop: [
        { text: 'Welcome, welcome! Potions, ore, silk, steel — and rumors, free with every purchase. What will it be?' },
      ],
    },
  },
  kitsune_spirit: {
    pick(ctx) {
      if (ctx.chapter === 1 && ctx.step === 'c1s2') return 'intro';
      if (ctx.chapter === 1 && ctx.step === 'c1s8') return 'afterShard';
      return 'default';
    },
    nodes: {
      intro: [
        { text: 'A blade that walks like a question... The foxes have been watching you since the village burned. Good. We like fires that move.' },
        { text: 'Below this grove sleeps the Sunken Sanctuary, where the Mirror-shards were hidden. Shadows steal what is holy and hide it in the deep. Go down. The fox statues mark the door — but only for those the bamboo accepts.' },
        { text: 'Beware the ninja of the black covenant. They serve something under the castle. They already took four of our number.' },
      ],
      afterShard: [
        { text: 'You carry the first shard, and it does not burn you. The Mirror chose kindly, this time.' },
        { text: 'The shrine in the west weeps for the shard you took — its keeper gave her tears to hide it. Mend what you can. The weeping spirit Kagami-hime can be... reasoned with. Sometimes. By a blade, mostly.' },
        { text: 'When the mountains and the deep are quiet, the castle will open. The Black Sun is not a metaphor, blade-walker. It eats the future.' },
      ],
      default: [
        { text: 'The bamboo remembers your step. That is either a compliment or a threat. In the grove, they are the same word.' },
      ],
    },
  },
  hunter_chief: {
    pick(ctx) {
      if (ctx.chapter >= 3 && ctx.step === 'c3s2') return 'pack';
      if (ctx.flags.hunterFreed && ctx.chapter >= 3 && ctx.step === 'c3s4' && !ctx.flags.embersteelGiven) return 'giveSteel';
      if (ctx.flags.hunterFreed) return 'thanks';
      return 'default';
    },
    nodes: {
      pack: [
        { text: 'You move like the passes do — quiet and full of edges. Listen: the ghost-wolves took my scout Yori an hour ago, up the ridge. And they are between us and the ember-steel vein.' },
        { text: 'Cull the pack — six of them at least — and find Yori at our camp. The steel is yours to carry home, if you carry him home too.' },
      ],
      giveSteel: [
        { text: 'Yori is alive because of you. I don\'t thank the mountain for weather; I don\'t thank you for this either. But take the ember-steel — the vein yields one good ingot a decade. Spend it on something that outlives you.' },
        { text: '(He presses a warm, heavy ingot into your hands. It never cools. It never will.)' },
      ],
      thanks: [
        { text: 'The passes are calmer since you walked them. If the snow queen tests you — and she will — remember: she respects a warm heart in a cold country.' },
      ],
      default: [
        { text: 'High pass, cold wind, worse wolves. Turn back, small blade. ...Or don\'t. They always say that about the steel.' },
      ],
    },
  },
  gravedigger: {
    pick(ctx) {
      if (ctx.sideActive('sq_lanterns') && ctx.sideStep('sq_lanterns') !== 'done') return 'quest';
      return ctx.flags.lanternsDone ? 'done' : 'default';
    },
    nodes: {
      quest: [
        { text: 'Eight graves, eight lanterns, eight names the empire forgot. Light them all and the dead can find the road home. The oil is mine; the courage is yours.' },
        { text: 'They sit in a circle below the torii road. Do not step between them. That is not for the living — or for the things pretending to be.' },
      ],
      done: [
        { text: 'The circle burns steady. I heard singing last night — the kind the graves hum when they are satisfied. Sleep easy, lantern-lighter.' },
      ],
      default: [
        { text: 'The dead pay no taxes and keep no secrets worth stealing. Still — if you\'ll light their lanterns, I\'ll pay in favors, which are rarer than coin.' },
      ],
    },
  },
  child: {
    pick(ctx) {
      if (ctx.sideActive('sq_cat')) return 'quest';
      if (ctx.flags.catDone) return 'done';
      return 'default';
    },
    nodes: {
      quest: [
        { text: 'Mochi ran away this morning and nobody is taking it seriously! She chases embers. She likes warm chimneys and high places and... and fox shrines? Please? The village owes you anyway.' },
      ],
      done: [
        { text: 'Mochi brought me a mouse, a hairpin, and — I swear — a cherry blossom from the fields. She is proud of you. I am proud of you. We are the same size, but still.' },
      ],
      default: [
        { text: 'Grown-ups! Do you know how to beat the bad sky? Papa says a sword can. Is it true? IS IT TRUE?' },
      ],
    },
  },
  monk: {
    pick() { return 'default'; },
    nodes: {
      default: [
        { text: 'The Black Sun does not rise, traveler. It refuses to set. That is the difference between night and despair.' },
        { text: 'Perfect your parry — a blade stopped at the right instant is worth a hundred swung. And when the Shogun offers you his throne... decline twice. The second refusal is the one that counts.' },
      ],
    },
  },
  guard: {
    pick() { return 'default'; },
    nodes: {
      default: [
        { text: 'Move along. The road north is watched, the bamboo listens, and the mountain counts the brave. All three are bad news. Go gently.' },
      ],
    },
  },
  hunter: {
    pick(ctx) {
      if (ctx.flags.embersteelGiven) return 'thanks';
      if (ctx.chapter >= 3 && ctx.step === 'c3s2') return 'pack';
      return 'default';
    },
    nodes: {
      pack: [
        { text: "The chief's pack? Aye — ember-steel for a blade that moves like wind. He'll want to meet you himself, at the hunting camp past the falls." },
      ],
      thanks: [
        { text: 'Hinomura owes you twice over now. Rest easy, wandersword — the traps I set were for wolves, not for you.' },
      ],
      default: [
        { text: 'Wolves drove me from the vein, and you drove the wolves from me. Strange debts, these mountains.' },
      ],
    },
  },
};

export const TIPS = [
  'Press Q just before a blow lands to parry — a perfect parry staggers your enemy and slows time.',
  'Dodge rolls (F) have invincibility frames. Roll THROUGH attacks, not away from them.',
  'Heavy attacks (RMB) break guards and stagger. Combos of light attacks finish faster.',
  'Stamina governs sprinting, dodging and attacking. Spend it wisely — a tired samurai is a dead samurai.',
  'Rest at shrines to heal, save, fast travel — and the land respawns what the land forgot.',
  'Enemies circle you. Watch their weapon, not their feet. Wind-ups are your window.',
  'The fox spirits favor the curious. Hidden passages glow where the statues gather.',
  'Upgrade weapons at Genzo\'s forge. Ember-steel is needed for legendary work.',
  'Parries build Spirit faster than anything. Spirit fuels your combat arts (X and C).',
  'Bosses have phases. Each phase teaches a new lesson — learn it fast or learn it the hard way.',
  'Collect Memory Shards to read the true history of the empire in your Journal.',
  'Finishers execute staggered, weakened enemies and restore health with the right skill.',
  'The map (TAB) shows discovered shrines. Fast travel between them is free — death is not.',
  'Night falls differently in the bamboo. Bring lanterns; bring courage.',
  'Sprinting drains stamina — but so does fear. Do not confuse the two.',
];