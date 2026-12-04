// ============================================================
// enemies.js — enemy AI state machines, attacks, bosses.
// Distinct behavior per archetype: melee, duelist, skirmisher,
// caster, beast, brute; undead revive; bosses have phases.
// ============================================================
import { Vec3 } from './vec.js';
import { SpriteActor } from './actor.js';
import { bakePlayer, CHARS } from './sprites.js';
import { ENEMIES, BOSSES, enemyScale } from './data/bestiary.js';
import { getItem as itemById } from './data/items.js';
import { clamp, lerp, damp, dampAngle, rand, randInt, choice, chance, TAU, dist2D } from './util.js';

const _v1 = new Vec3(), _v2 = new Vec3(), _v3 = new Vec3();

let enemyUid = 0;

export class Enemy {
  constructor(game, defId, x, z, opts = {}) {
    this.game = game;
    this.uid = ++enemyUid;
    this.def = ENEMIES[defId] || BOSSES[defId];
    this.defId = defId;
    this.isBoss = !!BOSSES[defId];
    this.hidden = opts.hidden || false;
    this.diff = enemyScale(game.settings.difficulty || 'normal');
    const d = this.def;
    this.maxHp = Math.round(d.hp * this.diff.hp * (opts.hpMult || 1));
    this.hp = this.maxHp;
    this.dmgMult = this.diff.dmg * (opts.dmgMult || 1);
    this.pos = new Vec3(x, 0, z);
    this.spawnPos = this.pos.clone();
    this.wanderR = opts.r ?? 14;
    this.yaw = rand(0, TAU);
    this.vel = new Vec3();
    this.radius = d.radius || .45;
    this.state = opts.asleep ? 'asleep' : 'idle';
    this.alertT = 0;
    this.staggerMeter = 0;
    this.staggerT = 0;
    this.staggered = false;
    this.dead = false;
    this.dying = false;
    this.deathT = 0;
    this.attack = null;
    this.attackCooldown = rand(.3, 1.2);
    this.wanderTarget = null;
    this.wanderWait = rand(1, 4);
    this.strafeDir = chance(.5) ? 1 : -1;
    this.strafeT = 0;
    this.revived = false;
    this.telegraphT = 0;
    this.floatPhase = rand(0, TAU);
    this.speedMult = 1;
    this.dmgAdd = 0;
    this.fire = false;
    this.auraIntensity = 0;
    this.phaseIdx = 0;
    this.phaseTransition = 0;
    this.intro = !!opts.intro;
    this.attackSeq = 0;
    this._buildRig(opts);
    if (this.hidden) this.rig.root.visible = false;
  }

  _buildRig(opts) {
    const d = this.def;
    const r = d.rig || {};
    const build = r.build || 'human';
    const scale = (r.scale || 1) * (opts.scale || 1);
    // 2D sprite sheet: curated CHARS entry when available, else palette from the def
    const charDef = CHARS[this.defId];
    const pal = charDef ? charDef.pal : {
      skin: r.skin || 0x9a7a5c, hair: r.hair || 0x1a1410, armor: r.armor || 0x3a3a34,
      trim: r.trim || 0x5a1810, cloth: r.armor || 0x2a2a28, cloak: r.cloak || 0,
      helmet: r.helmet || null, hoodColor: r.scarf || 0, scarf: r.scarf || 0,
      bone: !!r.bone, robe: build === 'spirit', glow: r.glow || 0, eye: r.glow || 0,
      aura: r.aura || r.glow || 0, fur: r.fur || 0x6a6a72, mane: r.mane || 0,
      horn: r.horn || 0, stone: r.stone || 0x5a5f52, moss: r.moss || 0,
      hairStyle: r.helmet === 'topknot' ? 'topknot' : 'short', longHair: !!r.longHair,
    };
    const charId = charDef ? this.defId : (build === 'wolf' ? 'wolf' : build === 'golem' ? 'golem' : build === 'oni' ? 'oni' : build === 'skeleton' ? 'skeleton' : 'raider');
    this.set = bakePlayer(charId, pal, scale);
    this.rig = new SpriteActor(this.set, this.pos.x, this.pos.z, { yaw: this.yaw, build, maxSpeed: d.speed || 3.5, glowEyes: !!r.glow, aura: r.aura || r.glow || 0 });
    this.rig.trim = r.trim || 0x5a1810;
    this.rig.pos = this.pos;
    this.rig.root.position = this.pos;
    // weapons
    if (build === 'human') {
      const isNinja = d.behavior === 'skirmisher';
      if (isNinja) this.rig.setWeapon({ type: 'dual' }, 'R', { type: 'dual' });
      else this.rig.setWeapon({ type: r.helmet === 'kabuto' ? 'odachi' : 'katana' }, 'R');
    } else if (build === 'skeleton') {
      this.rig.setWeapon({ type: 'katana' }, 'R');
    } else if (build === 'oni') {
      this.rig.setWeapon({ type: 'club' }, 'R');
      if (this.def.fire || r.fire) this.fire = true;
    }
    this.rig.root.rotation.y = this.yaw;
  }

