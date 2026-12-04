# 影 SHADOWS OF THE FORGOTTEN EMPIRE

A complete, playable 3D third-person samurai action-adventure that runs entirely in the
browser — no build step, no external assets, no CDN. Every model, texture, animation and
sound is generated procedurally at runtime (Three.js geometry + WebAudio synthesis).

## Play

```bash
node serve.js          # → http://localhost:8080
# or: PORT=3000 node serve.js
```

Then open the URL in a modern browser (WebGL2 recommended) and press **New Game**.
Audio starts after your first click/keypress, as browsers require.

## Controls

| Action | Input |
| --- | --- |
| Move / Sprint | WASD / hold Shift |
| Camera | Mouse (click canvas to capture) |
| Light attack / Heavy attack | Left click / Right click |
| Parry / Block | Q (tap Q just before a blow lands for a perfect parry) |
| Dodge roll | F |
| Jump | Space |
| Spirit Arts | X / C (unlocked via the skill tree) |
| Quick items | 1–4 · Quick heal: R · Kunai: throw from inventory |
| Interact | E |
| Inventory / Skills / Journal / Map | I / K / J / Tab |
| Pause | Esc |

Gamepads are supported (left stick move, right stick look, A jump, X light, Y heavy,
B roll, RT block, LT art, Start pause).

## What's inside

- **World** — one continuous 900×900 map: Hinomura village, cherry-blossom fields,
  bamboo groves, mountain shrines, snow peaks, the Emberdeep caves, the Forgotten
  Empire's castle, plus two underground dungeon spheres with secret passages.
  Dynamic day/night cycle, six weathers, fog, wind, lightning, falling sakura/rain/snow.
- **Combat** — light/heavy combos per weapon family (katana, dual blades, spear,
  odachi, club, fists), timed parries with slow-motion ripostes, dodge rolls with
  i-frames, finishers, four spirit arts, stagger and poise systems.
- **Enemies & bosses** — 9 enemy archetypes with distinct AI (melee, duelist,
  skirmisher, beast, caster, brute; undead revive once) and 4 multi-phase bosses with
  cinematic intros: Kagami the Mirror Shogun, Ganrin the Oni Lord, Fubuki the Snow
  Queen, and the final boss with a branching ending choice.
- **Story** — 6 chapters (~33 objectives) with dialogue trees, side quests
  (merchant crates, grave lanterns, lost scrolls, the Trial of Embers, a cat),
  8 memory-shard lore collectibles, 18 achievements, meaningful choices.
- **Progression** — XP/levels, 21-node skill tree (Blade / Shadow / Spirit),
  weapon upgrades at the forge, armor & charms, gold economy, merchants.
- **Features** — animated main menu, character creator, 3 save slots + auto-save at
  shrines, checkpoints, fast travel, world map with quest markers, quest journal,
  inventory/equipment screens, settings (volumes, sensitivity, quality, difficulty),
  checkpoints, achievements, toasts, damage numbers, screen shake, hit-stop.

## Project layout

```
index.html          UI shell + screens (HUD, menus, dialogue, journal, map…)
css/style.css       full ink/vermilion/gold theme
vendor/             three.js r160 (module build, vendored — no CDN)
src/
  main.js           entry point: boots the Game, restores settings
  game.js           orchestrator: state machine, loop, camera, quests, bosses, saves
  world.js          procedural terrain, villages, forests, caves, castle, props
  player.js         samurai controller: movement, combos, parry, progression
  enemies.js        enemy AI: 12 attack types, boss phases, stagger/revive
  npcs.js           NPC appearances + behavior
  rig.js            procedural character rigs, poses, weapon models
  effects.js        particles, sword trails, projectiles, damage numbers
  weather.js        day/night, sky shader, weather, lightning, lantern budget
  ui.js             screens, HUD, maps, dialogue, shop/forge, creation preview
  input.js          keyboard/mouse/pointer-lock/gamepad
  audio.js          WebAudio music (koto/taiko/shakuhachi) + SFX bank + ambience
  save.js           settings + 3 save slots (localStorage)
  util.js           math/noise/RNG helpers
  data/             items, skills, bestiary, quests & dialogue (all original)
serve.js            zero-dependency static server
tools/              (dev) headless smoke tests — not needed to play
```

## Dev notes

- No bundler: plain ES modules + an import map (`three` → `./vendor/three.module.js`).
- `tools/smoke/` contains the headless test harnesses used during development
  (module linking, data integrity, world build, full gameplay simulation, story
  walk-through). Run with `node tools/smoke/t1.mjs` etc. — they stub the DOM and
  require no browser.
- Save data lives in `localStorage` under `sote_save_*` / `sote_meta` / `sote_settings`.