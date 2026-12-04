// ============================================================
// defs.js — weapons, armor, skills, quests and story dialogue
// for CURSE OF THE LAST SAMURAI. All original content.
// ============================================================

export const WEAPONS = {
  katana: {
    name: 'Worn Katana', type: 'katana', dmg: 10, speed: 1, reach: 1, value: 40, rarity: 1,
    desc: 'A village blade, notched but honest.', fx: null,
  },
  dual: {
    name: 'Twin Crane Blades', type: 'dual', dmg: 7, speed: 1.45, reach: .9, value: 160, rarity: 3,
    desc: 'Two blades, one breath. Fast enough to blur.', fx: 'swift',
  },
  odachi: {
    name: 'Ember Fang Odachi', type: 'odachi', dmg: 18, speed: .68, reach: 1.25, value: 220, rarity: 3,
    desc: 'A temple greatsword that remembers fire.', fx: null,
  },
  cursed: {
    name: 'Whisperfang', type: 'katana', dmg: 16, speed: 1.05, reach: 1.05, value: 300, rarity: 4,
    desc: 'It drinks what you spill. Yours to pay for.', fx: 'drain',
  },
  fire: {
    name: 'Hinokami', type: 'odachi', dmg: 15, speed: .85, reach: 1.15, value: 340, rarity: 4,
    desc: 'The fire sword. Wounds it makes keep burning.', fx: 'burn',
  },
  shadow: {
    name: 'Kagekiri', type: 'katana', dmg: 14, speed: 1.2, reach: 1.1, value: 400, rarity: 4,
    desc: 'The shadow sword. Steps between heartbeats.', fx: 'phase',
  },
  kiyomaru: {
    name: 'Kiyomaru, the Pure Blade', type: 'katana', dmg: 20, speed: 1.1, reach: 1.15, value: 600, rarity: 5,
    desc: 'The ancient sword the kingdom was built on. It hums around the truth.', fx: 'pure',
  },
};

export const ARMOR = {
  travel_kimono: { slot: 'body', name: 'Traveler\'s Kimono', def: 1, value: 30, desc: 'Road-worn, but it kept the rain out.' },
  lacquered_do: { slot: 'body', name: 'Lacquered Do', def: 3, maxHp: 10, value: 180, desc: 'Crimson-lacquered chest plate.' },
  shadow_cloak: { slot: 'body', name: 'Shadow Cloak', def: 2, stamina: 15, value: 220, desc: 'Moves like smoke, muffles steps.' },
  kasa: { slot: 'helm', name: 'Straw Kasa', def: 1, value: 20, desc: 'A hat of woven reeds.' },
  oni_mask: { slot: 'helm', name: 'Oni Mask', def: 2, dmgPct: 8, value: 200, desc: 'Terrifies the dying. Helps the living.' },
  fox_mask: { slot: 'helm', name: 'Fox Mask', def: 1, coinPct: 25, value: 150, desc: 'The kitsune smile brings small fortunes.' },
  ash_cloak: { slot: 'cloak', name: 'Ash Cloak', def: 1, value: 60, desc: 'Woven from the village\'s burnt beams.' },
  crane_cloak: { slot: 'cloak', name: 'Crane Cloak', def: 2, jump: 1, value: 210, desc: 'Lighter than it looks. So are you.' },
  coin_charm: { slot: 'charm', name: 'Coin Charm', def: 0, coinPct: 20, value: 120, desc: 'A lucky molten talisman.' },
  ember_charm: { slot: 'charm', name: 'Ember Charm', def: 0, burnOnHit: true, value: 240, desc: 'Warm to the touch, always.' },
  spirit_charm: { slot: 'charm', name: 'Spirit Charm', def: 0, spiritGain: 30, value: 240, desc: 'Hums when blades are parried.' },
};