  get alive() { return !this.dead && !this.dying; }
  draw(ctx, gfx) { this.rig.draw(ctx, gfx); }
  get center() { return _v3.copy(this.rig.root.position).setY(this.rig.root.position.y + (this.def.rig?.build === 'oni' ? 2 : 1)); }
  get name() { return this.def.name; }

  // ---------------- damage ----------------
  takeDamage({ amount, fromPos, stagger = .4, crit = false, knockback = 0, dir = null, type = 'melee' }) {
    if (!this.alive || this.phaseTransition > 0) return false;
    // duelists can parry light attacks
    if (this.def.canParry && type === 'light' && !crit && chance(.22) && this.state !== 'stagger') {
      this.game.audio.playAt('clash', this.center, { rate: 1.2 });
      this.game.fx.spawnBurst(this.center, { count: 8, color: 0xffee99, speed: 5, size: .2, life: .3, glow: true });
      this.game.fx.damageNumber(this.center, 'PARRY', 'miss');
      this._riposteT = .5;
      return false;
    }
    let dmg = amount;
    if (this.def.armor) dmg *= (1 - this.def.armor);
    dmg = Math.max(1, Math.round(dmg));
    this.hp -= dmg;
    this.staggerMeter += stagger * (crit ? 1.6 : 1);
    this.alertT = 8;
    // wake allies
    this._alertNearby();
    // flinch / knockback
    if (!this.isBoss) {
      if (knockback > 0 && dir) {
        this.vel.addScaledVector(dir, knockback * (this.def.rig?.build === 'oni' || this.def.rig?.build === 'golem' ? .3 : 1));
      }
      if (dmg > this.maxHp * .12 || stagger >= 1) {
        this.state = 'hit';
        this.attack = null;
        this.rig.play('hit', .25);
        this.hitT = .25;
      }
    } else {
      if (stagger >= 1.4 && this.state === 'idle' || this.state === 'chase') { this._bossStagger(); }
    }
    // stagger threshold
    const stagThreshold = this.maxHp * (this.isBoss ? .5 : .32);
    if (this.staggerMeter >= stagThreshold && !this.staggered && !this.isBoss) {
      this._staggerNow(1.7);
    } else if (this.staggerMeter >= stagThreshold && this.isBoss) {
      this.staggerMeter = 0;
    }
    if (this.hp <= 0) {
      // undead revive once
      if (this.def.undead && !this.revived) {
        this.revived = true;
        this.hp = Math.round(this.maxHp * .3);
        this.game.fx.ectoplasm(this.center, 0x9955ff);
        this.game.audio.sfx('spiritOrb', { pos: this.pos, vol: 1.5 });
        this.game.ui.subtitle(this.def.name, 'The curse refuses to let go…');
        this.rig.play('cast', .6);
        this.state = 'idle';
        return false;
      }
      this.die(knockback, dir);
      return true;
    }
    // boss phase check
    if (this.isBoss) this._checkPhase();
    return false;
  }

  _staggerNow(dur) {
    this.staggered = true;
    this.staggerMeter = 0;
    this.staggerT = dur;
    this.state = 'stagger';
    this.attack = null;
    this.rig.play('stagger', dur);
    this.game.audio.playAt('stagger', this.center);
  }
  stagger(dur, fromPos) {
    if (this.isBoss) return;
    this._staggerNow(dur);
  }
  _bossStagger() {
    // brief boss poise break
    this.game.fx.shake(.3, .3);
    this.rig.play('hit', .4);
  }

