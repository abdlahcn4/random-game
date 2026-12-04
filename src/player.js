// ============================================================
// player.js — the last samurai: movement, combos, parry, roll,
// spirit arts, progression and equipment. Side-view platformer
// controller on the shared actor.
// ============================================================
import { Vec2 } from './vec.js';
import { clamp, clamp01, damp, rand, lerp } from './util.js';
import { bakeChar, CHARS, WEAPON_ART } from './sprites.js';
import { SpriteActor, ATTACKS, MOVE, GRAVITY } from './actor.js';
import { WEAPONS, ARMOR, SKILLS } from './data/defs.js';

export class Player {
  constructor(game, appearance = {}, name = 'Ronin', origin = 'swordsmith') {
    this.game = game;
    this.name = name;
    this.origin = origin;
    this.appearance = {
      gender: appearance.gender ?? 'male',
      hairStyle: appearance.hairStyle ?? 'topknot',
      face: appearance.face ?? 'scar',
      armorColor: appearance.armorColor ?? 0x2c3a4a,
      trimColor: appearance.trimColor ?? 0xc8321e,
      cloakColor: appearance.cloakColor ?? 0x5a1810,
      skin: appearance.skin ?? 0xc99a6a,
    };
    const pal = {
      skin: this.appearance.skin, hair: 0x181210, hairStyle: this.appearance.hairStyle,
      armor: this.appearance.armorColor, trim: this.appearance.trimColor,
      cloth: this.appearance.armorColor, cloak: this.appearance.cloakColor,
      helmet: 'kasa', kasaColor: 0x8a7248, weapon: 'katana',
    };
    this.set = bakeChar('ronin', pal, this.appearance.gender === 'female' ? .95 : 1.02);
    const sp = game.world?.current?.spawn || { x: 2, y: 1 };
    this.actor = new SpriteActor(this.set, sp.x, sp.y, { maxSpeed: MOVE.run, maxJumps: 2, weaponType: 'katana' });
    this.actor.onLand = v => {
      if (v < -8) this.game.fx.dust(this.actor.pos, 8);
      this._landVel = v;
    };
    this.pos = this.actor.pos;
    this.rig = this.actor;
    this.isPlayer = true;
    // ---- progression ----
    this.level = 1; this.xp = 0; this.skillPoints = 0;
    this.gold = 80;
    this.ownedSkills = new Set();
    this.ownedWeapons = { katana: 0 };
    this.ownedItems = { healing_sake: 2, mochi: 0 };
    this.ownedGear = {};
    this.equipment = { weapon: 'katana', helm: 'kasa', body: 'travel_kimono', cloak: 'ash_cloak', charm1: null, charm2: null };
    this.art = 'wave';
    // ---- vitals ----
    this.recalcStats(true);
    this.hp = this.maxHp; this.stamina = this.maxStamina; this.spirit = 0;
    this.dead = false;
    this.reviveUsed = false;
    this.burnT = 0;
    this._moveHoldT = 0;
    this._lastDir = 0;
    this._hitT = 0;
    this._interactT = 0;
  }

  get hurtbox() { return this.actor.hurtbox; }
  get alive() { return !this.dead; }
  get center() { return this.actor.center; }

