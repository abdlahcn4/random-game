// ============================================================
// data/skills.js — three-branch technique tree + combat arts
// ============================================================
export const BRANCHES = [
  { id: 'blade', name: 'The Blade', jp: '刀', color: '#ff8a6a', sub: 'Steel, fury, and perfect cuts' },
  { id: 'shadow', name: 'The Shadow', jp: '影', color: '#9db8e8', sub: 'Speed, silence, and death from behind' },
  { id: 'spirit', name: 'The Spirit', jp: '霊', color: '#7fe3d2', sub: 'The gauge between worlds' },
];

// cost = skill points; requires = parent skill ids
export const SKILLS = [
  // ---- BLADE ----
  { id: 'sharp_edge', branch: 'blade', tier: 1, cost: 1, requires: [], name: 'Sharp Edge', desc: 'All weapon damage +10%.' },
  { id: 'deep_cuts', branch: 'blade', tier: 1, cost: 1, requires: [], name: 'Deep Cuts', desc: 'Heavy attacks stagger enemies 50% more.' },
  { id: 'wind_charm_s', branch: 'blade', tier: 1, cost: 1, requires: [], name: 'Steady Breath', desc: 'Maximum stamina +25.' },
  { id: 'blade_storm', branch: 'blade', tier: 2, cost: 2, requires: ['sharp_edge'], name: 'Blade Storm', desc: 'Light combos extend by one hit with every weapon.' },
  { id: 'cutting_focus', branch: 'blade', tier: 2, cost: 2, requires: ['deep_cuts'], name: 'Cutting Focus', desc: 'Critical damage +50%. Ripostes always crit.' },
  { id: 'unbreakable', branch: 'blade', tier: 2, cost: 2, requires: ['wind_charm_s'], name: 'Unbreakable', desc: 'Blocking costs 40% less stamina; you no longer flinch from light hits.' },
  { id: 'executioner', branch: 'blade', tier: 3, cost: 3, requires: ['blade_storm', 'cutting_focus'], name: 'Executioner', desc: 'Finishers execute at 40% health and restore 15% HP. +8% damage.' },
  // ---- SHADOW ----
  { id: 'fleet_foot', branch: 'shadow', tier: 1, cost: 1, requires: [], name: 'Fleet Foot', desc: 'Movement speed +15%.' },
  { id: 'wind_step', branch: 'shadow', tier: 1, cost: 1, requires: [], name: 'Wind Step', desc: 'Dodge roll costs 30% less stamina and lasts longer.' },
  { id: 'silent_step', branch: 'shadow', tier: 1, cost: 1, requires: [], name: 'Silent Step', desc: 'Enemies notice you 30% later. Footsteps make no sound.' },
  { id: 'swift_blade', branch: 'shadow', tier: 2, cost: 2, requires: ['fleet_foot'], name: 'Swift Blade', desc: 'Attack speed +15%.' },
  { id: 'phantom_dash', branch: 'shadow', tier: 2, cost: 2, requires: ['wind_step'], name: 'Phantom Dash', desc: 'Dodging through an attack slows time briefly and refunds stamina.' },
  { id: 'assassins_art', branch: 'shadow', tier: 2, cost: 2, requires: ['silent_step'], name: "Assassin's Art", desc: 'Attacks from behind deal +100% damage.' },
  { id: 'thousand_cuts', branch: 'shadow', tier: 3, cost: 3, requires: ['swift_blade', 'phantom_dash'], name: 'Thousand Cuts', desc: 'Every 4th combo hit becomes a blur flurry hitting twice.' },
  // ---- SPIRIT ----
  { id: 'inner_fire', branch: 'spirit', tier: 1, cost: 1, requires: [], name: 'Inner Fire', desc: 'Spirit gauge gains +25%.' },
  { id: 'meditation', branch: 'spirit', tier: 1, cost: 1, requires: [], name: 'Meditation', desc: 'Regenerate 1.5% health per second out of combat; stamina regen +25%.' },
  { id: 'aegis', branch: 'spirit', tier: 1, cost: 1, requires: [], name: 'Aegis', desc: 'Parry window doubled. Perfect parries restore health.' },
  { id: 'spirit_blade_s', branch: 'spirit', tier: 2, cost: 2, requires: ['inner_fire'], name: 'Spirit Blade', desc: 'Unlocks the Spirit Wave combat art — a crescent of spectral steel.' },
  { id: 'tempest_s', branch: 'spirit', tier: 2, cost: 2, requires: ['meditation'], name: 'Tempest', desc: 'Unlocks the Tempest art — a spinning storm that shears all around you.' },
  { id: 'iai_s', branch: 'spirit', tier: 2, cost: 2, requires: ['aegis'], name: 'Iai Strike', desc: 'Unlocks the Iai art — a blinding sheathed dash-cut.' },
  { id: 'sakura_blessing', branch: 'spirit', tier: 3, cost: 3, requires: ['spirit_blade_s', 'tempest_s'], name: "Sakura's Blessing", desc: 'Killing enemies restores 4% health. Healing items +50% effective.' },
];

export const SKILL_MAP = Object.fromEntries(SKILLS.map(s => [s.id, s]));

// Active combat arts (equipped to X / C slots once unlocked)
export const ARTS = {
  art_spirit_wave: {
    id: 'art_spirit_wave', skill: 'spirit_blade_s', name: 'Spirit Wave', icon: '🌙', jp: '霊波',
    desc: 'Launch a crescent of spectral steel that cuts down all in its path.',
    spiritCost: 35, cooldown: 5,
  },
  art_tempest: {
    id: 'art_tempest', skill: 'tempest_s', name: 'Tempest', icon: '🌀', jp: '旋風',
    desc: 'Spin in a storm of steel, striking everything around you twice.',
    spiritCost: 45, cooldown: 9,
  },
  art_iai: {
    id: 'art_iai', skill: 'iai_s', name: 'Iai Strike', icon: '⚡', jp: '居合',
    desc: 'A sheathed dash-cut that closes distance and impales with lethal precision.',
    spiritCost: 30, cooldown: 7,
  },
  art_sakura: {
    id: 'art_sakura', skill: 'sakura_blessing', name: 'Sakura\'s Breath', icon: '🌸', jp: '桜の息吹',
    desc: 'Blossoms spiral around you, restoring health over 6 seconds.',
    spiritCost: 50, cooldown: 20,
  },
};