  die(knockback, dir) {
    if (this.dying || this.dead) return;
    this.dying = true;
    this.deathT = 0;
    this.hp = 0;
    this.attack = null;
    this.rig.play('death');
    const spirit = this.def.rig?.build === 'spirit' || this.def.undead;
    if (spirit) this.game.fx.ectoplasm(this.center, this.def.rig?.glow || 0x88ffcc);
    else this.game.fx.blood(this.center, dir);
    this.game.audio.playAt(this.isBoss ? 'death' : 'death', this.center, { vol: this.isBoss ? 1.6 : 1, rate: rand(.85, 1.1) });
    this.game.emit('kill', { enemy: this });
    // rewards
    const xp = Math.round(this.def.xp * (1 + (this.game.player.level - 1) * .04));
    this.game.player.addXp(xp);
    if (!this.isBoss) {
      const gold = randInt(this.def.gold[0], this.def.gold[1]);
      if (gold > 0) this.game.player.addGold(gold);
      for (const drop of (this.def.drops || [])) {
        if (chance(drop.chance)) {
          this.game.player.acquireItem(drop.item, 1);
          const it = itemById(drop.item);
          this.game.ui.toast('Found: ' + (it ? it.name : drop.item), '+1 ' + drop.item.replace(/_/g, ' '), 'loot', 1800);
        }
      }
    }
    if (this.isBoss) {
      this.game.onBossDefeat(this);
    } else {
      setTimeout(() => { this.rig.startDissolve(1.1); this._dissolving = true; }, 900);
    }
    this.game.ui.updateQuestTracker();
  }

  // ---------------- AI ----------------
  _alertNearby() {
    for (const e of this.game.enemies) {
      if (e !== this && e.alive && !e.isBoss && e.state === 'idle' && e.pos.distanceTo(this.pos) < 20) {
        e.alertT = 8;
        e.state = 'chase';
      }
    }
  }
  _canSeePlayer() {
    const p = this.game.player;
    if (!p.alive) return false;
    const d = dist2D(this.pos.x, this.pos.z, p.pos.x, p.pos.z);
    let sight = this.def.sight * (this.game.weather.isNight ? .75 : 1);
    if (this.game.player.has('silent_step')) sight *= .7;
    if (this.def.rig?.build === 'wolf') sight *= 1.3;
    if (d > sight) return false;
    // facing check for alert (not for already alerted)
    if (this.state === 'idle') {
      _v1.subVectors(p.pos, this.pos).normalize();
      _v2.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      if (_v1.dot(_v2) < -.2 && d > 6) return false;
    }
    return true;
  }

  update(dt, game) {
    if (this.dying) return this._updateDying(dt);
    if (this.dead) return;
    const p = game.player;
    // cull distant non-boss AI
    const distP = dist2D(this.pos.x, this.pos.z, p.pos.x, p.pos.z);
    if (distP > 130 && !this.isBoss) {
      this.rig.move.speed = 0;
      this.rig.update(dt * .3, game.time);
      return;
    }
    if (this.hidden) {
      if (distP < (this.def.sight || 25) * .8) { this.hidden = false; this.rig.root.visible = true; this.state = 'chase'; this.alertT = 8; game.audio.playAt('smokeBomb', this.pos); }
      else return;
    }
    if (this.state === 'asleep') {
      this.rig.move.speed = 0;
      this.rig.update(dt * .4, game.time);
      return;
    }
    if (this.phaseTransition > 0) {
      this.phaseTransition -= dt;
      this.rig.move.speed = 0;
      this.rig.play('cast', .9);
      this.rig.update(dt, game.time);
      if (this.phaseTransition <= 0) this.state = 'chase';
      return;
    }
    // timers
    this.alertT = Math.max(0, this.alertT - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.state === 'hit') { this.hitT -= dt; if (this.hitT <= 0) this.state = 'chase'; }
    if (this.staggered) {
      this.staggerT -= dt;
      if (this.staggerT <= 0) { this.staggered = false; this.state = 'chase'; }
    }
    if (this._riposteT > 0) {
      this._riposteT -= dt;
      if (this._riposteT <= 0) this._startAttack(this._pickAttack(true), true);
    }

    // state transitions
    const sees = this._canSeePlayer();
    if (this.state === 'idle') {
      if (sees) { this.state = 'chase'; this.alertT = 10; this._alertNearby(); game.audio.playAt('telegraph', this.pos, { vol: .5 }); }
      else this._updateWander(dt);
    } else if (this.state === 'chase' || this.state === 'strafe') {
      if (!sees && this.alertT <= 0 && !this.isBoss) { this.state = 'idle'; this.wanderTarget = null; }
      else this._updateCombat(dt, p, distP);
    }

    // physics
    this._physics(dt, game);
    // rig
    const spd = Math.hypot(this.vel.x, this.vel.z);
    this.rig.move.speed = spd;
    this.rig.move.maxSpeed = (this.def.speed || 3.5) * this.speedMult;
    this.rig.move.grounded = true;
    this.rig.move.moving = spd > .4;
    if (this.rig.build === 'spirit' || this.def.float) {
      this.rig.move.swim = false;
    }
    this.rig.setSpecial(this.state === 'chase' || this.state === 'strafe' ? 'combat' : null);
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
    this.rig.update(dt, game.time);
    // float bob for spirits
    if (this.def.float) {
      this.rig.root.position.y = this.pos.y + .35 + Math.sin(game.time * 1.8 + this.floatPhase) * .12;
    }
    // attack execution
    if (this.attack) this._updateAttack(dt, p, game);
    // fire trail
    if (this.fire && this.attack && chance(.3)) {
      game.fx.spawnGlow(this.pos.x + rand(-.4, .4), this.pos.y + rand(.5, 2), this.pos.z + rand(-.4, .4), 0xff6622, .3, .4, 1.5);
    }
  }

