// ============================================================
// enemies.js — enemy archetypes, elite captains and the
// multi-phase bosses. Side-view AI on the shared platformer
// actor. Every enemy has its own behaviour, attacks and loot.
// ============================================================
import { Vec2 } from './vec.js';
import { clamp, clamp01, rand, randInt, choice, chance, lerp } from './util.js';
import { bakeChar, CHARS } from './sprites.js';
import { SpriteActor, ATTACKS } from './actor.js';

export const ENEMY_DEFS = {
  raider: { char: 'raider', hp: 34, speed: 3.4, dmg: 8, weapon: 'club', behavior: 'melee', poise: 14, gold: [6, 14], xp: 12, sight: 9, range: 1.5, cd: 1.1, attacks: ['atk1', 'atk1', 'heavy'] },
  samurai: { char: 'samurai', hp: 46, speed: 4.2, dmg: 10, weapon: 'katana', behavior: 'melee', poise: 18, gold: [10, 20], xp: 18, sight: 11, range: 1.7, cd: .9, attacks: ['atk1', 'atk2', 'atk3', 'heavy'] },
  ninja: { char: 'ninja', hp: 30, speed: 6.4, dmg: 9, weapon: 'dual', behavior: 'skirmisher', poise: 10, gold: [12, 22], xp: 20, sight: 13, range: 1.5, cd: .8, attacks: ['atk1', 'atk2', 'dash'] },
  armored: { char: 'armored', hp: 80, speed: 2.6, dmg: 14, weapon: 'odachi', behavior: 'brute', poise: 40, gold: [18, 30], xp: 30, sight: 10, range: 1.9, cd: 1.5, attacks: ['heavy', 'heavy', 'atk1'], blockChance: .35 },
  archer: { char: 'archer', hp: 26, speed: 3.6, dmg: 9, weapon: 'fists', behavior: 'archer', poise: 8, gold: [10, 18], xp: 18, sight: 16, range: 12, cd: 1.8, attacks: [] },
  captain: { char: 'captain', hp: 90, speed: 4.6, dmg: 13, weapon: 'katana', behavior: 'duelist', poise: 30, gold: [26, 40], xp: 42, sight: 13, range: 1.8, cd: .8, attacks: ['atk1', 'atk2', 'atk3', 'heavy'], blockChance: .45, parry: .3 },
  kurohane: { char: 'kurohane', hp: 70, speed: 6.8, dmg: 12, weapon: 'dual', behavior: 'skirmisher', poise: 22, gold: [30, 46], xp: 46, sight: 15, range: 1.6, cd: .7, attacks: ['atk1', 'atk2', 'dash', 'dash'], blink: true },
  wolf: { char: 'wolf', hp: 24, speed: 6.2, dmg: 8, weapon: 'fists', behavior: 'beast', poise: 8, gold: [4, 10], xp: 14, sight: 12, range: 1.3, cd: .9, attacks: ['atk1', 'atk1'], lunge: true },
  direwolf: { char: 'direwolf', hp: 40, speed: 7.0, dmg: 11, weapon: 'fists', behavior: 'beast', poise: 12, gold: [8, 16], xp: 22, sight: 14, range: 1.4, cd: .8, attacks: ['atk1', 'atk1', 'atk2'], lunge: true },
  giant: { char: 'giant', hp: 120, speed: 2.2, dmg: 18, weapon: 'club', behavior: 'brute', poise: 55, gold: [30, 50], xp: 55, sight: 11, range: 2.2, cd: 1.8, attacks: ['heavy', 'heavy', 'atk1'], slam: true, h: 2.6, w: 1.3 },
  shadow: { char: 'shadow', hp: 44, speed: 4.4, dmg: 11, weapon: 'fists', behavior: 'flyer', poise: 12, gold: [14, 26], xp: 30, sight: 13, range: 1.6, cd: 1.0, attacks: ['atk1', 'atk2', 'special'], float: true },
  shadowBrute: { char: 'shadowBrute', hp: 95, speed: 3.2, dmg: 16, weapon: 'fists', behavior: 'flyer', poise: 34, gold: [26, 44], xp: 52, sight: 13, range: 2.0, cd: 1.3, attacks: ['atk1', 'atk2', 'special'], float: true, slam: true },
  // ---------------- bosses ----------------
  boarChieftain: {
    char: 'boar', hp: 220, speed: 4.4, dmg: 14, weapon: 'fists', behavior: 'beast', poise: 45, gold: [80, 120], xp: 160, sight: 14, range: 1.8, cd: 1.0,
    attacks: ['atk1', 'atk1', 'atk2'], lunge: true, tusks: true,
    boss: { name: 'Old Tusk', title: 'Boar Chieftain', phases: [
      { frac: 1, moves: ['charge', 'atk1', 'charge', 'atk2'], speed: 1 },
      { frac: .55, moves: ['charge', 'slam', 'charge', 'atk1', 'summon'], speed: 1.25, summon: 'wolf' },
    ] },
  },
  crimsonGuard: {
    char: 'crimsonGuard', hp: 320, speed: 3.6, dmg: 16, weapon: 'odachi', behavior: 'brute', poise: 50, gold: [140, 200], xp: 260, sight: 14, range: 2.2, cd: 1.1,
    attacks: ['heavy', 'atk1', 'atk2', 'heavy'], slam: true,
    boss: { name: 'Kurogane', title: 'Crimson Guardian', phases: [
      { frac: 1, moves: ['atk1', 'heavy', 'slam', 'atk2'], speed: 1 },
      { frac: .6, moves: ['slam', 'charge', 'heavy', 'barrage', 'atk1'], speed: 1.2, barrage: 'ember' },
      { frac: .3, moves: ['charge', 'slam', 'barrage', 'heavy', 'rage'], speed: 1.45, barrage: 'ember', rage: true },
    ] },
  },
  yukiOnna: {
    char: 'yukiOnna', hp: 300, speed: 4.6, dmg: 15, weapon: 'katana', behavior: 'duelist', poise: 30, gold: [150, 210], xp: 280, sight: 15, range: 1.9, cd: .9,
    attacks: ['atk1', 'atk2', 'atk3'], blockChance: .3, parry: .25, float: true,
    boss: { name: 'Fubuki', title: 'the Snow Queen', phases: [
      { frac: 1, moves: ['atk1', 'blink', 'atk2', 'blizzard'], speed: 1 },
      { frac: .6, moves: ['blink', 'blizzard', 'atk3', 'charge', 'barrage'], speed: 1.2, barrage: 'shard' },
      { frac: .3, moves: ['blizzard', 'blink', 'rage', 'atk3', 'barrage'], speed: 1.4, barrage: 'shard', rage: true },
    ] },
  },
  maskedRival: {
    char: 'maskedRival', hp: 380, speed: 5.4, dmg: 17, weapon: 'katana', behavior: 'duelist', poise: 36, gold: [220, 300], xp: 380, sight: 16, range: 2.0, cd: .75,
    attacks: ['atk1', 'atk2', 'atk3', 'heavy', 'dash'], blockChance: .4, parry: .35,
    boss: { name: 'Kagemaru', title: 'the Masked Warrior', phases: [
      { frac: 1, moves: ['atk1', 'atk2', 'dash', 'atk3', 'block'], speed: 1 },
      { frac: .65, moves: ['dash', 'atk3', 'charge', 'slam', 'atk1'], speed: 1.2, summon: 'kurohane' },
      { frac: .35, moves: ['rage', 'atk3', 'dash', 'charge', 'slam'], speed: 1.45, rage: true },
    ] },
  },
  wanderingArmor: {
    char: 'armored', hp: 260, speed: 2.8, dmg: 15, weapon: 'odachi', behavior: 'brute', poise: 60, gold: [120, 180], xp: 240, sight: 12, range: 2.1, cd: 1.2,
    attacks: ['heavy', 'atk1', 'heavy'], slam: true, blockChance: .5,
    boss: { name: 'Wandering Armor', title: 'the Hollow Captain', phases: [
      { frac: 1, moves: ['atk1', 'heavy', 'slam'], speed: 1 },
      { frac: .5, moves: ['slam', 'charge', 'heavy', 'rage'], speed: 1.2, rage: true },
    ] },
  },
  shadowLord: {
    char: 'shadowLord', hp: 520, speed: 5.0, dmg: 19, weapon: 'fists', behavior: 'flyer', poise: 46, gold: [400, 500], xp: 600, sight: 18, range: 2.2, cd: .8,
    attacks: ['atk1', 'atk2', 'special'], float: true,
    boss: { name: 'Kagewaru', title: 'the Last Samurai', phases: [
      { frac: 1, moves: ['atk1', 'blink', 'atk2', 'barrage', 'slam'], speed: 1, barrage: 'dark' },
      { frac: .7, moves: ['blink', 'barrage', 'charge', 'summon', 'atk3'], speed: 1.2, barrage: 'dark', summon: 'shadow' },
      { frac: .4, moves: ['rage', 'blizzard', 'blink', 'slam', 'barrage'], speed: 1.45, barrage: 'dark', rage: true },
      { frac: .15, moves: ['rage', 'charge', 'slam', 'barrage', 'atk3'], speed: 1.6, barrage: 'dark', rage: true },
    ] },
  },
};

