// ============================================================
// npcs.js — friendly NPCs: 2D sprite actors with idle life,
// facing, bows and interaction hooks. No 3D.
// ============================================================
import { NPC_DEFS } from './data/quests.js';
import { SpriteActor } from './actor.js';
import { bakePlayer, getProp } from './sprites.js';
import { Vec3 } from './vec.js';
import { clamp, dampAngle, rand, chance } from './util.js';

const NPC_RIGS = {
  elder: { char: 'elder', scale: .92 },
  genzo: { char: 'genzo', scale: 1.12 },
  akemi: { char: 'akemi', scale: .95 },
  kitsune_spirit: { char: 'kitsune_spirit', scale: 1, glow: true },
  hunter_chief: { char: 'hunter_chief', scale: 1.08 },
  gravedigger: { char: 'gravedigger', scale: .95 },
  child: { char: 'child', scale: .68 },
  monk: { char: 'monk', scale: 1.02 },
  guard: { char: 'guard', scale: 1.02, weapon: 'spear' },
  hunter: { char: 'hunter', scale: .95 },
};

export class NPC {
  constructor(game, id, x, z, yaw = 0) {
    this.game = game;
    this.id = id;
    this.def = NPC_DEFS[id] || { name: id, jp: '', portrait: '人' };
    this.pos = new Vec3(x, 0, z);
    this.baseYaw = yaw;
    this.yaw = yaw;
    this.radius = .45;
    this.isPlayer = false;
    const ro = NPC_RIGS[id] || NPC_RIGS.guard;
    this.set = bakePlayer(ro.char);
    this.rig = new SpriteActor(this.set, x, z, { yaw, build: 'human', glowEyes: !!ro.glow });
    this.rig.pos = this.pos;   // shared reference so draws follow the NPC
    if (ro.weapon) this.rig.setWeapon({ type: ro.weapon }, 'R');
    if (ro.glow) this.rig.aura = 0xff8844;
    this.float = !!ro.glow;
    this.bowT = rand(4, 12);
    this.trapped = id === 'hunter' && !game.quests.flags.hunterFreed;
    this.mochi = null;
  }
  get center() { return new Vec3(this.pos.x, this.pos.y + 1, this.pos.z); }
  get alive() { return true; }

  update(dt, game) {
    const p = game.player;
    const d = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
    // face player when close
    if (d < 7 && p.alive) {
      const ty = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
      this.yaw = dampAngle(this.yaw, ty, 3, dt);
    } else if (d >= 7) {
      this.yaw = dampAngle(this.yaw, this.baseYaw, 1, dt);
    }
    // occasional bow / gesture
    this.bowT -= dt;
    if (this.bowT <= 0 && !this.rig.isAnimating()) {
      this.bowT = rand(8, 20);
      if (chance(.4)) this.rig.play('bow', 2);
    }
    this.rig.move.speed = 0;
    this.rig.pos.y = this.float ? .3 + Math.sin(game.time * 1.6) * .12 : 0;
    this.rig.root.rotation.y = this.yaw;
    this.rig.update(dt, game.time);
  }

  draw(ctx, gfx) {
    this.rig.draw(ctx, gfx);
  }
}