  // ---------- stats ----------
  recalcStats(full = false) {
    const sk = id => this.ownedSkills.has(id) ? SKILLS[id].effect : null;
    let dmgPct = 0, speedPct = 0, maxHpBonus = 0, maxStamBonus = 0, def = 0;
    let critMul = 1.8, coinPct = 0, jumpPct = 0;
    this.flags = { doubleJump: true, dashAttack: false, rollPlus: false, art: null, secondWind: false, airDash: false, burnOnHit: false, spiritGain: 0 };
    for (const id of this.ownedSkills) {
      const e = SKILLS[id]?.effect;
      if (!e) continue;
      if (e.dmgPct) dmgPct += e.dmgPct;
      if (e.speedPct) speedPct += e.speedPct;
      if (e.maxHp) maxHpBonus += e.maxHp;
      if (e.maxStam) maxStamBonus += e.maxStam;
      if (e.crit) critMul = e.crit;
      if (e.coinPct) coinPct += e.coinPct;
      if (e.jump) jumpPct += e.jump;
      if (e.dashAttack) this.flags.dashAttack = true;
      if (e.roll) this.flags.rollPlus = true;
      if (e.art) this.flags.art = e.art;
      if (e.secondWind) this.flags.secondWind = true;
      if (e.airDash) this.flags.airDash = true;
      if (e.burnOnHit) this.flags.burnOnHit = true;
      if (e.spiritGain) this.flags.spiritGain = e.spiritGain;
    }
    for (const slot of ['helm', 'body', 'cloak', 'charm1', 'charm2']) {
      const g = this.equipment[slot] ? ARMOR[this.equipment[slot]] : null;
      if (!g) continue;
      def += g.def || 0;
      if (g.maxHp) maxHpBonus += g.maxHp;
      if (g.stamina) maxStamBonus += g.stamina;
      if (g.dmgPct) dmgPct += g.dmgPct;
      if (g.coinPct) coinPct += g.coinPct;
      if (g.jump) jumpPct += g.jump;
      if (g.burnOnHit) this.flags.burnOnHit = true;
      if (g.spiritGain) this.flags.spiritGain = g.spiritGain;
    }
    if (this.origin === 'swordsmith') dmgPct += 10;
    const prevMax = this.maxHp;
    this.defPct = def * .03;
    this.dmgPct = dmgPct;
    this.critMul = critMul;
    this.coinPct = coinPct;
    this.speedMul = 1 + speedPct / 100;
    this.maxHp = 100 + (this.level - 1) * 12 + maxHpBonus + (this.origin === 'temple' ? 15 : 0);
    this.maxStamina = 100 + (this.level - 1) * 5 + maxStamBonus;
    this.jumpMul = 1 + jumpPct * .06;
    if (full || this.maxHp > (prevMax || 0)) { /* hp clamped by caller */ }
    this.hp = Math.min(this.hp, this.maxHp);
    this.stamina = Math.min(this.stamina, this.maxStamina);
    this.actor.maxSpeed = MOVE.run * this.speedMul;
  }

  weapon() { return WEAPONS[this.equipment.weapon] || WEAPONS.katana; }
  attackDamage() {
    const w = this.weapon();
    const up = 1 + (this.ownedWeapons[this.equipment.weapon] || 0) * .12;
    return w.dmg * up * (1 + this.dmgPct / 100) * (1 + (this.level - 1) * .04);
  }