export class Enemy {
  constructor(game, type, x, y, opts = {}) {
    this.game = game;
    this.type = type;
    const def = ENEMY_DEFS[type] || ENEMY_DEFS.raider;
    this.def = def;
    this.isEnemy = true;
    const pal = { ...(CHARS[def.char]?.pal || {}) };
    if (opts.pal) Object.assign(pal, opts.pal);
    this.set = bakeChar(def.char, pal, opts.scale || 1);
    const h = (opts.h || def.h || (this.set.painter === 'quad' ? 1.2 : 1.72)) * (opts.scale || 1);
    const w = (opts.w || def.w || .62) * (opts.scale || 1);
    this.actor = new SpriteActor(this.set, x, y, { w, h, facing: opts.facing || -1, maxSpeed: def.speed, weaponType: def.weapon, noGravity: !!def.float, maxJumps: def.float ? 0 : 2 });
    this.pos = this.actor.pos;
    this.rig = this.actor;
    this.hp = def.hp * (game.settings.difficulty === 'nightmare' ? 1.35 : game.settings.difficulty === 'story' ? .72 : 1);
    this.maxHp = this.hp;
    this.dmg = def.dmg;
    this.alive = true;
    this.dead = false;
    this.dying = 0;
    this.alert = false;
    this.homeX = x;
    this.patrolDir = chance(.5) ? 1 : -1;
    this.cooldown = rand(.3, 1);
    this.staggerT = 0;
    this.poiseAcc = 0;
    this.blockT = 0;
    this.specialT = 0;
    this.moveT = rand(.5, 1.5);
    this.moveIdx = 0;
    this.phase = 0;
    this.phaseT = 0;
    this.invulnT = 0;
    this.floatPhase = rand(0, 6);
    this.lungeT = 0;
    this.hitOnce = false;
    this.isBoss = !!def.boss;
    this.name = def.boss?.name || null;
  }