export const SKILLS = {
  // Blade branch
  edge1: { branch: 'Blade', name: 'Sharpened Edge', desc: '+15% sword damage.', cost: 1, req: null, effect: { dmgPct: 15 } },
  edge2: { branch: 'Blade', name: 'Second Edge', desc: '+20% sword damage.', cost: 1, req: 'edge1', effect: { dmgPct: 20 } },
  combo: { branch: 'Blade', name: 'Flowing Combo', desc: 'Light chains never drop; +1 chain window.', cost: 1, req: 'edge1', effect: { chain: true } },
  crit: { branch: 'Blade', name: 'Killing Intent', desc: 'Critical hits deal 2.4x instead of 1.8x.', cost: 2, req: 'edge2', effect: { crit: 2.4 } },
  // Shadow branch
  swift: { branch: 'Shadow', name: 'Swift Step', desc: '+12% move speed.', cost: 1, req: null, effect: { speedPct: 12 } },
  roll: { branch: 'Shadow', name: 'Shadow Roll', desc: 'Rolls last longer and roll through enemies.', cost: 1, req: 'swift', effect: { roll: true } },
  dashatk: { branch: 'Shadow', name: 'Dash Attack', desc: 'Attacking during a roll becomes a lunging strike.', cost: 1, req: 'roll', effect: { dashAttack: true } },
  doublejump: { branch: 'Shadow', name: 'Cloud Step', desc: 'Unlock the double jump.', cost: 2, req: 'swift', effect: { doubleJump: true } },
  // Spirit branch
  vigor1: { branch: 'Spirit', name: 'Vigor I', desc: '+25 max health.', cost: 1, req: null, effect: { maxHp: 25 } },
  vigor2: { branch: 'Spirit', name: 'Vigor II', desc: '+40 max health.', cost: 2, req: 'vigor1', effect: { maxHp: 40 } },
  stamina1: { branch: 'Spirit', name: 'Long Breath I', desc: '+25 max stamina.', cost: 1, req: null, effect: { maxStam: 25 } },
  stamina2: { branch: 'Spirit', name: 'Long Breath II', desc: '+35 max stamina.', cost: 2, req: 'stamina1', effect: { maxStam: 35 } },
  art1: { branch: 'Spirit', name: 'Crescent Wave', desc: 'L: release a spirit wave that cuts all foes ahead.', cost: 2, req: 'vigor1', effect: { art: 'wave' } },
  art2: { branch: 'Spirit', name: 'Iai Thrust', desc: 'L with spirit full: a blinding linear thrust.', cost: 2, req: 'art1', effect: { art: 'iai' } },
  heal: { branch: 'Spirit', name: 'Second Wind', desc: 'Heal 30% once per life when slain.', cost: 3, req: 'vigor2', effect: { secondWind: true } },
};