  _updateWander(dt) {
    this.wanderWait -= dt;
    if (!this.wanderTarget || this.wanderWait <= 0) {
      const a = rand(0, TAU), d = rand(2, this.wanderR);
      this.wanderTarget = new Vec3(this.spawnPos.x + Math.cos(a) * d, 0, this.spawnPos.z + Math.sin(a) * d);
      this.wanderWait = rand(3, 8);
    }
    _v1.subVectors(this.wanderTarget, this.pos).setY(0);
    const d = _v1.length();
    if (d > 1) {
      _v1.normalize();
      const spd = (this.def.speed || 3.5) * .4 * this.speedMult;
      this.vel.x = damp(this.vel.x, _v1.x * spd, 6, dt);
      this.vel.z = damp(this.vel.z, _v1.z * spd, 6, dt);
      this.yaw = dampAngle(this.yaw, Math.atan2(_v1.x, _v1.z), 5, dt);
    } else {
      this.vel.x = damp(this.vel.x, 0, 6, dt);
      this.vel.z = damp(this.vel.z, 0, 6, dt);
      this.yaw += Math.sin(this.game.time * .5 + this.uid) * dt * .3;
    }
  }

  _updateCombat(dt, p, distP) {
    const d = this.def;
    const beh = d.behavior;
    const atkRange = d.atkRange;
    this.alertT = Math.max(this.alertT, 3);
    _v1.subVectors(p.pos, this.pos).setY(0);
    const toPlayer = _v1.length();
    const dirP = _v1.clone().normalize();
    // face player
    const targetYaw = Math.atan2(dirP.x, dirP.z);
    this.yaw = dampAngle(this.yaw, targetYaw, beh === 'skirmisher' ? 9 : 6, dt);

    let moveDir = _v2.set(0, 0, 0);
    const spd = (d.speed || 3.5) * this.speedMult;
    if (this.attack) {
      // locked during attacks except charges
      if (!(this.attack.type === 'charge' && this.attack.phase === 'active')) {
        this.vel.x = damp(this.vel.x, 0, 8, dt);
        this.vel.z = damp(this.vel.z, 0, 8, dt);
      }
      return;
    }
    switch (beh) {
      case 'melee':
      case 'brute': {
        if (toPlayer > atkRange * .85) moveDir.copy(dirP);
        else if (toPlayer < atkRange * .5) moveDir.copy(dirP).multiplyScalar(-.4);
        break;
      }
      case 'duelist': {
        this.strafeT -= dt;
        if (this.strafeT <= 0) { this.strafeDir *= -1; this.strafeT = rand(1, 2.4); }
        if (toPlayer > atkRange * .9) moveDir.copy(dirP);
        else {
          moveDir.set(-dirP.z * this.strafeDir, 0, dirP.x * this.strafeDir).multiplyScalar(.8);
          if (chance(dt * .25)) this.strafeDir *= -1;
        }
        break;
      }
      case 'skirmisher': {
        const ideal = 9;
        if (toPlayer > ideal + 4) moveDir.copy(dirP);
        else if (toPlayer < ideal - 3) moveDir.copy(dirP).multiplyScalar(-1);
        else moveDir.set(-dirP.z * this.strafeDir, 0, dirP.x * this.strafeDir).multiplyScalar(.9);
        // occasional reposition teleport
        if (chance(dt * .08) && toPlayer > 6) this._smokeShift(p);
        break;
      }
      case 'caster': {
        const ideal = 12;
        if (toPlayer > ideal + 5) moveDir.copy(dirP);
        else if (toPlayer < ideal - 4) moveDir.copy(dirP).multiplyScalar(-1.2);
        else moveDir.set(-dirP.z * this.strafeDir, 0, dirP.x * this.strafeDir).multiplyScalar(.5);
        if (chance(dt * .1)) this.strafeDir *= -1;
        break;
      }
      case 'beast': {
        if (toPlayer > 2.2) moveDir.copy(dirP).multiplyScalar(1.1);
        else moveDir.set(-dirP.z * this.strafeDir, 0, dirP.x * this.strafeDir).multiplyScalar(.6);
        break;
      }
    }
    // move
    const accel = 8;
    this.vel.x = damp(this.vel.x, moveDir.x * spd, accel, dt);
    this.vel.z = damp(this.vel.z, moveDir.z * spd, accel, dt);
    // attack decision
    const inRange = toPlayer <= atkRange * (beh === 'caster' ? 1.9 : 1.05) + .5;
    if (inRange && this.attackCooldown <= 0 && !this.staggered && p.alive) {
      const atk = this._pickAttack(false);
      if (atk) this._startAttack(atk);
    }
  }