  get hurtbox() { return this.actor.hurtbox; }
  get center() { return this.actor.center; }

  update(dt, game) {
    const a = this.actor;
    const p = game.player;
    if (this.dying > 0) {
      this.dying -= dt;
      a.update(dt, game.time);
      if (this.dying <= 0 && !this.removed) { this.removed = true; game.removeEnemy(this); }
      return;
    }
    if (this.staggerT > 0) { this.staggerT -= dt; a.update(dt, game.time); return; }
    if (this.invulnT > 0) this.invulnT -= dt;
    if (this.blockT > 0) { this.blockT -= dt; if (this.blockT <= 0) a.endBlock(); }
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.lungeT > 0) this.lungeT -= dt;

    const dx = p.pos.x - this.pos.x;
    const dist = Math.abs(dx);
    const def = this.def;

    // ---- boss phase management ----
    if (def.boss && this.alive) {
      const frac = this.hp / this.maxHp;
      const phases = def.boss.phases;
      let want = 0;
      for (let i = 0; i < phases.length; i++) if (frac <= phases[i].frac) want = i;
      if (want > this.phase && this.phaseT <= 0) {
        this.phase = want;
        this.phaseT = 1.1;
        this.invulnT = 1.1;
        a.play('special', 1.1);
        game.fx.shake(6, .5);
        game.fx.spawnBurst(this.center, { count: 26, color: 0xffcc66, speed: 7, size: .3, life: .7, glow: true });
        game.ui?.toast?.(def.boss.name + ' shifts!', def.boss.title, 'quest');
      }
      if (this.phaseT > 0) {
        this.phaseT -= dt;
        a.update(dt, game.time);
        return;
      }
    }