export const QUESTS = {
  main: [
    { id: 'ch0', chapter: 'Prologue — Ashes', steps: [
      { id: 'wake', text: 'Wake among the ashes of Hinomura', type: 'reach', target: { x: 10, y: 0 }, r: 6 },
      { id: 'talk-elder', text: 'Speak with the surviving elder', type: 'interact', target: 'elder' },
      { id: 'clear', text: 'Drive the raiders from the village street', type: 'kill', count: 4 },
      { id: 'shrine', text: 'Reach the wayside shrine', type: 'reach', target: { x: 106, y: 4 }, r: 5 },
    ] },
    { id: 'ch1', chapter: 'I — The Stolen Sword', steps: [
      { id: 'bamboo', text: 'Enter the Bamboo Forest', type: 'region', target: 'bamboo' },
      { id: 'tusk', text: 'Defeat Old Tusk, chieftain of the grove', type: 'boss', target: 'boarChieftain' },
      { id: 'dual', text: 'Recover the blades hidden in the canopy', type: 'chest', target: 'dual' },
      { id: 'temple', text: 'Follow the smoke to the Crimson Temple', type: 'region', target: 'temple' },
    ] },
    { id: 'ch2', chapter: 'II — The Crimson Seal', steps: [
      { id: 'monk', text: 'Find the temple\'s last witness', type: 'interact', target: 'elder2' },
      { id: 'kurogane', text: 'Defeat Kurogane, the Crimson Guardian', type: 'boss', target: 'crimsonGuard' },
      { id: 'odachi', text: 'Claim the Ember Fang from the court chest', type: 'chest', target: 'odachi' },
      { id: 'snow', text: 'Climb into the Frozen Mountains', type: 'region', target: 'snow' },
    ] },
    { id: 'ch3', chapter: 'III — The Singing Ice', steps: [
      { id: 'fubuki', text: 'Silence the Snow Queen\'s choir', type: 'boss', target: 'yukiOnna' },
      { id: 'cursed', text: 'Take up Whisperfang from the ice chest', type: 'chest', target: 'cursed' },
      { id: 'castle', text: 'March on the Cursed Castle', type: 'region', target: 'castle' },
    ] },
    { id: 'ch4', chapter: 'IV — The Masked Warrior', steps: [
      { id: 'hall', text: 'Cross the Armory Hall', type: 'reach', target: { x: 78, y: 0 }, r: 6 },
      { id: 'fire', text: 'Uncover the hidden fire sword', type: 'secret', target: 'fire' },
      { id: 'kagemaru', text: 'Confront Kagemaru on the throne road', type: 'boss', target: 'maskedRival' },
      { id: 'kiyomaru', text: 'Reclaim Kiyomaru, the Pure Blade', type: 'item', target: 'kiyomaru' },
    ] },
    { id: 'ch5', chapter: 'V — The Shadow Realm', steps: [
      { id: 'veil', text: 'Step through the veil', type: 'region', target: 'shadow' },
      { id: 'shadowSword', text: 'Claim Kagekiri from the grave of blades', type: 'chest', target: 'shadow' },
      { id: 'kagewaru', text: 'Defeat Kagewaru, the Last Samurai', type: 'boss', target: 'shadowLord' },
      { id: 'truth', text: 'Learn the truth of the mask', type: 'story' },
    ] },
  ],
  side: [
    { id: 'sq_cat', name: 'The Village Cat', desc: 'A cat watches the burnt shrine. It wants food, not glory.', steps: [
      { id: 'sq_cat1', text: 'Find the cat at the village shrine', type: 'interact', target: 'cat' },
      { id: 'sq_cat2', text: 'Bring it mochi from the merchant', type: 'item', target: 'mochi' },
    ], reward: { xp: 60, gold: 80, item: 'fox_mask' } },
    { id: 'sq_rescue', name: 'Chains in the Grove', desc: 'Cages hold villagers the grove took.', steps: [
      { id: 'sq_rescue1', text: 'Free the caged hunter', type: 'interact', target: 'cage' },
      { id: 'sq_rescue2', text: 'Free the second cage in the castle', type: 'interact', target: 'cage2' },
    ], reward: { xp: 120, gold: 150 } },
    { id: 'sq_treasure', name: 'Buried Fortunes', desc: 'Old maps mark three coffins of coin.', steps: [
      { id: 'sq_tr1', text: 'Dig at the bamboo marker', type: 'dig', target: 'bamboo' },
      { id: 'sq_tr2', text: 'Dig at the temple court', type: 'dig', target: 'temple' },
      { id: 'sq_tr3', text: 'Dig beneath the snow camp', type: 'dig', target: 'snow' },
    ], reward: { xp: 100, gold: 400 } },
    { id: 'sq_armor', name: 'The Hollow Captain', desc: 'An empty suit of armor still drills at dusk.', steps: [
      { id: 'sq_armor1', text: 'Defeat the Wandering Armor', type: 'boss', target: 'wanderingArmor' },
    ], reward: { xp: 200, gold: 250, item: 'lacquered_do' } },
    { id: 'sq_kitsune', name: 'The Fox at the Crossroad', desc: 'A white fox offers a bargain no one remembers making.', steps: [
      { id: 'sq_k1', text: 'Answer the fox in the bamboo grove', type: 'interact', target: 'kitsune' },
    ], reward: { xp: 80, gold: 120, item: 'spirit_charm' } },
  ],
};