  // ---------- input-driven update ----------
  update(dt, input, game) {
    const a = this.actor;
    if (this.dead) { a.update(dt, game.time); return; }
    this._hitT = Math.max(0, this._hitT - dt);
    if (this.burnT > 0) {
      this.burnT -= dt;
      if ((this._burnTick = (this._burnTick || 0) - dt) <= 0) {
        this._burnTick = .5;
        this.takeHitRaw(3, 0, 'burn');
        game.fx.spawnBurst(this.center, { count: 4, color: 0xff6622, speed: 3, size: .18, life: .4, glow: true });
      }
    }

    const left = input.isDown('KeyA') || input.isDown('ArrowLeft');
    const right = input.isDown('KeyD') || input.isDown('ArrowRight');
    const dir = (right ? 1 : 0) - (left ? 1 : 0);

    // run-up: hold a direction to accelerate from walk to run
    if (dir !== 0 && dir === this._lastDir) this._moveHoldT += dt; else this._moveHoldT = 0;
    this._lastDir = dir;
    const running = this._moveHoldT > .3;
    const targetSpeed = dir * (running ? MOVE.run : MOVE.walk) * this.speedMul;

    const locked = a.attack || this._hitT > 0 || a.state === 'death';
    const accel = a.grounded ? 46 : 26;
    if (!locked) {
      if (dir !== 0 && a.rollT <= 0) {
        a.vel.x += clamp(targetSpeed - a.vel.x, -accel * dt, accel * dt);
        if (!a.attack) a.facing = dir;
      } else if (a.rollT <= 0) {
        a.vel.x += clamp(0 - a.vel.x, -MOVE.friction * dt, MOVE.friction * dt);
      }
    } else if (a.grounded) {
      a.vel.x += clamp(0 - a.vel.x, -MOVE.friction * 1.4 * dt, MOVE.friction * 1.4 * dt);
    }

    // block
    const wantBlock = (input.isDown('KeyQ') || input.mouseDown(2)) && a.grounded && !a.attack && a.rollT <= 0;
    if (wantBlock && !a.blocking) a.beginBlock();
    if (!wantBlock && a.blocking) a.endBlock();
    a.blocking = wantBlock;

    // jump (buffered + coyote + double)
    if (input.wasPressed('Space') || input.wasPressed('KeyW') || input.wasPressed('ArrowUp')) this._jumpBuf = MOVE.jumpBuffer;
    if (this._jumpBuf > 0) this._jumpBuf -= dt;
    if (this._jumpBuf > 0 && !locked && a.rollT <= 0) {
      if (a.grounded || a.coyote > 0) {
        a.vel.y = MOVE.jump * this.jumpMul;
        a.grounded = false; a.coyote = 0; a.jumpsUsed = 1;
        this._jumpBuf = 0;
        game.audio.sfx('jump');
        game.fx.dust(a.pos, 4);
      } else if (a.jumpsUsed < a.maxJumps) {
        a.vel.y = MOVE.jump * .92 * this.jumpMul;
        a.jumpsUsed++;
        this._jumpBuf = 0;
        game.audio.sfx('jump');
        game.fx.spawnBurst({ x: a.pos.x, y: a.pos.y - .2 }, { count: 8, color: 0xd8d2c2, speed: 3, size: .16, life: .3, glow: false, grav: -2 });
      }
    }
    // variable jump height
    if (a.vel.y > 0 && !(input.isDown('Space') || input.isDown('KeyW') || input.isDown('ArrowUp'))) a.vel.y *= .86;

    // roll / dodge
    if (input.wasPressed('ShiftLeft') || input.wasPressed('ShiftRight')) {
      if (a.startRoll(dir || a.facing)) {
        a.vel.x = (dir || a.facing) * MOVE.rollSpeed * this.speedMul * (this.flags.rollPlus ? 1.15 : 1);
        game.audio.sfx('roll');
      }
    }
    if (a.rollT > 0 && a.grounded) a.vel.x = damp(a.vel.x, (dir || a.facing) * MOVE.rollSpeed * this.speedMul * .8, 6, dt);

    // attacks
    const stam = this.stamina;
    if (!locked && a.rollT <= 0 && !a.blocking) {
      if (input.wasPressed('KeyJ')) {
        if (a.rollT > 0 && this.flags.dashAttack) this._tryAttack('dash');
        else if (!a.grounded) this._tryAttack('air');
        else this._lightChain();
      }
      if (input.wasPressed('KeyK')) {
        if (!a.grounded) { a.vel.y = -20; this._plunge = true; this._tryAttack('heavy'); }
        else this._tryAttack('heavy');
      }
      if (input.wasPressed('KeyL')) this._trySpecial(game);
    }
    // attack during roll -> dash attack
    if (a.rollT > 0 && this.flags.dashAttack && input.wasPressed('KeyJ')) this._tryAttack('dash');

    // plunge landing slam
    if (this._plunge && a.grounded) {
      this._plunge = false;
      game.fx.shake(5, .35);
      game.fx.rings.spawn(a.pos, { color: 0xffe9b0, maxR: 3.4, dur: .4 });
      game.fx.dust(a.pos, 14);
      game.damageEnemiesInBox({ x: a.pos.x - 2.4, y: a.pos.y, w: 4.8, h: 2 }, this.attackDamage() * 1.4, 6);
      game.audio.sfx('slam');
    }

    // physics
    if (!a.noGravity) a.vel.y += GRAVITY * dt * (a.vel.y < 0 && !a.grounded ? 1.25 : 1);
    const landed = a.stepPhysics(dt, game.world.level);
    if (landed) { a.jumpsUsed = 0; }
    a.update(dt, game.time);
    a.setStateFromInput({ moveX: dir }, dt);

    // stamina regen
    if (!a.attack && a.rollT <= 0) this.stamina = Math.min(this.maxStamina, this.stamina + 26 * dt);
    // spirit gain over time when hurt recently
    this._interactT += dt;
  }