    // ---- alertness ----
    if (!this.alert && p.alive) {
      if (dist < def.sight && Math.abs(p.pos.y - this.pos.y) < 8) this.alert = true;
      if (this.hp < this.maxHp) this.alert = true;
    }

    // ---- movement intent ----
    let moveX = 0;
    if (!this.alert) {
      // patrol around home
      if (Math.abs(this.pos.x - this.homeX) > 6) this.patrolDir = Math.sign(this.homeX - this.pos.x);
      moveX = this.patrolDir * def.speed * .4;
      if (chance(.004)) this.patrolDir *= -1;
    } else if (p.alive) {
      const dir = Math.sign(dx) || 1;
      if (def.behavior === 'archer') {
        if (dist < 6) moveX = -dir * def.speed;
        else if (dist > 11) moveX = dir * def.speed * .8;
        else moveX = 0;
      } else if (def.behavior === 'skirmisher') {
        if (this.lungeT > 0) moveX = 0;
        else if (dist > 2.2) moveX = dir * def.speed;
        else if (chance(.02)) moveX = -dir * def.speed * .8;
      } else if (def.behavior === 'flyer') {
        if (dist > 1.6) moveX = dir * def.speed;
        a.vel.y = Math.sin(game.time * 2.2 + this.floatPhase) * 1.6;   // hover bob
      } else {
        if (dist > def.range * .8) moveX = dir * def.speed;
        else moveX = 0;
      }
    }
    if (this.lungeT > 0 && def.lunge) moveX = a.facing * def.speed * 1.7;

    // face the player when alerted
    if (this.alert && p.alive && !a.attack) a.facing = (Math.sign(dx) || a.facing) > 0 ? 1 : -1;
    else if (!this.alert && moveX) a.facing = moveX > 0 ? 1 : -1;

    // horizontal accel with obstacle/gap hop
    const target = moveX;
    const accel = a.grounded ? 30 : 14;
    a.vel.x += clamp(target - a.vel.x, -accel * dt, accel * dt);
    if (a.grounded && Math.abs(a.vel.x) > .5) {
      // hop over gaps / low walls
      const aheadX = a.pos.x + a.facing * (a.w / 2 + .8);
      const footY = a.pos.y - .4;
      let solidAhead = false, groundAhead = false;
      for (const s of game.world.level.solids) {
        if (aheadX > s.x && aheadX < s.x + s.w && a.pos.y + a.h * .5 > s.y && a.pos.y < s.y + s.h) solidAhead = true;
        if (aheadX > s.x && aheadX < s.x + s.w && Math.abs(footY - (s.y + s.h)) < 1.2) groundAhead = true;
      }
      for (const s of game.world.level.oneWays) {
        if (aheadX > s.x && aheadX < s.x + s.w && Math.abs(footY - (s.y + s.h)) < 1.2) groundAhead = true;
      }
      if ((!groundAhead && this.alert) || solidAhead) a.vel.y = 12.5;
    }

    // ---- attacks ----
    if (this.alert && p.alive && this.cooldown <= 0 && a.grounded && !a.attack && this.blockT <= 0) {
      const inRange = dist < def.range + .4 && Math.abs(p.pos.y - this.pos.y) < 2.2;
      if (def.behavior === 'archer') {
        if (dist > 5 && dist < def.range + 4) {
          this._shoot(game, p);
          this.cooldown = def.cd * rand(.85, 1.2);
        }
      } else if (inRange) {
        this._meleeAttack(game, p);
      }
    }
    // boss move sequencing
    if (def.boss && this.alert && this.cooldown <= 0 && this.phaseT <= 0) {
      this._bossMove(game, p, dt);
    }