  _pickAttack(riposte) {
    const d = this.def;
    let pool;
    if (this.isBoss) {
      const phase = this.def.phases[this.phaseIdx];
      // moves carry over between phases: pool = every def seen so far, filtered by this phase's move list
      const defs = [];
      for (let i = 0; i <= this.phaseIdx; i++) defs.push(...(this.def.phases[i].attackDefs || []));
      pool = defs.filter(a => phase.moves.includes(a.id));
    } else {
      pool = d.attacks || [];
    }
    if (!pool || !pool.length) return null;
    // filter by current distance
    const p = this.game.player;
    const dist = dist2D(this.pos.x, this.pos.z, p.pos.x, p.pos.z);
    const filtered = pool.filter(a => {
      if (a.type === 'ranged' || a.type === 'barrage') return dist > 4 && dist < (a.range || 20);
      if (a.type === 'charge') return dist > 5 && dist < (a.range || 14);
      if (a.type === 'teleport') return dist > 8;
      if (a.type === 'teleportSlash') return dist > 3;
      return dist < (a.range || 2.6) + 1.2;
    });
    if (!filtered.length) return null;
    const atk = choice(filtered);
    this.attackCooldown = riposte ? 1 : rand(.7, 1.8) / (this.isBoss ? 1.3 : 1) * (1.25 - (d.aggression || .5) * .5);
    return atk;
  }

  _startAttack(atk, riposte) {
    this.attack = { def: atk, type: atk.type, t: 0, phase: 'windup', hitDone: false, hits: atk.hits || 1, hitIdx: 0, riposte: !!riposte };
    this.telegraphT = atk.windup;
    this.rig.play(this._animFor(atk.type), atk.windup + atk.active + atk.recover);
    this.game.audio.playAt(atk.sfx || 'telegraph', this.pos, { vol: .55, rate: riposte ? 1.2 : 1 });
    // telegraph ring
    this.game.fx.rings.spawn(this.pos, { color: atk.type === 'ranged' || atk.type === 'barrage' ? 0x66aaff : 0xff5533, maxR: (atk.range || 2.5) * .55, dur: atk.windup * .9, y: .1 });
  }
  _animFor(type) {
    switch (type) {
      case 'thrust': return 'thrust';
      case 'aoe': case 'quake': case 'aoeFlame': return 'smash';
      case 'charge': return 'thrust';
      case 'ranged': case 'barrage': return 'cast';
      case 'teleport': return 'cast';
      default: return choice(['slashDown', 'slashSide', 'overhead']);
    }
  }

  _updateAttack(dt, p, game) {
    const a = this.attack, atk = a.def;
    a.t += dt;
    const wu = atk.windup, act = atk.active, rec = atk.recover;
    if (a.t < wu) {
      a.phase = 'windup';
      // windup movement: lean in
      if (a.type === 'charge') { /* stand still then launch */ }
      return;
    }
    if (a.t < wu + act) {
      if (a.phase !== 'active') { a.phase = 'active'; a.activeStart = a.t; }
      this._attackActive(dt, p, a);
      return;
    }
    if (a.t < wu + act + rec) {
      if (a.phase !== 'recover') { a.phase = 'recover'; a.hitIdx = 0; a.hitDone = false; }
      return;
    }
    this.attack = null;
  }

