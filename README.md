# 影 SHADOWS OF THE FORGOTTEN EMPIRE

A complete, playable **2D top-down samurai action-adventure** that runs entirely in the
browser — no build step, no external assets, no CDN, and **no 3D of any kind**.
Every sprite, tile, portrait, particle and sound is generated procedurally at runtime:
characters and props are painted into pixel-art sprite sheets on offscreen canvases,
the world is a painted terrain canvas plus y-sorted sprite layers, and all audio is
WebAudio synthesis. A fixed top-down camera with smooth follow keeps the action framed.

## Play

```bash
node serve.js          # → http://localhost:8080
# or: PORT=3000 node serve.js
```

Then open the URL in a modern browser and press **New Game**.
Audio starts after your first click/keypress, as browsers require.
(The game must be served over HTTP — ES modules don't load from `file://`.)

## Controls

| Action | Input |
| --- | --- |
| Move / Sprint | WASD / hold Shift |
| Aim / Face | Mouse cursor (the ronin faces your cursor) |
| Light attack / Heavy attack | Left click / Right click |
| Parry / Block | Q (tap Q just before a blow lands for a perfect parry) |
| Dodge roll | F |
| Jump | Space |
| Spirit Arts | X / C (unlocked via the skill tree) |
| Quick items | 1–4 · Quick heal: R · Kunai: throw from inventory |
| Interact | E |
| Lock-on target | Tab (cursor-free combat assist) |
| Inventory / Skills / Journal / Map | I / K / J / M |
| Pause | Esc |

Gamepads are supported (left stick move, right stick aim, A jump, X light, Y heavy,
B roll, RT block, LT art, Start pause).

## What's inside

- **World** — one continuous 900×900 painted island: Hinomura village, cherry-blossom
  fields, bamboo groves, mountain shrines, snow peaks, the Emberdeep caves, the
  Forgotten Empire's castle with curtain walls, gate towers and a keep, plus two
  underground dungeons and secret passages. Dynamic day/night cycle, six weathers,
  fog, wind, lightning, falling sakura/rain/snow, fireflies, lantern and fire light.
- **Rendering** — strictly 2D: a baked terrain canvas, y-sorted sprite layers for
  props and actors, an additive glow pass, and a half-res lighting buffer that
  punches warm light pools out of the night mask. Camera shake, hit-stop and
  slow-motion finishers on top. No WebGL, no meshes, no perspective.
- **Combat** — light/heavy combos per weapon family (katana, dual blades, spear,
  odachi, club, fists) with distinct move sets, timed parries with ripostes, dodge
  rolls with i-frames, finishers, four spirit arts, stagger and poise systems,
  sword-trail arcs and spark/blood particles.
- **Enemies & bosses** — 9 enemy archetypes with distinct AI (melee, duelist,
  skirmisher, beast, caster, brute; undead revive once) and 4 multi-phase bosses with
  cinematic intros: Kagami the Mirror Shogun, Ganrin the Oni Lord, Fubuki the Snow
  Queen, and the final boss with a branching ending choice.
- **Story** — 6 chapters (~33 objectives) with dialogue trees, side quests
  (merchant crates, grave lanterns, lost scrolls, the Trial of Embers, a cat),
  8 memory-shard lore collectibles, 18 achievements, meaningful choices.
- **Progression** — XP/levels, 21-node skill tree (Blade / Shadow / Spirit),
  weapon upgrades at the forge, armor & charms, gold economy, merchants.
- **Features** — animated main menu, character creator with a live 2D portrait
  preview, 3 save slots + auto-save at shrines, checkpoints, fast travel, world map
  with quest markers, quest journal, inventory/equipment screens, settings (volumes,
  sensitivity, quality, difficulty), achievements, toasts, damage numbers,
  screen shake, hit-stop.

## Project layout

```
index.html          UI shell + screens (HUD, menus, dialogue, journal, map…)
css/style.css       full ink/vermilion/gold theme
src/
  main.js           entry point: boots the Game, restores settings
  game.js           orchestrator: state machine, loop, camera, quests, bosses, saves
  gfx.js            2D renderer core: Camera2D, layer pipeline, lighting buffer
  sprites.js        procedural pixel-art bakery: characters, props, sprite sheets
  actor.js          SpriteActor: poses, animation tracks, weapons, sword trails
  vec.js            Vec3/Vec2 + color math (y is visual height only)
  world.js          terrain painting, villages, forests, caves, castle, props
  player.js         samurai controller: movement, combos, parry, progression
  enemies.js        enemy AI: 12 attack types, boss phases, stagger/revive
  npcs.js           NPC appearances + behavior
  effects.js        particles, sword trails, projectiles, damage numbers
  weather.js        day/night, weather, lightning, petals/rain/snow, fireflies
  ui.js             screens, HUD, maps, dialogue, shop/forge, creation preview
  input.js          keyboard/mouse/gamepad (cursor aim, no pointer lock)
  audio.js          WebAudio music (koto/taiko/shakuhachi) + SFX bank + ambience
  save.js           settings + 3 save slots (localStorage)
  util.js           math/noise/RNG helpers
  data/             items, skills, bestiary, quests & dialogue; baked level data
serve.js            zero-dependency static server
tools/smoke/        (dev) headless smoke tests — stub the DOM, need no browser
tools/render-preview.mjs  (dev) renders real PNG frames headlessly via @napi-rs/canvas
```

## Dev notes

- No bundler and no import map: plain ES modules, zero runtime dependencies.
- `npm test` runs the three headless harnesses (`t1` assets & actor bakes,
  `t2` gameplay simulation, `t3` story walk-through & save round-trip).
- `node tools/render-preview.mjs [outdir]` boots the real game headlessly and
  writes 14 PNG frames (village day/dusk/night, sakura, bamboo, storm shrine,
  snow pass, castle gate, combat, boss arena, dungeons, menu) for visual QA.
  It uses the `@napi-rs/canvas` devDependency; the game itself needs nothing.
- Save data lives in `localStorage` under `sote_save_*` / `sote_meta` / `sote_settings`.