    // physics + animation
    const landed = a.stepPhysics(dt, game.world.level);
    if (landed && this.lungeT > 0) { this.lungeT = 0; game.fx.dust(this.pos, 5); }
    if (def.float) { /* handled above */ }
    else a.vel.y += (a.grounded ? 0 : -34 * dt);
    if (a.grounded && a.vel.y < 0) a.vel.y = 0;
    a.update(dt, game.time);
    a.setStateFromInput({ moveX }, dt);
    if (this.hitOnce) { this.hitOnce = false; }
  }

  _meleeAttack(game, p) {
    const def = this.def;
    const track = choice(def.attacks);
    if (this.actor.startAttack(track)) {
      this.hitOnce = false;
      this.cooldown = def.cd * rand(.8, 1.3) / (this.def.boss ? (def.boss.phases[this.phase]?.speed || 1) : 1);
      if (def.lunge) { this.lungeT = .35; this.actor.vel.x = this.actor.facing * def.speed * 1.6; }
    }
  }

  _shoot(game, p) {
    const a = this.actor;
    const dx = p.center.x - this.pos.x, dy = p.center.y - (this.pos.y + 1.1);
    const d = Math.hypot(dx, dy) || 1;
    const sp = 16;
    game.projectiles.fire({
      x: this.pos.x + a.facing * .5, y: this.pos.y + 1.15,
      vx: dx / d * sp, vy: dy / d * sp + d * .12, grav: -6,
      dmg: this.dmg, kind: 'arrow', from: 'enemy',
    });
    game.audio?.sfx?.('bow');
  }

  _bossMove(game, p, dt) {
    const def = this.def;
    const ph = def.boss.phases[this.phase];
    const moves = ph.moves;
    const mv = moves[this.moveIdx % moves.length];
    this.moveIdx++;
    const a = this.actor;
    const dir = Math.sign(p.pos.x - this.pos.x) || 1;
    const speedMul = ph.speed || 1;
    switch (mv) {
      case 'charge':
        a.startAttack('dash');
        a.vel.x = a.facing * def.speed * 2.6 * speedMul;
        this.lungeT = .5;
        this.cooldown = 1.4 / speedMul;
        break;
      case 'slam':
        if (a.grounded) {
          a.vel.y = 11;
          this.specialT = .05;
          this._pendingSlam = true;
          a.startAttack('heavy');
          this.cooldown = 1.5 / speedMul;
        }
        break;
      case 'summon': {
        const t = ph.summon || 'ninja';
        game.spawnEnemy(t, this.pos.x + rand(-4, 4), this.pos.y + 2, { fromBoss: true });
        game.fx.spawnBurst(this.center, { count: 18, color: 0x6a4aaa, speed: 6, size: .26, life: .6, glow: true });
        this.cooldown = 2.2 / speedMul;
        break;
      }
      case 'barrage': {
        const kind = ph.barrage || 'dark';
        const n = 3 + this.phase;
        for (let i = 0; i < n; i++) {
          const base = dir > 0 ? 0 : Math.PI;
          const ang = base + (n > 1 ? (i / (n - 1) - .5) * 1.15 : 0);
          game.projectiles.fire({
            x: this.pos.x, y: this.pos.y + 1.3,
            vx: Math.cos(ang) * 11, vy: Math.sin(ang) * -4 + 2,
            grav: -2, dmg: this.dmg * .8, kind: kind === 'shard' ? 'shard' : kind === 'ember' ? 'fire' : 'dark', from: 'enemy',
          });
        }
        this.cooldown = 1.6 / speedMul;
        break;
      }
      case 'blizzard': {
        for (let i = 0; i < 6; i++) {
          game.projectiles.fire({
            x: p.pos.x + rand(-5, 5), y: p.pos.y + 12,
            vx: 0, vy: -14, grav: -4, dmg: this.dmg * .7, kind: 'shard', from: 'enemy', life: 2,
          });
        }
        this.cooldown = 2 / speedMul;
        break;
      }
      case 'blink': {
        const nx = clamp(p.pos.x - dir * 2.2, game.world.level.bounds.x0 + 2, game.world.level.bounds.x1 - 2);
        game.fx.spawnBurst(this.center, { count: 14, color: 0x6a4aaa, speed: 5, size: .22, life: .5, glow: true });
        this.pos.set(nx, this.def.float ? p.pos.y + 1 : game.world.level ? this.pos.y : this.pos.y);
        if (!this.def.float) this.pos.y = p.pos.y;
        game.fx.spawnBurst(this.center, { count: 14, color: 0x6a4aaa, speed: 5, size: .22, life: .5, glow: true });
        this.cooldown = 1.2 / speedMul;
        break;
      }
      case 'block':
        a.beginBlock();
        this.blockT = .8;
        this.cooldown = 1 / speedMul;
        break;
      case 'rage':
        a.play('special', .8);
        this.invulnT = .5;
        game.fx.spawnBurst(this.center, { count: 30, color: 0xff5522, speed: 8, size: .3, life: .8, glow: true });
        game.fx.shake(5, .4);
        this.cooldown = 1.2 / speedMul;
        break;
      default:
        this._meleeAttack(game, p);
    }
  }

  takeHit({ amount, fromPos, stagger = 0, crit = false, knockback = 0, dir = 1, type = 'light' }) {
    if (!this.alive || this.invulnT > 0 || this.dying > 0) return false;
    const a = this.actor;
    // parry (duelists/captains)
    if (a.blocking && this.blockT > 0 && type === 'light' && chance(this.def.parry || .18)) {
      a.play('parry', .3);
      this.game.fx.swordHit(this.center, { color: 0xffffff });
      this.game.fx.damageNumber(this.center, 'PARRY', 'parry');
      return false;
    }
    const blocked = a.blocking && type !== 'special';
    let dmg = amount * (blocked ? .25 : 1) * (crit ? 1.8 : 1);
    dmg = Math.max(1, Math.round(dmg));
    this.hp -= dmg;
    this.alert = true;
    a.takeHitVisual(blocked ? '#8899aa' : crit ? '#ffe9b0' : '#ffffff');
    this.poiseAcc += stagger + (crit ? 10 : 6);
    if (knockback && !blocked) {
      a.vel.x += dir * knockback * (this.def.behavior === 'brute' ? .4 : 1);
      if (!a.grounded) a.vel.y = Math.max(a.vel.y, 2);
    }
    this.game.fx.blood(this.center, dir > 0 ? 0 : Math.PI);
    this.game.fx.damageNumber({ x: this.pos.x, y: this.pos.y + this.actor.h + .3 }, String(dmg), crit ? 'crit' : blocked ? 'block' : '');
    if (blocked) this.game.fx.swordHit(this.center, { color: 0x8899aa });
    else this.game.fx.swordHit(this.center, { crit });
    if (this.poiseAcc >= this.def.poise && !this.isBoss) {
      this.staggerT = .7;
      this.poiseAcc = 0;
      a.play('hit', .7);
      a.vel.x = dir * 3;
    } else if (!blocked && crit) {
      this.staggerT = .3;
      a.play('hit', .3);
    }
    if (this.hp <= 0) { this.die(dir); return true; }
    return true;
  }

  die(dir = 0) {
    if (this.dying > 0 || !this.alive) return;
    this.alive = false;
    this.dead = true;
    this.actor.attack = null;
    this.actor.play('death', 1.1);
    this.dying = 1.6;
    this.game.fx.blood(this.center, dir > 0 ? 0 : Math.PI);
    this.game.fx.spawnBurst(this.center, { count: 20, color: 0x2a2430, speed: 5, size: .26, life: .8, glow: false });
    this.game.onEnemyDeath(this);
  }

  draw(ctx, gfx) {
    if (this.dying > 0 && this.actor.alpha <= .02) return;
    // boss aura
    if (this.isBoss && this.alive) {
      const ph = this.def.boss.phases[this.phase];
      const rage = ph.rage && this.phase > 0;
      gfx.addLight(this.pos.x, this.pos.y + 1, 5, rage ? 0xff3322 : this.def.float ? 0x6a4aaa : 0xffaa55, .5, .3);
    }
    if (this.def.float && this.alive) {
      // shadow wisps under flyers
      gfx.addLight(this.pos.x, this.pos.y - .2, 2.2, 0x6a4aaa, .35, .6);
    }
    this.actor.draw(ctx, gfx);
  }
}