  _attackActive(dt, p, a) {
    const atk = a.def, game = this.game;
    const tIn = a.t - a.activeStart;
    switch (a.type) {
      case 'slash': case 'thrust': case 'aoe': case 'aoeFlame': case 'combo': {
        const interval = a.hits > 1 ? atk.active / a.hits : atk.active;
        if (tIn >= a.hitIdx * interval && !a.hitDoneThisIdx) {
          a.hitDoneThisIdx = true;
          setTimeout(() => { a.hitDoneThisIdx = false; }, interval * 1000 * .5);
          this._meleeHit(p, atk, a);
          if (a.type === 'aoe' || a.type === 'aoeFlame') {
            game.fx.rings.spawn(this.pos, { color: a.type === 'aoeFlame' ? 0xff6622 : 0xffaa44, maxR: atk.range, dur: .4 });
            if (a.type === 'aoeFlame') game.fx.spawnBurst(this.center, { count: 24, color: 0xff5522, speed: 7, size: .4, life: .6, glow: true });
            game.audio.playAt('fireWhoosh', this.pos);
          }
        }
        break;
      }
      case 'quake': {
        if (!a.hitDone) {
          a.hitDone = true;
          game.fx.rings.spawn(this.pos, { color: 0xff7733, maxR: atk.range, dur: .55 });
          game.fx.shake(.5, .5);
          game.audio.playAt(atk.sfx || 'thunder', this.pos, { vol: 1.3 });
          game.fx.spawnBurst(this.pos, { count: 30, color: 0x997755, speed: 9, size: .35, life: .8, glow: false });
          if (p.grounded && dist2D(this.pos.x, this.pos.z, p.pos.x, p.pos.z) < atk.range) {
            p.takeDamage(Math.round((atk.dmg + this.dmgAdd) * this.dmgMult), this.pos, { attackId: 'q' + this.uid, attacker: this });
          }
        }
        break;
      }
      case 'ranged': {
        if (!a.hitDone) {
          a.hitDone = true;
          const count = atk.count || 1;
          for (let i = 0; i < count; i++) {
            _v1.subVectors(p.center, this.center).normalize();
            const spread = atk.spread || 0;
            const ang = Math.atan2(_v1.x, _v1.z) + (count > 1 ? (i / (count - 1) - .5) * spread : 0) + rand(-.03, .03);
            const dir = _v2.set(Math.sin(ang), _v1.y * .6 + .04, Math.cos(ang)).normalize();
            game.projectiles.fire({
              pos: this.center.clone().addScaledVector(dir, .8),
              dir, speed: atk.projSpeed || 18,
              color: atk.projectile === 'ice' ? 0xaaddff : atk.projectile === 'mirror' ? 0xbb99ff : atk.projectile === 'soul' ? 0xaa66ff : atk.projectile === 'foxfire' ? 0xff8844 : 0xcccccc,
              kind: atk.projectile === 'kunai' ? 'kunai' : atk.projectile === 'meteor' ? 'meteor' : 'orb',
              dmg: Math.round((atk.dmg + this.dmgAdd) * this.dmgMult), radius: .3, life: 2.4, owner: this,
            });
            game.audio.playAt(atk.sfx || 'spiritOrb', this.pos, { vol: .8 });
          }
        }
        break;
      }
      case 'barrage': {
        a.barrageT = (a.barrageT || 0) + dt;
        if (a.barrageT >= (atk.rate || .2)) {
          a.barrageT = 0;
          _v1.subVectors(p.pos, this.pos);
          const ang = Math.atan2(_v1.x, _v1.z) + rand(-(atk.spread || .5), (atk.spread || .5));
          if (atk.projectile === 'meteor') {
            // rain from sky near player
            const tx = p.pos.x + rand(-5, 5), tz = p.pos.z + rand(-5, 5);
            game.projectiles.fire({
              pos: new Vec3(tx, this.pos.y + 30, tz), dir: _v2.set(0, -1, 0), speed: 24,
              color: 0xff5522, kind: 'meteor', dmg: Math.round((atk.dmg + this.dmgAdd) * this.dmgMult), radius: .5, life: 3, aoe: atk.aoe || 2.6, owner: this,
            });
          } else {
            const dir = _v2.set(Math.sin(ang), rand(-.02, .06), Math.cos(ang)).normalize();
            game.projectiles.fire({
              pos: this.center.clone().addScaledVector(dir, .8), dir, speed: atk.projSpeed || 16,
              color: atk.projectile === 'soul' ? 0xaa66ff : 0xbb99ff, kind: 'orb',
              dmg: Math.round((atk.dmg + this.dmgAdd) * this.dmgMult), radius: .3, life: 2.6, owner: this,
            });
          }
          game.audio.playAt(atk.sfx || 'spiritOrb', this.pos, { vol: .5, rate: rand(.9, 1.15) });
        }
        break;
      }
      case 'charge': {
        if (!a.chargeDir) {
          _v1.subVectors(p.pos, this.pos).setY(0).normalize();
          a.chargeDir = _v1.clone();
          game.audio.playAt('gateRumble', this.pos, { vol: .8 });
        }
        const cs = atk.chargeSpeed || 10;
        this.vel.x = a.chargeDir.x * cs;
        this.vel.z = a.chargeDir.z * cs;
        this.yaw = Math.atan2(a.chargeDir.x, a.chargeDir.z);
        if (!a.hitDone && dist2D(this.pos.x, this.pos.z, p.pos.x, p.pos.z) < this.radius + p.radius + .8) {
          a.hitDone = true;
          p.takeDamage(Math.round((atk.dmg + this.dmgAdd) * this.dmgMult), this.pos, { attackId: 'c' + this.uid, attacker: this });
          game.fx.shake(.3, .3);
          game.fx.dust(this.pos, 10);
        }
        if (chance(dt * 10)) game.fx.dust(this.pos, 2);
        // stop at walls
        break;
      }
      case 'teleport': {
        if (!a.hitDone) { a.hitDone = true; this._smokeShift(p); }
        break;
      }
      case 'teleportSlash': {
        if (!a.hitDone) {
          a.hitDone = true;
          game.fx.smokePuff(this.center, 12, 0x554466);
          game.audio.playAt('smokeBomb', this.pos);
          // reappear behind/beside player
          const ang = rand(0, TAU);
          const nx = p.pos.x + Math.cos(ang) * 2.2, nz = p.pos.z + Math.sin(ang) * 2.2;
          const gy = game.world.groundAt(nx, nz);
          if (gy > 0) { this.pos.set(nx, gy, nz); this.rig.root.position.copy(this.pos); }
          this.yaw = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
          game.fx.smokePuff(this.center, 12, 0x8866aa);
          game.audio.playAt('iai', this.pos);
          // immediate slash after short delay
          setTimeout(() => {
            if (!this.alive) return;
            this._meleeHit(p, atk, a, true);
          }, 220);
        }
        break;
      }
      case 'blizzard': {
        a.blizzT = (a.blizzT || 0) + dt;
        if (a.blizzT > .5) {
          a.blizzT = 0;
          if (dist2D(this.pos.x, this.pos.z, p.pos.x, p.pos.z) < (atk.range || 40) * .5) {
            p.takeDamage(Math.round((atk.dmg + this.dmgAdd) * this.dmgMult), this.pos, { attackId: 'b' + this.uid, attacker: this, dot: true });
            game.fx.spawnBurst(p.center, { count: 8, color: 0xaaddff, speed: 3, size: .25, life: .4, glow: true });
          }
        }
        break;
      }
    }
  }

