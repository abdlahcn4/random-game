# CURSE OF THE LAST SAMURAI

A strictly-2D side-scrolling pixel-art samurai action-adventure. HTML5 Canvas,
plain JavaScript (ES modules), no engines, no 3D of any kind — every sprite,
tile, particle and light is painted in 2D at runtime.

Your village burned. A masked warrior stole **Kiyomaru, the Pure Blade** — the
sword that keeps the kingdom's shadow shut. Ten years later you climb out of
the ash with a worn katana and a name you remember too well.

## Run it

```bash
node serve.js          # zero-dependency static server
# open http://localhost:8080
```

(Any static server works; ES modules require HTTP, not `file://`.)

## Controls

| Key | Action |
|---|---|
| `A` / `D` | move (hold to run) |
| `SPACE` | jump / **double jump** |
| `J` | light attack (3-hit chain) |
| `K` | heavy attack (in air: plunge slam) |
| `SHIFT` | dodge roll (i-frames) |
| `L` | spirit art (Crescent Wave / Iai Thrust) |
| `Q` | block — tap at the right moment to **parry** |
| `E` | interact (talk, open, dig, travel) |
| `I` | inventory · `ESC` pause |

## What's in the box

- **Six regions**: Forgotten Village → Bamboo Forest → Crimson Temple →
  Frozen Mountains → Cursed Castle → Shadow Realm. Each with its own palette,
  parallax backdrop, terrain, music track, weather and enemy mix.
- **Six bosses** with multi-phase health bars, dramatic intros, arena locks
  and unique move sets (charges, slams, barrages, blizzards, blinks, summons).
- **Combat**: light chains, heavy attacks, air attacks, dash attacks,
  perfect parries that stagger foes, critical hits, hit-stop, screen shake,
  sword trails, sparks and blood.
- **Seven weapons** (from the Worn Katana to Kiyomaru) with distinct damage,
  speed and effects (drain, burn, phase), plus armor sets, masks and charms.
- **Progression**: XP/levels, a 15-node skill tree in three branches,
  coin economy, chest loot, forge upgrades, side quests, hidden treasures.
- **Quests**: a six-chapter main story tracked on-screen, plus five side
  quests (the village cat, caged villagers, buried fortunes…).
- **Atmosphere**: day/night cycle, rain/storm/snow/fog, falling leaves and
  petals, fireflies, lightning, half-res dynamic lighting, per-region
  synthesized Japanese-scale music (WebAudio, no asset files).
- **Save/load**: shrine checkpoints, autosave, settings persistence.

## Tests

```bash
npm test    # headless smoke suite: boots the real game, walks the whole
            # story, exercises combat/save/load, renders QA PNGs
npm run render -- snow /tmp/shot.png   # single-region PNG render
```

The smoke suite stubs the DOM and uses `@napi-rs/canvas` (dev dependency) to
bake sprites and render frames headlessly.

## Layout

```
index.html          menu / HUD / inventory / dialogue DOM
css/style.css       samurai ink-and-lacquer interface theme
src/main.js         boot
src/game.js         state machine, regions, combat resolution, bosses, save
src/player.js       movement, combos, parry, spirit arts, progression
src/actor.js        shared side-view platformer physics + animation state
src/enemies.js      12 mob archetypes + 6 multi-phase bosses
src/world.js        six region builders, terrain pre-render, parallax
src/sprites.js      runtime pixel-art sprite bakery (all characters)
src/props.js        runtime pixel-art props (houses, torches, chests…)
src/effects.js      particles, sword trails, projectiles, hit-stop
src/weather.js      day/night, rain, snow, fog, leaves, fireflies, lightning
src/gfx.js          canvas renderer: camera, layers, lighting, tints
src/audio.js        WebAudio synth: 12 music tracks + ambient + SFX
src/ui.js           DOM interface (HUD, menus, inventory, shop, forge)
src/quests.js       main chapters + side quests
src/npcs.js         villagers, merchant, fox, caged hunters
src/save.js         localStorage saves + settings
tools/              headless smoke test + PNG renderer
serve.js            static file server
```