  _lightChain() {
    const a = this.actor;
    const next = a.chain >= 2 ? 0 : a.chain + 1;
    const track = next === 0 ? 'atk1' : next === 1 ? 'atk2' : 'atk3';
    if (this._tryAttack(track)) { a.chain = next; a.chainT = .7; }
  }

  _tryAttack(track) {
    const def = ATTACKS[track];
    if (!def) return false;
    if (this.stamina < def.stam) { this.game.ui.toast('Out of breath', '', 'warn', 900); return false; }
    const ok = this.actor.startAttack(track);
    if (ok) {
      this.stamina -= def.stam;
      this.game.audio.sfx(track === 'heavy' ? 'swingHeavy' : 'swing');
    }
    return ok;
  }

  _trySpecial(game) {
    const art = this.flags.art || 'wave';
    if (this.spirit < 30) { game.ui.toast('Spirit too low', 'Land blows and parries to build spirit', 'warn', 1200); return; }
    this.spirit -= 30;
    const a = this.actor;
    if (art === 'iai') {
      a.startAttack('dash');
      a.vel.x = a.facing * 16;
      a.iFrames = .3;
      game.fx.spawnBurst(this.center, { count: 20, color: 0x88d8e8, speed: 7, size: .24, life: .5, glow: true });
      game.damageEnemiesInBox({ x: a.pos.x + (a.facing > 0 ? 0 : -7), y: a.pos.y, w: 7, h: 2.2 }, this.attackDamage() * 2.2, 8);
      game.fx.shake(4, .3);
      game.audio.sfx('iai');
    } else {
      a.startAttack('special');
      game.fx.rings.spawn({ x: a.pos.x + a.facing * 1.6, y: a.pos.y + 1 }, { color: 0x88d8e8, maxR: 3.6, dur: .45 });
      game.damageEnemiesInBox({ x: a.pos.x + (a.facing > 0 ? .4 : -3.6), y: a.pos.y - .4, w: 3.2, h: 2.6 }, this.attackDamage() * 1.8, 7);
      game.audio.sfx('wave');
    }
    game.fx.setTimeScale(.35);
    setTimeout(() => game.fx.setTimeScale(1), 220);
  }

  // ---------- damage ----------
  takeHit(dmg, dir = 1, type = 'light') {
    const a = this.actor;
    if (this.dead) return 'dead';
    if (a.iFrames > 0 || a.rollT > 0) return 'miss';
    if (a.blocking) {
      if (a.parryT > 0) return 'parry';
      // normal block: chip + stamina
      this.stamina -= dmg * 1.2;
      if (this.stamina < 0) { this.stamina = 0; return 'guardbreak'; }
      this.takeHitRaw(dmg * .2, dir, 'block');
      this.game.fx.swordHit(this.center, { color: 0x8899aa });
      this.game.fx.damageNumber({ x: this.pos.x, y: this.pos.y + this.actor.h + .3 }, 'BLOCK', 'block');
      return 'block';
    }
    this.takeHitRaw(dmg * (1 - this.defPct), dir, type);
    return 'hit';
  }