  _meleeHit(p, atk, a, instant = false) {
    const game = this.game;
    const range = (atk.range || 2.5) + this.radius;
    const arc = atk.arc || 1.6;
    _v1.subVectors(p.pos, this.pos).setY(0);
    const d = _v1.length();
    if (d > range + p.radius) return;
    const fwd = _v2.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    if (_v1.lengthSq() > .01 && _v1.normalize().dot(fwd) < Math.cos(arc / 2)) return;
    const dmg = Math.round((atk.dmg + this.dmgAdd) * this.dmgMult);
    p.takeDamage(dmg, this.pos, { attackId: 'a' + this.uid + '_' + a.hitIdx, attacker: this });
    a.hitIdx++;
    if (atk.type === 'aoe' || instant) game.fx.shake(.12, .15);
  }

  _smokeShift(p) {
    const game = this.game;
    game.fx.smokePuff(this.center, 14, 0x333340);
    game.audio.playAt('smokeBomb', this.pos);
    const a = rand(0, TAU), d = rand(5, 9);
    let nx = p.pos.x + Math.cos(a) * d, nz = p.pos.z + Math.sin(a) * d;
    nx = clamp(nx, -380, 380); nz = clamp(nz, -400, 340);
    const gy = game.world.groundAt(nx, nz);
    if (gy > .5) {
      this.pos.set(nx, gy, nz);
      this.rig.root.position.copy(this.pos);
    }
    game.fx.smokePuff(this.center, 10, 0x444450);
  }

