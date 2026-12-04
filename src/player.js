// ============================================================
// player.js — samurai: movement, combat, arts, progression.
// ============================================================
import { Vec3 } from './vec.js';
import { SpriteActor, WEAPONS_2D, WEAPON_MOVES } from './actor.js';
import { bakePlayer } from './sprites.js';
import { clamp, lerp, damp, dampAngle, clamp01, rand, choice, chance, TAU } from './util.js';
import { ITEMS, weaponDamage, armorDef } from './data/items.js';
import { SKILL_MAP, ARTS } from './data/skills.js';

const _v1 = new Vec3(), _v2 = new Vec3(), _v3 = new Vec3();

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
    // ---- progression ----
    this.level = 1; this.xp = 0; this.skillPoints = 0;
    this.gold = 120;
    this.ownedSkills = new Set();
    this.ownedWeapons = { worn_katana: 0 };   // id -> upgrade level
    this.ownedItems = { healing_sake: 2 };
    this.ownedGear = {};                       // armor/charms owned (not yet equipped)
    this.equipment = { weapon: 'worn_katana', helm: 'kasa', body: 'travel_kimono', cloak: 'worn_cloak', charm1: null, charm2: null };
    this.arts = { X: null, C: null };
    this.quickSlots = ['worn_katana'];
    // ---- vitals ----
    this.recalcStats(true);
    this.hp = this.maxHp; this.stamina = this.maxStamina; this.spirit = 0;
    // ---- transform ----
    this.pos = new Vec3(0, 0, 148);
    this.vel = new Vec3();
    this.yaw = Math.PI;
    this.grounded = false; this.coyote = 0;
    this.swimming = false;
    this.dead = false;
    this.reviveUsed = false;
    // ---- combat state ----
    this.state = 'idle';       // idle|move|attack|roll|hit|dead|cast|dash
    this.attack = null;        // {track, idx, t, dur, hitDone, heavy, riposte, lunge}
    this.comboIdx = 0; this.comboTimer = 0;
    this.blocking = false; this.blockHeldAt = -99; this.blockPressedAt = -99;
    this.iFrames = 0; this.rollT = 0; this.rollDir = new Vec3();
    this.hitT = 0; this.staggerT = 0;
    this.riposteTimer = 0;
    this.sprintDelay = 0;
    this.artCooldowns = { X: 0, C: 0 };
    this.lockTarget = null;
    this.hoT = 0; // sakura heal over time
    this.combatTimer = 0;
    this.lastDamageAt = -99;
    this.walkPhase = 0;
    this._stepT = 0;
    this.trailActive = false;
    // ---- rig ----
    this._buildRig();
  }

  // ================= rig (2D sprite actor) =================
  _buildRig() {
    const a = this.appearance;
    const pal = {
      skin: a.skin,
      hair: 0x181210,
      hairStyle: a.hairStyle,
      face: a.face,
      armor: a.armorColor,
      trim: a.trimColor,
      cloth: a.armorColor,
      cloak: a.cloakColor,
      scarf: a.cloakColor,
      helmet: 'kasa',
      kasaColor: 0x8a7248,
      kimonoSleeves: true,
    };
    this.set = bakePlayer('ronin', pal, a.gender === 'female' ? .95 : 1.02);
    this.rig = new SpriteActor(this.set, this.pos.x, this.pos.z, { yaw: this.yaw, maxSpeed: 7.4 });
    this.rig.pos = this.pos;             // keep the shared reference (draw reads rig.pos)
    this.rig.root.position = this.pos;
    this.equipWeaponMesh();
  }
  get center() { return _v3.copy(this.rig.root.position).setY(this.rig.root.position.y + 1); }
  get radius() { return .45; }
  get alive() { return !this.dead; }
  get isPlayer() { return true; }

  equipWeaponMesh(secondary = null) {
    const wid = this.equipment.weapon;
    const w = ITEMS[wid];
    this.rig.setWeapon({ type: w.type, rarity: w.rarity }, 'R', secondary ? { type: secondary.type || 'dual' } : null);
    this.currentWeaponType = w.type;
    // trail color per rarity
    const trailColor = { common: 0xbfe8ff, uncommon: 0x9fe87f, rare: 0x6fb7e8, legendary: 0xffcc55 }[w.rarity] || 0xbfe8ff;
    if (this.game.trail) this.game.trail.mesh.material.uniforms.uColor.value = trailColor;
  }

  // ================= stats =================
  has(skillId) { return this.ownedSkills.has(skillId); }
  bonusOf(charmId) {
    let v = 0;
    for (const slot of ['charm1', 'charm2']) {
      const id = this.equipment[slot];
      if (id && ITEMS[id]?.bonuses[charmId] !== undefined) v += ITEMS[id].bonuses[charmId];
    }
    const bodyId = this.equipment.body, helmId = this.equipment.helm, cloakId = this.equipment.cloak;
    for (const id of [bodyId, helmId, cloakId]) {
      const b = ITEMS[id]?.bonuses?.[charmId];
      if (b) v += b;
    }
    return v;
  }
  recalcStats(full = false) {
    const L = this.level;
    let maxHp = 100 + L * 12 + this.bonusOf('maxHp');
    let maxStam = 100 + L * 5 + this.bonusOf('maxStam');
    if (this.origin === 'hunter') maxStam += 20;
    if (this.has('steady_breath')) maxStam += 25;
    if (this.equipment.body === 'iron_do') maxStam -= 10;
    if (this.equipment.cloak === 'wolf_pelt') maxStam += 10;
    this.maxHp = maxHp;
    this.maxStamina = maxStam;
    this.dmgMult = 1
      + (this.origin === 'swordsmith' ? .1 : 0)
      + (this.has('sharp_edge') ? .1 : 0)
      + (this.has('executioner') ? .08 : 0)
      + this.bonusOf('dmg');
    this.speedMult = this.has('fleet_foot') ? 1.15 : 1;
    this.atkSpeedMult = this.has('swift_blade') ? 1.15 : 1;
    this.spiritMult = 1 + (this.origin === 'monk' ? .25 : 0) + (this.has('inner_fire') ? .25 : 0) + this.bonusOf('spiritGain');
    this.dr = clamp(this.bonusOf('dr'), 0, .5);
    this.stamRegenMult = 1 + (this.has('wind_charm') ? .3 : 0) + (this.has('meditation') ? .25 : 0) + this.bonusOf('stamRegen');
    this.critDmg = 1.6 + this.bonusOf('critDmg') + (this.has('cutting_focus') ? .5 : 0);
    this.parryWindow = .26 + (this.has('aegis') ? .26 : 0) + (this.has('unbreakable') ? .05 : 0);
    this.goldMult = 1 + this.bonusOf('goldFind');
    this.maxCombo = 3 + (this.has('blade_storm') ? 1 : 0);
    this.blockCostMult = this.has('unbreakable') ? .6 : 1;
    this.healMult = this.has('sakura_blessing') ? 1.5 : 1;
    this.defense = 0;
    for (const id of [this.equipment.body, this.equipment.helm, this.equipment.cloak]) {
      const it = ITEMS[id];
      if (it?.def !== undefined) this.defense += armorDef(it, this.equipment[id + '_up'] || 0);
    }
    if (full) { this.hp = this.maxHp; this.stamina = this.maxStamina; }
    this.hp = clamp(this.hp, 0, this.maxHp);
    this.stamina = clamp(this.stamina, 0, this.maxStamina);
  }
  get xpNext() { return Math.round(90 * Math.pow(this.level, 1.5)); }

  // ================= damage & vitals =================
  takeDamage(amount, fromPos, opts = {}) {
    if (this.dead || this.iFrames > 0) {
      if (this.iFrames > 0 && !opts.silent) {
        this.game.fx.damageNumber(this.center, 'DODGE', 'parry');
        this.spirit = clamp(this.spirit + 8 * this.spiritMult, 0, 100);
        if (this.has('phantom_dash')) { this.game.fx.setTimeScale(.35, .35); this.stamina = clamp(this.stamina + 12, 0, this.maxStamina); }
      }
      return 0;
    }
    let dmg = amount;
    // blocking
    if (this.blocking && this.state !== 'roll') {
      const now = this.game.time;
      const sincePress = now - this.blockPressedAt;
      const parried = sincePress <= this.parryWindow && opts.attackId;
      if (parried && !opts.unparriable) {
        this._parry(fromPos, opts);
        return 0;
      }
      dmg *= .25;
      const stamCost = 8 * this.blockCostMult;
      this.stamina -= stamCost;
      this.game.audio.sfx('blockHit', { pos: this.pos });
      this.game.fx.spawnBurst(this.center, { count: 8, color: 0xffcc88, speed: 4, size: .2, life: .3, glow: true });
      if (this.stamina <= 0) { // guard break
        this.stamina = 0; this.blocking = false;
        this._staggerPlayer(.8);
        this.game.ui?.toast('Guard Broken!', 'Your stamina failed you', 'quest');
      }
    } else {
      dmg *= (1 - this.dr) * (1 - this.defense * .012);
      this.hp -= dmg;
      this.lastDamageAt = this.game.time;
      this.combatTimer = 4;
      this.game.emit('playerHurt', { dmg: Math.round(dmg) });
      if (!this.has('unbreakable') || amount > 14) this._flinchPlayer(fromPos, amount);
      this.game.audio.sfx('hurt', { pos: this.pos, vol: 1.2 });
      this.game.ui.damageFlash();
      this.game.fx.blood(this.center.clone().add(_v1.set(0, .2, 0)), fromPos ? _v2.subVectors(this.center, fromPos).normalize() : null);
      this.game.fx.shake(clamp(amount / 30, .1, .5), .3);
      this.spirit = clamp(this.spirit + 5 * this.spiritMult, 0, 100);
      if (this.hp <= 0) {
        if (this.bonusOf('revive') > 0 && !this.reviveUsed) {
          this.reviveUsed = true;
          this.hp = 1;
          this.game.fx.parryFlash(this.center);
          this.game.audio.sfx('levelup');
          this.game.ui.toast('Phoenix Feather', 'Death bows to you — once.', 'ach');
          this.iFrames = 1.5;
        } else {
          this.hp = 0;
          this.die();
        }
      }
    }
    return dmg;
  }
  _parry(fromPos, opts) {
    this.game.audio.sfx('parry', { pos: this.pos });
    this.game.fx.parryFlash(this.center);
    this.game.fx.hitStop(.12, .12);
    this.game.fx.setTimeScale(.25, .55);
    this.spirit = clamp(this.spirit + 20 * this.spiritMult, 0, 100);
    this.riposteTimer = 1.4;
    this.hp = clamp(this.hp + (this.has('aegis') ? this.maxHp * .03 : 0), 0, this.maxHp);
    this.game.fx.damageNumber(this.center, 'PARRY!', 'parry');
    this.game.achv('ach_parry');
    // stagger the attacker if melee
    if (opts.attacker && opts.attacker.stagger) opts.attacker.stagger(.9, this.pos);
    this.game.emit('parry', { fromPos });
  }
  _flinchPlayer(fromPos, amount) {
    if (this.state === 'attack' && amount < 12) return; // light hits don't cancel
    this.state = 'hit'; this.hitT = .32;
    this.rig.play('hit', .32);
    this.attack = null;
    if (fromPos) {
      _v1.subVectors(this.pos, fromPos).setY(0).normalize().multiplyScalar(2.4);
      this.vel.add(_v1);
    }
  }
  _staggerPlayer(dur) {
    this.state = 'hit'; this.hitT = dur;
    this.rig.play('stagger', dur);
    this.blocking = false;
  }
  die() {
    this.dead = true;
    this.state = 'dead';
    this.rig.play('death');
    this.game.audio.sfx('death', { pos: this.pos, vol: 1.4 });
    this.game.onPlayerDeath();
  }
  heal(amount) {
    const before = this.hp;
    this.hp = clamp(this.hp + amount * this.healMult, 0, this.maxHp);
    const gained = Math.round(this.hp - before);
    if (gained > 0) this.game.fx.damageNumber(this.center, '+' + gained, 'heal');
    return gained;
  }
  addXp(n) {
    this.xp += Math.round(n);
    this.game.audio.sfx('xp');
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level++;
      this.skillPoints++;
      this.recalcStats();
      this.hp = this.maxHp; this.stamina = this.maxStamina;
      this.game.audio.sfx('levelup');
      this.game.ui.levelUpFlare(this.level);
      this.game.fx.spawnBurst(this.center.clone().setY(this.pos.y + .5), { count: 40, color: 0xffd977, speed: 5, size: .3, life: 1.2, glow: true, grav: 2 });
      this.game.fx.rings.spawn(this.pos, { color: 0xffd977, maxR: 6, dur: .9 });
      this.game.emit('levelup', { level: this.level });
      if (this.level >= 5) this.game.achv('ach_level5');
      if (this.level >= 10) this.game.achv('ach_level10');
    }
    this.game.ui.updateHud();
  }
  addGold(n) {
    n = Math.round(n * this.goldMult);
    this.gold += n;
    if (this.gold >= 2000) this.game.achv('ach_rich');
    this.game.ui.updateHud();
  }

  // ================= inventory ops =================
  ownsWeapon(id) { return id in this.ownedWeapons; }
  acquireWeapon(id, upLevel = 0) {
    if (!(id in this.ownedWeapons)) this.ownedWeapons[id] = upLevel;
    else this.ownedWeapons[id] = Math.max(this.ownedWeapons[id], upLevel);
    if (!this.quickSlots.includes(id) && this.quickSlots.length < 4) this.quickSlots.push(id);
    if (ITEMS[id].rarity === 'legendary') this.game.achv('ach_legendary');
  }
  acquireItem(id, n = 1) {
    const it = ITEMS[id];
    if (it && (it.kind === 'armor' || it.kind === 'charm')) {
      this.ownedGear[id] = (this.ownedGear[id] || 0) + n;
    }
    this.ownedItems[id] = (this.ownedItems[id] || 0) + n;
  }
  consumeItem(id, n = 1) {
    if ((this.ownedItems[id] || 0) < n) return false;
    this.ownedItems[id] -= n;
    if (this.ownedItems[id] <= 0) delete this.ownedItems[id];
    return true;
  }
  countItem(id) { return this.ownedItems[id] || 0; }
  equipWeapon(id) {
    if (!this.ownsWeapon(id)) return;
    this.equipment.weapon = id;
    if (!this.quickSlots.includes(id)) this.quickSlots.unshift(id), this.quickSlots.pop();
    this.equipWeaponMesh();
    this.game.audio.sfx('clash', { vol: .5 });
    this.game.ui.updateHud();
  }
  cycleWeapon(dir = 1) {
    const slots = this.quickSlots;
    if (slots.length < 2) return;
    let i = slots.indexOf(this.equipment.weapon);
    i = (i + dir + slots.length) % slots.length;
    this.equipWeapon(slots[i]);
  }
  equipArmor(id, slot) {
    this.equipment[slot] = id;
    this.recalcStats();
  }
  unlockSkill(id) {
    const s = SKILL_MAP[id];
    if (!s || this.ownedSkills.has(id) || this.skillPoints < s.cost) return false;
    for (const r of s.requires) if (!this.ownedSkills.has(r)) return false;
    this.skillPoints -= s.cost;
    this.ownedSkills.add(id);
    this.recalcStats();
    // auto-equip arts
    for (const [k, art] of Object.entries(ARTS)) {
      if (art.skill === id) {
        if (!this.arts.X) this.arts.X = art.id;
        else if (!this.arts.C) this.arts.C = art.id;
      }
    }
    if (this.ownedSkills.size >= 8) this.game.achv('ach_skills');
    this.game.audio.sfx('questUpdate');
    return true;
  }
  useItem(id) {
    const it = ITEMS[id];
    if (!it || !this.consumeItem(id)) return false;
    if (it.use === 'heal') { this.heal(this.maxHp * it.heal); this.game.audio.sfx('potion'); }
    else if (it.use === 'elixir') { this.heal(this.maxHp); this.stamina = this.maxStamina; this.game.audio.sfx('potion'); }
    else if (it.use === 'spirit') { this.spirit = clamp(this.spirit + 100 * it.spirit, 0, 100); this.game.audio.sfx('potion'); }
    else if (it.use === 'kunai') { // throw
      this.game.throwKunai();
      return 'thrown';
    }
    this.game.ui.updateHud();
    return true;
  }

  // ================= actions =================
  tryJump() {
    if (this.dead) return;
    if ((this.grounded || this.coyote > 0) && this.stamina > 4) {
      this.vel.y = 8.6;
      this.grounded = false; this.coyote = 0;
      this.stamina -= 4;
      this.rig.play('jump', .4);
      this.game.audio.sfx('jump', { pos: this.pos, vol: .5 });
    }
  }
  tryRoll(wishDir) {
    if (this.dead || this.state === 'roll') return;
    const cost = this.has('wind_step') ? 14 : 20;
    if (this.stamina < cost) { this.game.ui.hint('No stamina to dodge!'); return; }
    this.stamina -= cost;
    this.sprintDelay = .6;
    this.state = 'roll';
    this.rollT = 0;
    this.rollDur = this.has('wind_step') ? .62 : .5;
    this.iFrames = .42;
    if (wishDir.lengthSq() > .01) this.rollDir.copy(wishDir).setY(0).normalize();
    else this.rollDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.yaw = Math.atan2(this.rollDir.x, this.rollDir.z);
    this.attack = null; this.blocking = false;
    this.rig.play('roll', this.rollDur);
    this.game.audio.sfx('roll', { pos: this.pos });
    this.game.fx.dust(this.pos, 6);
  }
  tryLightAttack() {
    if (this.dead || this.state === 'roll' || this.state === 'hit') return;
    if (this.attack) {
      // combo buffering: allow chaining in recovery window
      if (this.attack.hitDone && this.attack.idx < this.maxCombo && this.attack.t > this.attack.dur * .55) {
        this._startAttack(this.attack.idx + 1, false);
      }
      return;
    }
    this._startAttack(this.comboTimer > 0 ? this.comboIdx % this.maxCombo : 0, false);
  }
  tryHeavyAttack() {
    if (this.dead || this.state === 'roll' || this.state === 'hit') return;
    if (this.attack && !this.attack.hitDone) return;
    this._startAttack(0, true);
  }
  _startAttack(idx, heavy) {
    const w = ITEMS[this.equipment.weapon];
    const moves = WEAPON_MOVES[w.type] || WEAPON_MOVES.katana;
    const trackName = heavy ? (w.type === 'spear' ? 'thrust' : w.type === 'dual' ? 'spin' : 'overhead') : moves[idx % moves.length];
    const speed = (w.speed || 1) * this.atkSpeedMult;
    const baseDur = { slashDown: .62, slashSide: .55, thrust: .6, smash: .9, spin: .8, overhead: .75 }[trackName];
    const dur = baseDur / speed * (heavy ? 1.35 : 1);
    this.attack = { track: trackName, idx, t: 0, dur, hitDone: false, heavy, riposte: this.riposteTimer > 0 && heavy, lunge: heavy ? 3.4 : 2.1 };
    this.state = 'attack';
    this.blocking = false;
    this.rig.play(trackName, dur);
    // face: lock target or camera forward
    const faceYaw = this._resolveFacing();
    this.yaw = faceYaw;
    this.rig.root.rotation.y = faceYaw;
    // sfx at swing moment (scheduled via game loop timing — play now, close enough)
    const w2 = heavy ? 'swingHeavy' : 'swing';
    this.game.audio.sfx(w2, { pos: this.pos, rate: w.type === 'dual' ? 1.2 : w.type === 'odachi' ? .8 : 1, delay: dur * .3 });
    // trail
    this.trailActive = true;
    if (!this.attack.riposte) this.comboIdx = idx + 1;
    this.comboTimer = 0;
  }
  _resolveFacing() {
    const t = this.lockTarget;
    if (t && t.alive) return Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
    // 2D: face the cursor
    const m = this.game.input.mouseWorld(this.game.gfx);
    if (m) {
      const dx = m.x - this.pos.x, dz = m.y - this.pos.z;
      if (dx * dx + dz * dz > .4) return Math.atan2(dx, dz);
    }
    return this.yaw;
  }
  tryArt(slot) {
    const artId = this.arts[slot];
    if (!artId) { this.game.ui.hint('No technique bound to ' + slot + ' — unlock arts in Techniques (K)'); return; }
    const art = ARTS[artId];
    if (this.artCooldowns[slot] > 0) { this.game.ui.hint(art.name + ' is recovering…'); return; }
    if (this.spirit < art.spiritCost) { this.game.ui.hint('Not enough Spirit (' + Math.floor(this.spirit) + '/' + art.spiritCost + ')'); return; }
    if (this.dead || this.state === 'roll') return;
    this.spirit -= art.spiritCost;
    this.artCooldowns[slot] = art.cooldown;
    this.state = 'cast';
    this.attack = null;
    const yaw = this._resolveFacing();
    this.yaw = yaw; this.rig.root.rotation.y = yaw;
    this.rig.play('cast', .5);
    this.castArt = { id: art.id, t: 0, fired: false };
    this.game.audio.sfx(slot === 'X' && artId === 'art_iai' ? 'iai' : 'storm', { pos: this.pos });
    this.game.ui.updateHud();
  }
  _fireArt(artId) {
    const g = this.game;
    const fwd = _v1.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    if (artId === 'art_spirit_wave') {
      g.projectiles.fire({
        pos: this.center.clone().addScaledVector(fwd, 1),
        dir: fwd, speed: 26, color: 0x77ddff, kind: 'orb', dmg: this._dmg(2.6), radius: .9, life: 1.4, fromPlayer: true, owner: this,
      });
      g.fx.rings.spawn(this.pos, { color: 0x66d9e8, maxR: 3, dur: .4 });
      g.fx.shake(.15, .2);
    } else if (artId === 'art_tempest') {
      this.tempestT = 0;
      g.audio.sfx('storm', { pos: this.pos });
    } else if (artId === 'art_iai') {
      // dash forward 9m, damage all in path
      this.state = 'dash';
      this.dashT = 0; this.dashDur = .28;
      this.dashDir = fwd.clone();
      this.iFrames = .3;
      this.iaiHits = new Set();
      g.audio.sfx('iai', { pos: this.pos });
      g.fx.sakuraBurst(this.center, 10);
    } else if (artId === 'art_sakura') {
      this.hoT = 6;
      g.fx.spawnBurst(this.center.clone().setY(this.pos.y + 1), { count: 30, color: 0xf0b0c4, speed: 3, size: .3, life: 1.5, glow: false, grav: -1 });
      g.audio.sfx('heal', { pos: this.pos });
    }
  }
  _dmg(mult, heavy = false) {
    const w = ITEMS[this.equipment.weapon];
    let base = weaponDamage(w, this.ownedWeapons[w.id] || 0) * mult * this.dmgMult;
    if (heavy) base *= 2.1;
    if (this.bonusOf('lowDmg') > 0 && this.hp < this.maxHp * .5) base *= 1 + this.bonusOf('lowDmg');
    return base;
  }

  // ================= attack hit resolution =================
  _resolveAttackHits() {
    const a = this.attack;
    const g = this.game;
    const w = ITEMS[this.equipment.weapon];
    const reach = (w.reach || 2.5) + (this.ownedWeapons[w.id] || 0) * .06 + (a.heavy ? .4 : 0);
    const arc = a.track === 'thrust' ? .8 : a.track === 'spin' ? TAU : 1.9;
    const fwd = _v1.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const hits = [];
    for (const e of g.enemies) {
      if (!e.alive) continue;
      _v2.subVectors(e.pos, this.pos).setY(0);
      const d = _v2.length();
      if (d > reach + e.radius) continue;
      if (arc < TAU) {
        const dot = _v2.clone().normalize().dot(fwd);
        if (dot < Math.cos(arc / 2) && d > 1.2) continue;
      }
      hits.push(e);
    }
    if (hits.length === 0) {
      // whiff — small spark on blade
      return false;
    }
    let anyKill = false;
    for (const e of hits) {
      let dmg = this._dmg(a.riposte ? 3 : (a.heavy ? 2.1 : this._comboMult(a.idx)), a.heavy);
      let crit = false;
      // backstab
      const toEnemy = Math.atan2(e.pos.x - this.pos.x, e.pos.z - this.pos.z);
      const fromEnemy = Math.atan2(this.pos.x - e.pos.x, this.pos.z - e.pos.z);
      let angDiff = Math.abs(((toEnemy - fromEnemy + Math.PI) % TAU + TAU) % TAU - Math.PI);
      if (angDiff > 2.1 && this.has('assassins_art')) { dmg *= 2; crit = true; }
      else if (chance(.1 + (a.riposte ? 1 : 0))) { dmg *= this.critDmg; crit = true; }
      if (a.riposte) crit = true;
      if (this.has('thousand_cuts') && (a.idx + 1) % 4 === 0) dmg *= 2;
      dmg = Math.round(dmg);
      // finisher check
      const finThreshold = this.has('executioner') ? .4 : .25;
      if (!e.isBoss && e.staggered && e.hp / e.maxHp < finThreshold && (a.heavy || a.riposte)) {
        g.executeEnemy(e, this);
        anyKill = true;
        continue;
      }
      const killed = e.takeDamage({ amount: dmg, fromPos: this.pos, stagger: a.heavy ? (this.has('deep_cuts') ? 1.2 : .8) : .35, crit, knockback: a.heavy ? 2.2 : .8, dir: fwd.clone() });
      if (killed) anyKill = true;
      const hitPos = e.center.clone ? e.center.clone() : e.center;
      g.fx.swordHit(hitPos, { crit });
      g.audio.playAt('hit', hitPos, { rate: rand(.9, 1.15) });
      if (crit) { g.audio.playAt('clash', hitPos, { rate: .7, vol: .6 }); g.fx.hitStop(.06, .05); }
      g.fx.damageNumber(hitPos, String(dmg) + (crit ? '!' : ''), crit ? 'crit' : '');
      this.spirit = clamp(this.spirit + (crit ? 6 : 3.5) * this.spiritMult, 0, 100);
      if (this.has('sakura_blessing')) this.heal(this.maxHp * .008);
      g.emit('playerHit', { enemy: e, dmg, crit });
    }
    if (a.riposte) { this.riposteTimer = 0; g.fx.setTimeScale(.3, .3); }
    return true;
  }
  _comboMult(idx) { return [1, .9, 1.15, 1.45][idx % 4]; }

  throwKunai() {
    if (this.countItem('kunai') <= 0) return false;
    this.consumeItem('kunai');
    const fwd = _v1.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.game.projectiles.fire({
      pos: this.center.clone().addScaledVector(fwd, .6), dir: fwd.add(_v2.set(0, .02, 0)), speed: 30,
      color: 0xcccccc, kind: 'kunai', dmg: Math.round(this._dmg(1.6)), radius: .25, life: 1.2, fromPlayer: true, owner: this,
    });
    this.game.audio.sfx('throwKnife', { pos: this.pos });
    return true;
  }

  // ================= main update =================
  update(dt, input, camera, world) {
    const g = this.game;
    g.audio.setListener(this.pos.x, this.pos.y + 1.5, this.pos.z, -Math.sin(this.camYaw || this.yaw), -Math.cos(this.camYaw || this.yaw));
    if (this.dead) {
      this.rig.update(dt, g.time);
      return;
    }
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    this.riposteTimer = Math.max(0, this.riposteTimer - dt);
    this.iFrames = Math.max(0, this.iFrames - dt);
    this.artCooldowns.X = Math.max(0, this.artCooldowns.X - dt);
    this.artCooldowns.C = Math.max(0, this.artCooldowns.C - dt);
    this.sprintDelay = Math.max(0, this.sprintDelay - dt);
    this.combatTimer = Math.max(0, this.combatTimer - dt);
    if (this.castArt) {
      this.castArt.t += dt;
      if (!this.castArt.fired && this.castArt.t > .22) { this.castArt.fired = true; this._fireArt(this.castArt.id); }
      if (this.castArt.t > .5) this.castArt = null;
    }
    if (this.tempestT !== undefined && this.tempestT >= 0) {
      this.tempestT += dt;
      // two ticks
      const tick = Math.floor(this.tempestT / .35);
      if (tick !== this._tempestTick && this.tempestT < .8) {
        this._tempestTick = tick;
        g.fx.rings.spawn(this.pos, { color: 0x99eeff, maxR: 4.6, dur: .3 });
        g.audio.sfx('storm', { pos: this.pos, vol: .6 });
        for (const e of g.enemies) {
          if (!e.alive) continue;
          if (e.pos.distanceTo(this.pos) < 4.8) {
            const dmg = Math.round(this._dmg(1.3));
            e.takeDamage({ amount: dmg, fromPos: this.pos, stagger: .5, knockback: 1.6, dir: _v1.subVectors(e.pos, this.pos).setY(0).normalize() });
            g.fx.swordHit(e.center.clone ? e.center.clone() : e.center, {});
            g.fx.damageNumber(e.center, String(dmg), '');
          }
        }
      }
      if (this.tempestT > .8) { this.tempestT = -1; this._tempestTick = -1; }
    }
    if (this.hoT > 0) {
      this.hoT -= dt;
      this._hoT = (this._hoT || 0) + dt;
      if (this._hoT > .5) { this._hoT = 0; this.heal(this.maxHp * .012); g.fx.spawnGlow(this.pos.x + rand(-.5, .5), this.pos.y + rand(.5, 1.8), this.pos.z + rand(-.5, .5), 0xf0b0c4, .25, .6, 1); }
      if (this.hoT <= 0) this._hoT = 0;
    }

    // ---- input -> wish direction (screen-relative: top-down 2D) ----
    let ix = 0, iz = 0;
    const gp = g.input.pollGamepad?.() || null;
    if (input.enabled) {
      if (input.isDown('KeyW') || input.isDown('ArrowUp')) iz -= 1;
      if (input.isDown('KeyS') || input.isDown('ArrowDown')) iz += 1;
      if (input.isDown('KeyA') || input.isDown('ArrowLeft')) ix -= 1;
      if (input.isDown('KeyD') || input.isDown('ArrowRight')) ix += 1;
      if (gp) { ix += gp.moveX; iz += gp.moveY; }
    }
    const wish = _v2.set(0, 0, 0);
    if (ix || iz) {
      const len = Math.hypot(ix, iz);
      wish.set(ix / len, 0, iz / len);
    }
    const moving = wish.lengthSq() > .01;

    // ---- actions ----
    if (input.enabled && !g.uiOpen) {
      if (input.wasPressed('Space') || gp?.jump) this.tryJump();
      if (input.wasPressed('KeyF') || gp?.dodge) this.tryRoll(wish);
      if (input.mousePressed(0) || gp?.attack) this.tryLightAttack();
      if (input.rmbTapHeavy() || (gp?.heavy && !this._gpHeavyHeld)) this.tryHeavyAttack();
      if (gp?.heavy) this._gpHeavyHeld = true; else this._gpHeavyHeld = false;
      this.blocking = input.isDown('KeyQ') || !!gp?.block;
      if (this.blocking && !this._blockWas) this.blockPressedAt = g.time;
      this._blockWas = this.blocking;
      if (input.wasPressed('KeyX') || gp?.special) this.tryArt('X');
      if (input.wasPressed('KeyC')) this.tryArt('C');
      if (input.wasPressed('Digit1')) this._quickSlot(0);
      if (input.wasPressed('Digit2')) this._quickSlot(1);
      if (input.wasPressed('Digit3')) this._quickSlot(2);
      if (input.wasPressed('Digit4')) this._quickSlot(3);
      if (input.wasPressed('KeyR')) { // quick heal
        const id = this.ownedItems['greater_healing'] ? 'greater_healing' : 'healing_sake';
        if (this.ownedItems[id]) this.useItem(id);
        else g.ui.hint('No healing sake left!');
      }
      if (input.wasPressed('KeyV')) this.toggleLock();
      if (gp?.map) g.ui.toggleMap?.();
    } else {
      this.blocking = false;
    }

    // lock target refresh
    if (this.lockTarget && (!this.lockTarget.alive || this.lockTarget.pos.distanceTo(this.pos) > 40)) this.lockTarget = null;
    if (this.lockTarget) {
      // soft face while blocking/idle
      if (this.state !== 'attack' && this.state !== 'roll') {
        const ty = Math.atan2(this.lockTarget.pos.x - this.pos.x, this.lockTarget.pos.z - this.pos.z);
        this.yaw = dampAngle(this.yaw, ty, 8, dt);
      }
    }

    // ---- movement ----
    this.swimming = world.inWater(this.pos.x, this.pos.z);
    let speed = 4.4 * this.speedMult;
    const sprintHeld = (input.isDown('ShiftLeft') || input.isDown('ShiftRight') || gp?.sprint) && moving && this.stamina > 0 && !this.blocking && this.state !== 'attack';
    if (sprintHeld) {
      speed = 7.4 * this.speedMult;
      this.stamina -= 9 * dt;
      this.sprintDelay = .35;
      if (this.stamina < 0) this.stamina = 0;
    }
    if (this.state === 'attack') speed *= .25;
    if (this.state === 'hit') speed = 0;
    if (this.blocking) speed *= .45;
    if (this.swimming) speed *= .5;
    if (!this.grounded && !this.swimming) speed *= .92;

    // roll / dash movement overrides
    if (this.state === 'roll') {
      this.rollT += dt;
      const rs = 9.5 * (this.has('wind_step') ? 1.15 : 1);
      this.vel.x = this.rollDir.x * rs; this.vel.z = this.rollDir.z * rs;
      if (this.rollT >= this.rollDur) { this.state = moving ? 'move' : 'idle'; }
    } else if (this.state === 'dash') {
      this.dashT += dt;
      this.vel.x = this.dashDir.x * 30; this.vel.z = this.dashDir.z * 30;
      g.fx.spawnGlow(this.pos.x, this.pos.y + .8, this.pos.z, 0xff8866, .4, .3, 0);
      // iai damage along path
      for (const e of g.enemies) {
        if (!e.alive || this.iaiHits.has(e)) continue;
        if (e.pos.distanceTo(this.pos) < 2.6) {
          this.iaiHits.add(e);
          const dmg = Math.round(this._dmg(3.2));
          const finThreshold = this.has('executioner') ? .4 : .25;
          if (!e.isBoss && e.staggered && e.hp / e.maxHp < finThreshold) { g.executeEnemy(e, this); }
          else {
            e.takeDamage({ amount: dmg, fromPos: this.pos, stagger: 1.1, crit: true, knockback: 2.6, dir: this.dashDir.clone() });
            g.fx.swordHit(e.center.clone ? e.center.clone() : e.center, { crit: true });
            g.audio.playAt('clash', e.center, { rate: .8 });
            g.fx.damageNumber(e.center, String(dmg), 'crit');
            g.fx.setTimeScale(.25, .4);
          }
          this.spirit = clamp(this.spirit + 8 * this.spiritMult, 0, 100);
        }
      }
      if (this.dashT >= this.dashDur) { this.state = 'idle'; }
    } else {
      // normal acceleration
      const accel = this.grounded ? 14 : 5;
      const tvx = wish.x * speed, tvz = wish.z * speed;
      this.vel.x = damp(this.vel.x, tvx, accel, dt);
      this.vel.z = damp(this.vel.z, tvz, accel, dt);
      if (moving && this.state !== 'attack' && this.state !== 'hit') {
        const targetYaw = Math.atan2(wish.x, wish.z);
        this.yaw = dampAngle(this.yaw, targetYaw, 12, dt);
        this.state = 'move';
      } else if (this.state === 'move' && !moving) this.state = 'idle';
    }

    // gravity & vertical
    if (!this.swimming) {
      this.vel.y -= 23 * dt;
    } else {
      // swim: bob at surface
      const surfY = -0.55;
      this.pos.y = damp(this.pos.y, surfY + Math.sin(g.time * 2) * .06, 6, dt);
      this.vel.y = 0;
      this.grounded = true;
      this.rig.setSpecial(null);
    }

    // integrate
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.y += this.vel.y * dt;

    // world bounds
    const dc = Math.hypot(this.pos.x - 0, this.pos.z - (-60));
    if (dc > world.boundsR && !world.inDungeon(this.pos.x, this.pos.z)) {
      const k = world.boundsR / dc;
      this.pos.x *= k; this.pos.z = (this.pos.z + 60) * k - 60;
      this.vel.multiplyScalar(.3);
    }
    // colliders push-out
    for (const c of world.colliders) {
      const dx = this.pos.x - c.x, dz = this.pos.z - c.z;
      const d = Math.hypot(dx, dz);
      const minD = c.r + .4;
      if (d < minD && d > .001) {
        const push = (minD - d);
        this.pos.x += dx / d * push; this.pos.z += dz / d * push;
      }
    }
    // ground
    const gy = world.groundAt(this.pos.x, this.pos.z);
    if (!this.swimming && this.pos.y <= gy) {
      if (!this.grounded && this.vel.y < -16) {
        // fall damage
        const fd = (-this.vel.y - 16) * 2.2;
        if (fd > 2) {
          this.takeDamage(Math.round(fd), null, { silent: false });
          g.audio.sfx('land', { pos: this.pos, vol: 1.4 });
          g.fx.dust(this.pos, 10);
        }
      }
      this.pos.y = gy;
      this.vel.y = 0;
      if (!this.grounded) { g.audio.sfx('land', { pos: this.pos, vol: .6 }); g.fx.dust(this.pos, 4); }
      this.grounded = true;
      this.coyote = .12;
    } else {
      this.grounded = false;
      this.coyote = Math.max(0, this.coyote - dt);
    }

    // ---- attack progression & hit timing ----
    if (this.attack) {
      const a = this.attack;
      a.t += dt;
      const prog = a.t / a.dur;
      // lunge forward during active frames
      if (prog > .3 && prog < .62) {
        const fwd = _v1.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        this.pos.addScaledVector(fwd, a.lunge * dt * 2.2);
      }
      // trail on during swing
      if (prog > .3 && prog < .75) {
        if (!this._trailOn) { this._trailOn = true; g.trail?.begin(); }
      } else if (this._trailOn && prog >= .75) { this._trailOn = false; g.trail?.end(); }
      if (!a.hitDone && prog >= .42) {
        a.hitDone = true;
        this._resolveAttackHits();
        this.comboTimer = a.dur + .45;
      }
      if (a.t >= a.dur) {
        this.attack = null;
        this.state = 'idle';
        if (this._trailOn) { this._trailOn = false; g.trail?.end(); }
      }
    }
    if (this.state === 'hit') {
      this.hitT -= dt;
      if (this.hitT <= 0) this.state = 'idle';
    }

    // ---- stamina / spirit / regen ----
    if (this.sprintDelay <= 0 && this.state !== 'roll') {
      this.stamina = clamp(this.stamina + 15 * this.stamRegenMult * dt * (this.blocking ? .3 : 1), 0, this.maxStamina);
    }
    if (this.has('meditation') && this.combatTimer <= 0) {
      this.hp = clamp(this.hp + this.maxHp * .015 * dt, 0, this.maxHp);
    }
    if (this.swimming) this.stamina = clamp(this.stamina - 3 * dt, 0, this.maxStamina);

    // ---- footsteps ----
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && horizSpeed > 1.2 && this.state !== 'roll') {
      this._stepT -= dt * horizSpeed;
      if (this._stepT <= 0) {
        this._stepT = 2.2;
        if (!this.has('silent_step')) {
          const hh = world.heightAt(this.pos.x, this.pos.z);
          const surf = hh < .8 ? 'step_grass' : hh > 30 ? (g.region?.id === 'snow' ? 'step_snow' : 'step_stone') : 'step_dirt';
          g.audio.playAt(surf, this.pos, { vol: sprintHeld ? 1 : .6 });
        }
      }
    }

    // ---- rig animation ----
    this.rig.move.speed = horizSpeed;
    this.rig.move.maxSpeed = 7.4 * this.speedMult;
    this.rig.move.grounded = this.grounded;
    this.rig.move.swim = this.swimming;
    this.rig.move.moving = horizSpeed > .5;
    if (this.state !== 'attack' && this.state !== 'roll' && this.state !== 'hit' && this.state !== 'dash' && !this.isAnimatingSpecial()) {
      this.rig.setSpecial(this.blocking ? 'block' : (g.inCombat ? 'combat' : null));
    } else if (this.state === 'attack' || this.state === 'roll') {
      this.rig.setSpecial(null);
    }
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
    this.rig.update(dt, g.time);

    // ---- trail update (blade tip is already world-space) ----
    if (g.trail) {
      const tip = this._trailOn ? this.rig.bladeTip : null;
      g.trail.update(dt, tip, null);
    }
  }
  isAnimatingSpecial() { return false; }

  draw(ctx, gfx) { this.rig.draw(ctx, gfx); }

  toggleLock() {
    const g = this.game;
    if (this.lockTarget) { this.lockTarget = null; return; }
    // find best target: nearest enemy near the cursor (or in front) within 34
    const m = g.input.mouseWorld(g.gfx);
    let aimX = this.pos.x + Math.sin(this.yaw) * 10, aimZ = this.pos.z + Math.cos(this.yaw) * 10;
    if (m) { aimX = m.x; aimZ = m.y; }
    let best = null, bestScore = -1;
    for (const e of g.enemies) {
      if (!e.alive || e.hidden) continue;
      const to = _v2.subVectors(e.pos, this.pos);
      const d = Math.hypot(to.x, to.z);
      if (d > 34) continue;
      const aimD = Math.hypot(e.pos.x - aimX, e.pos.z - aimZ);
      if (aimD > 7) continue;
      const score = 2 - aimD / 8 - d / 40;
      if (score > bestScore) { bestScore = score; best = e; }
    }
    this.lockTarget = best;
    if (best) g.audio.sfx('uiClick', { vol: .4 });
    g.ui.hint(best ? 'Locked on — ' + best.def.name : 'No target in sight', 1200);
  }
  _quickSlot(i) {
    const id = this.quickSlots[i];
    if (id && this.ownsWeapon(id) && id !== this.equipment.weapon) this.equipWeapon(id);
  }

  get isInCombat() { return this.combatTimer > 0; }

  // ================= save =================
  serialize() {
    return {
      name: this.name, origin: this.origin, appearance: this.appearance,
      level: this.level, xp: this.xp, skillPoints: this.skillPoints, gold: this.gold,
      ownedSkills: [...this.ownedSkills],
      ownedWeapons: this.ownedWeapons, ownedItems: this.ownedItems, ownedGear: this.ownedGear,
      equipment: this.equipment, arts: this.arts, quickSlots: this.quickSlots,
      hp: this.hp, stamina: this.stamina, spirit: this.spirit, reviveUsed: this.reviveUsed,
      pos: { x: this.pos.x, y: this.pos.y, z: this.pos.z },
    };
  }
  deserialize(d) {
    this.name = d.name; this.origin = d.origin; this.appearance = d.appearance;
    this.level = d.level; this.xp = d.xp; this.skillPoints = d.skillPoints; this.gold = d.gold;
    this.ownedSkills = new Set(d.ownedSkills);
    this.ownedWeapons = d.ownedWeapons; this.ownedItems = d.ownedItems; this.ownedGear = d.ownedGear || {};
    this.equipment = d.equipment; this.arts = d.arts; this.quickSlots = d.quickSlots;
    this.hp = d.hp; this.stamina = d.stamina; this.spirit = d.spirit || 0; this.reviveUsed = d.reviveUsed;
    this.pos.set(d.pos.x, 0, d.pos.z);
    this.rig.pos = this.pos;
    this.rig.root.position = this.pos;
    this.recalcStats(true);
    this.hp = d.hp;
    this.equipWeaponMesh();
    this.dead = false; this.state = 'idle'; this.attack = null;
    this.rig.mode = 'locomotion';
  }
}