  takeHitRaw(dmg, dir, type) {
    const a = this.actor;
    dmg = Math.max(1, Math.round(dmg));
    this.hp -= dmg;
    this._hitT = .3;
    a.takeHitVisual('#ff6655', .22);
    a.play('hit', .28);
    a.attack = null;
    if (dir) { a.vel.x = dir * 5; if (a.grounded) a.vel.y = 3; }
    this.spirit = Math.min(100, this.spirit + 6 + (this.flags.spiritGain || 0));
    this.game.fx.blood(this.center, dir > 0 ? Math.PI : 0);
    this.game.fx.damageNumber({ x: this.pos.x, y: this.pos.y + a.h + .3 }, '-' + dmg, 'hurt');
    this.game.fx.shake(3.5, .25);
    this.game.fx.hitStop(.05);
    this.game.audio.sfx('hurt');
    if (this.hp <= 0) {
      if (this.flags.secondWind && !this.reviveUsed) {
        this.reviveUsed = true;
        this.hp = Math.round(this.maxHp * .3);
        this.game.ui.toast('Second Wind', 'You refuse the dark', 'quest');
        this.game.fx.spawnBurst(this.center, { count: 30, color: 0x88d8e8, speed: 8, size: .3, life: .8, glow: true });
        return;
      }
      this.hp = 0;
      this.dead = true;
      a.play('death', 1.2);
      this.game.onPlayerDeath();
    }
  }

  addSpirit(v) { this.spirit = clamp(this.spirit + v, 0, 100); }
  addXp(v) {
    this.xp += v;
    let need = this._xpNeed();
    while (this.xp >= need) {
      this.xp -= need;
      this.level++;
      this.skillPoints++;
      this.recalcStats();
      this.hp = this.maxHp;
      this.game.ui.toast('Level ' + this.level, '+1 skill point', 'quest');
      this.game.fx.spawnBurst(this.center, { count: 26, color: 0xffd88a, speed: 7, size: .28, life: .8, glow: true });
      need = this._xpNeed();
    }
  }
  _xpNeed() { return Math.round(60 * Math.pow(1.35, this.level - 1)); }

  equipWeapon(id) {
    if (!this.ownedWeapons[id]) return false;
    this.equipment.weapon = id;
    this.actor.weaponType = WEAPONS[id].type;
    return true;
  }
  equipGear(id) {
    const g = ARMOR[id];
    if (!g) return false;
    this.ownedGear[id] = (this.ownedGear[id] || 0) + 1;
    const slot = g.slot === 'charm' ? (this.equipment.charm1 ? 'charm2' : 'charm1') : g.slot;
    this.equipment[slot] = id;
    this.recalcStats();
    return true;
  }
  unequipCharm(slot) { this.equipment[slot] = null; this.recalcStats(); }

  learnSkill(id) {
    const s = SKILLS[id];
    if (!s || this.ownedSkills.has(id) || this.skillPoints < s.cost) return false;
    if (s.req && !this.ownedSkills.has(s.req)) return false;
    this.skillPoints -= s.cost;
    this.ownedSkills.add(id);
    this.recalcStats();
    return true;
  }

  heal(v) { this.hp = Math.min(this.maxHp, this.hp + v); }

  serialize() {
    return {
      name: this.name, origin: this.origin, appearance: this.appearance,
      level: this.level, xp: this.xp, gold: this.gold, skillPoints: this.skillPoints,
      ownedSkills: [...this.ownedSkills], ownedWeapons: this.ownedWeapons,
      ownedItems: this.ownedItems, ownedGear: this.ownedGear, equipment: this.equipment,
      art: this.art, hp: this.hp, stamina: this.stamina, spirit: this.spirit,
      reviveUsed: this.reviveUsed,
      pos: { x: this.pos.x, y: this.pos.y },
    };
  }
  deserialize(d) {
    this.name = d.name; this.origin = d.origin;
    if (d.appearance) this.appearance = d.appearance;
    this.level = d.level; this.xp = d.xp; this.gold = d.gold; this.skillPoints = d.skillPoints;
    this.ownedSkills = new Set(d.ownedSkills);
    this.ownedWeapons = d.ownedWeapons; this.ownedItems = d.ownedItems;
    this.ownedGear = d.ownedGear || {}; this.equipment = d.equipment;
    this.art = d.art || 'wave';
    this.recalcStats(true);
    this.hp = d.hp; this.stamina = d.stamina; this.spirit = d.spirit || 0;
    this.reviveUsed = d.reviveUsed;
    this.pos.set(d.pos.x, d.pos.y);
    this.actor.weaponType = this.weapon().type;
    this.dead = false;
  }
}