  _physics(dt, game) {
    // gravity
    const gy = game.world.groundAt(this.pos.x, this.pos.z);
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    // avoid deep water
    if (gy < -1.2 && !game.world.inDungeon(this.pos.x, this.pos.z)) {
      const back = _v1.set(this.pos.x - this.vel.x * dt * 2, 0, this.pos.z - this.vel.z * dt * 2);
      const bgy = game.world.groundAt(back.x, back.z);
      if (bgy > -1.2) { this.pos.x = back.x; this.pos.z = back.z; }
      else { this.vel.x *= -.5; this.vel.z *= -.5; this.pos.addScaledVector(this.vel, dt); }
      // re-steer: pick new wander target away from water
      if (this.state === 'idle') this.wanderTarget = null;
    }
    // bounds
    const dc = Math.hypot(this.pos.x, this.pos.z + 60);
    if (dc > 395 && !game.world.inDungeon(this.pos.x, this.pos.z)) {
      const k = 395 / dc;
      this.pos.x *= k; this.pos.z = (this.pos.z + 60) * k - 60;
      this.vel.multiplyScalar(.2);
    }
    // colliders
    for (const c of game.world.colliders) {
      const dx = this.pos.x - c.x, dz = this.pos.z - c.z;
      const d = Math.hypot(dx, dz);
      const minD = c.r + this.radius;
      if (d < minD && d > .001) {
        const push = minD - d;
        this.pos.x += dx / d * push; this.pos.z += dz / d * push;
        if (this.attack?.type === 'charge') { this.attack = null; game.fx.shake(.2, .2); game.fx.dust(this.pos, 8); game.audio.playAt('stagger', this.pos); }
      }
    }
    // ground follow
    this.pos.y = damp(this.pos.y, game.world.groundAt(this.pos.x, this.pos.z), 14, dt);
    this.vel.y = 0;
    // friction when idle
    if (!this.attack) { this.vel.x = damp(this.vel.x, 0, 4, dt); this.vel.z = damp(this.vel.z, 0, 4, dt); }
  }

  _updateDying(dt) {
    this.deathT += dt;
    if (this._dissolving) {
      if (!this.rig.updateDissolve(dt)) {
        this.dead = true;
        const idx = this.game.enemies.indexOf(this);
        if (idx >= 0) this.game.enemies.splice(idx, 1);
      }
    } else if (this.deathT > 2.2) {
      this.dead = true;
      const idx = this.game.enemies.indexOf(this);
      if (idx >= 0) this.game.enemies.splice(idx, 1);
    }
    this.rig.update(dt, this.game.time);
  }

  // ---------------- bosses ----------------
  _checkPhase() {
    if (!this.isBoss) return;
    const frac = this.hp / this.maxHp;
    const phases = this.def.phases;
    for (let i = phases.length - 1; i > this.phaseIdx; i--) {
      if (frac <= phases[i].hp) {
        this._enterPhase(i);
        break;
      }
    }
  }
  _enterPhase(i) {
    const ph = this.def.phases[i];
    this.phaseIdx = i;
    this.phaseTransition = 1.6;
    this.speedMult = ph.speedMult || 1;
    this.dmgAdd = (ph.dmgMult ? (ph.dmgMult - 1) * 10 : 0);
    this.fire = !!ph.fire;
    this.auraIntensity = ph.auraIntensity || this.auraIntensity;
    this.staggered = false;
    this.attack = null;
    const game = this.game;
    game.audio.sfx('bossRoar', { pos: this.pos, vol: 1.5 });
    game.fx.rings.spawn(this.pos, { color: this.def.rig?.glow || 0xff4422, maxR: 10, dur: .8 });
    game.fx.shake(.6, .8);
    game.fx.spawnBurst(this.center, { count: 40, color: this.def.rig?.glow || 0xff4422, speed: 9, size: .4, life: .9, glow: true });
    if (ph.line) game.ui.subtitle(this.def.name, ph.line, 3.4);
    game.ui.updateBossBar(this);
    game.emit('bossPhase', { boss: this, phase: i });
  }

  remove() {
    this.dead = true;
  }
}