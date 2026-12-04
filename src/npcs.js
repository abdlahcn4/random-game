// ============================================================
// npcs.js — villagers, merchants, the fox and the cat.
// Side-view idle animation, cages, dialogue hooks.
// ============================================================
import { bakeChar, CHARS } from './sprites.js';
import { SpriteActor } from './actor.js';
import { rand } from './util.js';

export const NPC_RIGS = {
  elder: { char: 'elder', scale: .95 },
  elder2: { char: 'monk', scale: 1 },
  merchant: { char: 'merchant', scale: 1 },
  kitsune: { char: 'kitsune', scale: .9, glow: true },
  cagedHunter: { char: 'hunter', scale: 1 },
  cagedHunter2: { char: 'elder', scale: .95 },
  guard: { char: 'guard', scale: 1 },
};

export class NPC {
  constructor(game, id, x, y, opts = {}) {
    this.game = game;
    this.id = id;
    this.isNPC = true;
    const rig = NPC_RIGS[id] || NPC_RIGS.guard;
    this.rigDef = rig;
    this.pos = { x, y };
    this.set = bakeChar(rig.char, {}, rig.scale);
    this.actor = new SpriteActor(this.set, x, y, { facing: opts.facing || 1, maxSpeed: 0 });
    this.actor.noGravity = true;
    this.trapped = !!opts.trapped;
    this.cageId = opts.cageId || null;
    this.float = !!rig.glow;
    this.baseYaw = 0;
    this.talked = false;
    this.floatPhase = rand(0, 6);
  }
  get center() { return { x: this.pos.x, y: this.pos.y + .9 }; }
  update(dt, game) {
    if (this.float) {
      this.pos.y += Math.sin(game.time * 1.8 + this.floatPhase) * .5 * dt;
      this.actor.pos.y = this.pos.y;
    }
    this.actor.update(dt, game.time);
  }
  draw(ctx, gfx) {
    if (this.float) gfx.addLight(this.pos.x, this.pos.y + 1, 4, 0xff8844, .5, .4);
    this.actor.draw(ctx, gfx);
  }
}

// static interactable critters (cat on the shrine, cages)
export const CRITTER_PROPS = { cat: 'cat', cage: 'trapCage' };