export const STORY = {
  intro: [
    { who: '', text: 'The army came without banners. Only masks, and the sound of a single blade.' },
    { who: '', text: 'They took the sword that held the kingdom shut — Kiyomaru, the Pure Blade — and they left Hinomura burning.' },
    { who: 'You', text: 'I was beneath the floor when it happened. I heard my master\'s voice break: "Run."' },
    { who: '', text: 'Ten years later, you climb out of the ashes with a worn katana and a name you remember too well.' },
  ],
  elderIntro: [
    { who: 'Elder Sen', text: 'You... you lived. The fire took me, but it did not finish me.' },
    { who: 'Elder Sen', text: 'The masked one leads them. Kagemaru was his name, once — your master\'s student.' },
    { who: 'Elder Sen', text: 'He believed the sword was a cage. He was wrong, child. The cage was the only thing between us and the shadow.' },
    { who: 'Elder Sen', text: 'Take the old road. Bamboo, temple, ice, castle. Learn why he did it. Then stop him.' },
  ],
  elder2: [
    { who: 'Monk Rei', text: 'The Crimson Guardian was Kagemaru\'s brother once. Now he is only a door with a sword.' },
    { who: 'Monk Rei', text: 'Beyond the ice, the queen sings the mountain to sleep. Do not listen.' },
    { who: 'Monk Rei', text: 'If you meet the masked one and he hesitates — strike anyway. Hesitation is the mask\'s last mercy.' },
  ],
  rivalFight: [
    { who: 'Kagemaru', text: 'You smell of ash. Like the night I burned it.' },
    { who: 'You', text: 'Then you remember. Good. Remember this too: I forgave you. That is why this ends now.' },
    { who: 'Kagemaru', text: 'Forgiveness? I wore your master\'s face so the village would scream longer. Draw, little student.' },
  ],
  rivalAfter: [
    { who: 'Kagemaru', text: 'The mask... is gone. Under it — I am still here. Thank you.' },
    { who: 'Kagemaru', text: 'Kiyomaru. Take it back. The shadow wears me no longer; it wears the throne road.' },
    { who: 'Kagemaru', text: 'Go. End it where the light cannot follow.' },
  ],
  truth: [
    { who: '', text: 'Kagewaru unfolds from the dark — and wears your master\'s face.' },
    { who: 'Kagewaru', text: 'Every blade I have drunk remembers its wielder. Your master begged longest of all.' },
    { who: 'You', text: 'Then let this blade be the last thing you remember.' },
  ],
  victory: [
    { who: '', text: 'The shadow realm folds shut like a paper crane.' },
    { who: '', text: 'Kiyomaru sings in your hand, and somewhere ten years of ash settles into soil.' },
    { who: '', text: 'Hinomura will be rebuilt. You will teach there. The children will ask about the scar.' },
    { who: 'You', text: 'The scar? It is where the light got in.' },
  ],
};

export const BOSS_INTROS = {
  boarChieftain: [
    { who: '', text: 'The grove goes silent. Something enormous crashes through the bamboo.' },
    { who: 'Old Tusk', text: 'SMALL BLADE. THE GROVE EATS SMALL BLADES.' },
  ],
  crimsonGuard: [
    { who: '', text: 'The hall doors seal behind you. Armor the color of dried blood does not move.' },
    { who: 'Kurogane', text: 'THE SEAL IS MINE TO KEEP. THE SEAL IS ME.' },
  ],
  yukiOnna: [
    { who: '', text: 'The wind stops. A singing rises from the ice — and the ice begins to walk.' },
    { who: 'Fubuki', text: 'Warm thing... come sleep with me. The mountain keeps what it loves.' },
  ],
  maskedRival: [
    { who: 'Kagemaru', text: 'You smell of ash. Like the night I burned it.' },
    { who: 'You', text: 'Then you remember. Good. Remember this too: I forgave you. That is why this ends now.' },
    { who: 'Kagemaru', text: 'Forgiveness? I wore your master\'s face so the village would scream longer. Draw, little student.' },
  ],
  wanderingArmor: [
    { who: '', text: 'An empty suit of armor turns its helm toward you. It has been drilling for forty years.' },
    { who: 'Wandering Armor', text: '...INTRUDER. THE COURT REMAINS OPEN. REMAIN... AND DRILL.' },
  ],
  shadowLord: [
    { who: '', text: 'The throne of the shadow realm is empty. It should not stay empty.' },
    { who: 'Kagewaru', text: 'Every blade I have drunk remembers its wielder. Your master begged longest of all.' },
    { who: 'You', text: 'Then let this blade be the last thing you remember.' },
  ],
};

export const NPC_LINES = {
  merchant: [
    { who: 'Merchant Ao', text: 'Blades, charms, mochi — everything costs coin, friend.' },
    { who: 'Merchant Ao', text: 'Buy the mochi? The cat at the shrine has been staring at me all morning.' },
  ],
  forge: [
    { who: 'Smith Tetsu', text: 'Bring me ore and coin and I will make your edge sing louder.' },
  ],
  kitsune: [
    { who: 'White Fox', text: 'A bargain, little samurai: a trinket for a truth. Or walk on — I am only a fox.' },
  ],
  cagedHunter: [
    { who: 'Hunter Kai', text: 'The grove took me while scouting. Ninjas hate the cage songs — hurry.' },
  ],
  cat: [
    { who: '???', text: 'Mrrrow. (The cat eye-balances the shrine\'s last lantern.)' },
  ],
};