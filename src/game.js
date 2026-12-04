// ============================================================
// game.js — the heart: boot, state machine, region flow,
// spawning, combat resolution, pickups, interaction, bosses,
// checkpoints, save/load, camera direction, rendering order.
// ============================================================
import { Gfx } from './gfx.js';
import { clamp, clamp01, lerp, damp, rand, randInt } from './util.js';
import { css } from './vec.js';
import { World } from './world.js';
import { bakeProp } from './props.js';
import { ART_PER_UNIT } from './sprites.js';
import { Player } from './player.js';
import { Enemy } from './enemies.js';
import { FX, SwordTrail, ProjectilePool } from './effects.js';
import { Weather } from './weather.js';
import { UI } from './ui.js';
import { Quests } from './quests.js';
import { NPC } from './npcs.js';
import { AudioSys } from './audio.js';
import { Input } from './input.js';
import { WEAPONS, ARMOR, BOSS_INTROS, STORY, NPC_LINES } from './data/defs.js';
import { loadSettings, saveSettings, saveGame, loadGame, hasAnySave } from './save.js';

const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.state = 'boot';
    this.settings = loadSettings();
    this.audio = new AudioSys();
    this.gfx = new Gfx(canvas);
    this.fx = new FX(this.gfx, document.body);
    this.fx.settings.showDamage = this.settings.showDamage !== false;
    this.fx.shakeScale = this.settings.shake ?? 1;
    this.weather = new Weather(this.gfx);
    this.world = new World();
    this.trail = new SwordTrail(this.gfx);
    this.projectiles = new ProjectilePool(this.gfx, this.fx);
    this.projectiles.onHit = (proj, t) => this._projHit(proj, t);
    this.input = new Input(this);
    this.ui = new UI(this);
    this.quests = new Quests(this);
    this.player = null;
    this.enemies = [];
    this.npcs = [];
    this.pickups = [];
    this.time = 0;
    this.playtime = 0;
    this._regionId = 'village';
    this._bosses = new Set();
    this._looted = new Set();
    this._cps = new Set();
    this._revealed = new Set();
    this._bossFight = null;
    this._bossEnemy = null;
    this._gateLock = false;
    this._hazCd = 0;
    this._interactAction = null;
    this._footT = 0;
    this._autosaveT = 0;
    this._lastCheckpoint = null;
    this._spawnFrom = null;
    this._lastSlot = 0;
    this._menuCam = 0;
    this.stats = { kills: 0, deaths: 0, bosses: 0, chests: 0, gold: 0, dmgDealt: 0 };
    this.difficulty = this.settings.difficulty || 'normal';
    this._last = performance.now();
    this._ngT = 0;
    this.onAction = null;
  }

  // ================= init =================
  async init() {
    this.ui.setLoading(.05, 'Forging sprites…');
    this._bootLoop();
    await new Promise(r => setTimeout(r, 50));
    this.world.build((p, name) => this.ui.setLoading(.1 + p * .8, 'Assembling ' + (name || 'the world') + '…'));
    this.ui.setLoading(1, 'Ready');
    this.ui.showScreen('menu');
    const btn = document.getElementById('btn-continue');
    if (btn) btn.classList.toggle('hidden', !hasAnySave());
    try { this.audio.init(); } catch { /* audio unavailable */ }
    this._wireInput();
    this.state = 'menu';
    window.addEventListener('resize', () => this.gfx.resize());
    window.addEventListener('beforeunload', () => { if (this.player && this.state === 'play') this.quickSave(true); });
  }

  _bootLoop() {
    const loop = (now) => {
      requestAnimationFrame(loop);
      let dt = (now - this._last) / 1000;
      this._last = now;
      if (!(dt > 0)) dt = .016;
      if (dt > .1) dt = .1;
      this.frame(dt);
    };
    requestAnimationFrame(loop);
  }

  _wireInput() {
    this.input.init(this.canvas);
    this.onAction = (a) => {
      if (this.ui.dialogueOpen) {
        if (a === 'interact' || a === 'confirm') this.ui._dlgNext();
        return;
      }
      if (a === 'pause') {
        if (this.ui.currentScreen === 'pause' || this.ui.currentScreen === 'settings') this.togglePause(false);
        else if (this.state === 'play' || this.state === 'inv') this.togglePause(true);
        else if (this.ui.currentScreen === 'inventory') this.toggleInventory(false);
      }
      if (a === 'inventory') {
        if (this.state === 'inv') this.toggleInventory(false);
        else if (this.state === 'play') this.toggleInventory(true);
      }
      if (a === 'interact' && this.state === 'play' && this._interactAction) this._interactAction();
    };
  }

  // ================= new game / continue =================
  startNewGame(creation) {
    this._lastSlot = 0;
    this.player = new Player(this, creation, creation.name || 'Kaito', creation.origin || 'swordsmith');
    this.quests.reset();
    this.stats = { kills: 0, deaths: 0, bosses: 0, chests: 0, gold: 0, dmgDealt: 0 };
    this.playtime = 0;
    this._bosses = new Set(); this._looted = new Set(); this._cps = new Set(); this._revealed = new Set();
    this._bossFight = null; this._bossEnemy = null;
    this.world.load('village');
    this._enterRegion('village');
    this.player.pos.set(this.world.level.spawn.x, this.world.level.spawn.y);
    this.gfx.cam.snapTo(this.player.pos.x, this.player.pos.y + 2.4);
    this.quests.activateSide('sq_cat');
    this.ui.updateHud(this.player);
    this.ui.updateQuestTracker(this.quests);
    this.ui.showScreen(null);
    this.state = 'cinematic';
    try { this.audio.init(); this.audio.resume(); } catch { }
    this.audio.music('menu', .5);
    this.ui.cinematic(STORY.intro, () => {
      this.audio.music('village', 2.5);
      this.state = 'play';
      this._lastCheckpoint = { region: 'village', x: this.player.pos.x, y: this.player.pos.y };
      this.quickSave(true);
      this.ui.toast('The Forgotten Village', 'Chapter I awaits — follow the quest tracker', 'quest', 4200);
    });
  }

  continueGame(slot = 0) {
    const d = loadGame(slot);
    if (!d || !d.player) { this.ui.toast('No save found', '', 'warn'); return; }
    this._lastSlot = slot;
    this.player = new Player(this, {}, d.player.name || 'Ronin', d.player.origin || 'swordsmith');
    this.player.deserialize(d.player);
    this.quests.reset();
    if (d.quests) this.quests.deserialize(d.quests);
    if (d.stats) this.stats = d.stats;
    this.playtime = d.playtime || 0;
    this._bosses = new Set(d.bosses || []);
    this._looted = new Set(d.looted || []);
    this._cps = new Set(d.cps || []);
    this._revealed = new Set(d.revealed || []);
    this._bossFight = null; this._bossEnemy = null;
    this.world.load(d.region || 'village');
    this._enterRegion(d.region || 'village');
    if (d.player.pos) this.player.pos.set(d.player.pos.x, d.player.pos.y);
    this._lastCheckpoint = d.checkpoint || { region: d.region || 'village', x: this.player.pos.x, y: this.player.pos.y };
    this.gfx.cam.snapTo(this.player.pos.x, this.player.pos.y + 2.4);
    if (d.timeOfDay !== undefined) this.weather.timeOfDay = d.timeOfDay;
    this.state = 'play';
    try { this.audio.init(); this.audio.resume(); } catch { }
    this.audio.music(this.world.level.music || 'explore', 1.2);
    this.ui.showScreen(null);
    this.ui.updateHud(this.player);
    this.ui.updateQuestTracker(this.quests);
    this.ui.toast('Welcome back', this.player.name + ' the ronin, level ' + this.player.level, 'quest', 3000);
  }

  // ================= regions =================
  _enterRegion(id) {
    const R = this.world.load(id);
    if (!R) return;
    this._regionId = id;
    this.enemies = [];
    this.npcs = [];
    this.pickups = [];
    this.projectiles.list.length = 0;
    this.trail.clear();
    this._bossFight = null;
    this._bossEnemy = null;
    this.ui.hideBossBar();
    // enemies
    for (const s of R.spawns) {
      this.enemies.push(new Enemy(this, s.type, s.x, s.y, { facing: s.facing || -1 }));
    }
    // npc visuals driven by region interactables
    for (const it of R.its) {
      if (it.type === 'elder') this.npcs.push(new NPC(this, 'elder', it.x, it.y, { facing: -1 }));
      if (it.type === 'elder2') this.npcs.push(new NPC(this, 'elder2', it.x, it.y, { facing: 1 }));
      if (it.type === 'merchant') this.npcs.push(new NPC(this, 'merchant', it.x, it.y, { facing: -1 }));
      if (it.type === 'kitsune') this.npcs.push(new NPC(this, 'kitsune', it.x, it.y, { facing: 1 }));
      if (it.type === 'cage') this.npcs.push(new NPC(this, 'cagedHunter', it.x, it.y + .1, { trapped: true, cageId: it.id || 'cage' }));
    }
    // loose items from the region definition
    R.items.forEach((it, i) => {
      const key = id + ':item' + i;
      if (this._looted.has(key)) return;
      this.pickups.push({ ...it, key, bob: rand(0, 6) });
    });
    // environment
    this.weather.regionId = id;
    this.weather.setWeather(R.weather || 'clear', true);
    this.weather.timePaused = false;
    const amb = ({ village: 'forest', bamboo: 'bamboo', temple: 'field', snow: 'snow', castle: 'castle', shadow: 'cave' })[id] || 'forest';
    try { this.audio.setAmbient(amb); } catch { }
    this.gfx.cam.bounds = { x0: R.bounds.x0 + 4, x1: R.bounds.x1 - 4 };
    this.audio.music(R.music || 'explore', 1.2);
    this.player.actor.noGravity = true;
    this.player.actor.vel.x = 0; this.player.actor.vel.y = 0;
    this._ngT = .3;
    this.quests.onRegion(id);
    this.ui.updateQuestTracker(this.quests);
    this._autosaveT = 0;
  }

  gotoRegion(id, fromGate) {
    if (this._gateLock || !this.world.regions[id]) return;
    this._gateLock = true;
    this.audio.sfx('gateRumble');
    const oldRegion = this._regionId;
    this.ui.fade(true, () => {
      // find the return gate in the destination so the player enters from the right side
      const dest = this.world.regions[id];
      let px = dest.spawn.x, py = dest.spawn.y;
      const back = (dest.its || []).find(g => g.type === 'gate' && g.to === oldRegion);
      if (back) { px = back.x + (back.x < dest.bounds.x0 + (dest.bounds.x1 - dest.bounds.x0) / 2 ? 3 : -3); py = back.y; }
      else if (fromGate) { px = fromGate.x; py = fromGate.y; }
      this._spawnFrom = { x: px, y: py };
      this._enterRegion(id);
      this.player.pos.set(px, py + .2);
      this.player.actor.vel.x = 0; this.player.actor.vel.y = 0;
      this.gfx.cam.snapTo(px, py + 2.4);
      this.ui.fade(false, () => { this._gateLock = false; });
    });
  }

  // ================= pause / inventory / save =================
  togglePause(force) {
    if (this.state !== 'play' && this.state !== 'pause' && this.state !== 'inv') return;
    const toPause = force !== undefined ? force : this.state !== 'pause';
    this.audio.sfx('uiClick');
    if (toPause) {
      if (this.state === 'inv') this.ui.toggleInventory(false);
      this.state = 'pause';
      this.ui.showScreen('pause');
    } else {
      this.state = 'play';
      this.ui.showScreen(null);
      this._last = performance.now();
    }
  }
  toggleInventory(open) {
    if (open && this.state !== 'play') return;
    if (!open && this.state !== 'inv') return;
    this.audio.sfx(open ? 'uiClick' : 'uiBack');
    this.state = open ? 'inv' : 'play';
    this.ui.toggleInventory(open);
    if (!open) this.ui.showScreen(null);
    this._last = performance.now();
  }

  quickSave(silent = false) {
    if (!this.player) return;
    const data = {
      region: this._regionId,
      player: this.player.serialize(),
      quests: this.quests.serialize(),
      stats: this.stats,
      playtime: this.playtime,
      checkpoint: this._lastCheckpoint,
      bosses: [...this._bosses],
      looted: [...this._looted],
      cps: [...this._cps],
      revealed: [...this._revealed],
      timeOfDay: this.weather.timeOfDay,
    };
    saveGame(this._lastSlot, data);
    if (!silent) this.ui.toast('Saved', 'The road remembers you', 'quest', 1600);
  }

  useItem(id) {
    const p = this.player;
    if (!p || !p.ownedItems[id]) return;
    if (id === 'healing_sake') {
      p.ownedItems.healing_sake--;
      p.heal(Math.round(p.maxHp * .45));
      this.audio.sfx('potion');
      this.fx.spawnBurst(p.center, { count: 14, color: 0x88d8e8, speed: 5, size: .24, life: .6, glow: true });
      this.ui.toast('Healing sake', '+' + Math.round(p.maxHp * .45) + ' HP', 'loot', 1500);
      this.ui.updateHud(p);
    } else if (id === 'mochi') {
      this.ui.toast('Mochi', 'Perhaps someone is hungry…', 'loot', 1500);
    }
  }

  onPlayerDeath() {
    this.stats.deaths++;
    setTimeout(() => {
      if (this.state !== 'play') return;
      this.state = 'dead';
      try { this.audio.music('dark', 1.2); } catch { }
      this.ui.gameOver(
        `<p>The curse claims another wanderer. But the blade is not yet done.</p><p class="dim">Deaths ${this.stats.deaths} · Kills ${this.stats.kills} · Bosses felled ${this.stats.bosses} · Chests ${this.stats.chests}</p>`,
        () => this.respawnAtCheckpoint(),
        () => this.quitToMenu());
    }, 1500);
  }

  respawnAtCheckpoint() {
    const cp = this._lastCheckpoint || { region: 'village', x: 4, y: 2 };
    const p = this.player;
    p.dead = false;
    p.hp = p.maxHp;
    p.stamina = p.maxStamina;
    p.spirit = 0;
    p.reviveUsed = false;
    p.actor.play('idle', 9);
    p.actor.vel.x = 0; p.actor.vel.y = 0;
    this.state = 'play';
    this.ui.showScreen(null);
    this._last = performance.now();
    if (cp.region !== this._regionId) {
      this._gateLock = false;
      this.gotoRegion(cp.region);
      setTimeout(() => {
        p.pos.set(cp.x, cp.y);
        this.gfx.cam.snapTo(cp.x, cp.y + 2.4);
      }, 750);
    } else {
      p.pos.set(cp.x, cp.y);
      this.gfx.cam.snapTo(cp.x, cp.y + 2.4);
    }
  }

  quitToMenu() {
    this.state = 'menu';
    this.player = null;
    this.ui.showScreen('menu');
    this.ui.hideBossBar();
    this.ui.setPrompt('');
    this._menuCam = this.gfx.cam.x;
    try { this.audio.music('menu', 1.5); this.audio.setAmbient('village'); } catch { }
    const btn = document.getElementById('btn-continue');
    if (btn) btn.classList.toggle('hidden', !hasAnySave());
  }

  applySettings(s) {
    saveSettings(s);
    try { this.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx }); } catch { }
    this.weather.setQuality(s.quality);
    this.fx.settings.showDamage = s.showDamage !== false;
    this.fx.shakeScale = s.shake ?? 1;
    this.difficulty = s.difficulty;
  }

  // ================= combat =================
  _diffMul() { return this.difficulty === 'nightmare' ? 1.3 : this.difficulty === 'story' ? .7 : 1; }

  damageEnemiesInBox(box, dmg, knock = 4, dir = 1) {
    let any = false;
    for (const e of this.enemies) {
      if (!e.alive || e.dying > 0) continue;
      if (overlap(box, e.hurtbox)) {
        e.takeHit({ amount: dmg, dir, knockback: knock, type: 'heavy' });
        any = true;
      }
    }
    return any;
  }

  _resolvePlayerAttacks() {
    const p = this.player;
    const a = p.actor;
    if (!a.attack || p.dead) return;
    const hb = a.hitbox();
    if (!hb) return;
    const wf = p.weapon().fx;
    let landedAny = false;
    for (const e of this.enemies) {
      if (!e.alive || e.dying > 0) continue;
      if (!overlap(hb, e.hurtbox)) continue;
      const track = a.attack.track;
      const heavy = track === 'heavy' || track === 'special';
      const critChance = (track === 'atk3' ? .25 : .12) + (wf === 'pure' ? .08 : 0);
      const crit = Math.random() < critChance;
      const dmg = p.attackDamage() * a.attack.def.dmg * (crit ? p.critMul : 1) * rand(.92, 1.08);
      const landed = e.takeHit({
        amount: dmg, crit, knockback: a.attack.def.kb, dir: a.facing,
        type: heavy ? 'heavy' : 'light', stagger: heavy ? 12 : 5,
      });
      a.attack.hit = true;
      landedAny = true;
      if (wf === 'drain' && landed) p.heal(Math.max(1, Math.round(dmg * .1)));
      if ((wf === 'burn' || p.flags.burnOnHit) && landed) e._burnT = 2.4;
      if (wf === 'phase' && landed) e._slowT = 1.4;
    }
    if (landedAny) {
      const tip = a.bladeTipWorld();
      this.fx.swordHit(tip, { color: critColorFor(p) });
      this.fx.hitStop(a.attack.track === 'heavy' ? .07 : .04);
      this.fx.shake(a.attack.track === 'heavy' ? 4 : 1.8, .18);
      this.audio.sfx('hit');
      this.stats.dmgDealt += 1;
    }
  }

  _resolveEnemyAttacks() {
    const p = this.player;
    if (p.dead) return;
    for (const e of this.enemies) {
      if (!e.alive || e.dying > 0) continue;
      const a = e.actor;
      if (!a.attack) continue;
      const hb = a.hitbox();
      if (!hb) continue;
      if (!overlap(hb, p.hurtbox)) continue;
      a.attack.hit = true;
      const dir = Math.sign(p.pos.x - e.pos.x) || -a.facing;
      const res = p.takeHit(e.dmg * this._diffMul(), dir, 'light');
      if (res === 'parry') {
        e.staggerT = .95;
        e.actor.endBlock();
        e.actor.attack = null;
        p.addSpirit(18);
        this.fx.swordHit(p.center, { color: 0xffee88 });
        this.fx.rings.spawn(p.center, { color: 0xffee88, maxR: 1.8, dur: .3 });
        this.fx.hitStop(.09);
        this.fx.shake(2.5, .2);
        this.audio.sfx('parry');
        this.ui.toast('Perfect parry', '+spirit', 'quest', 900);
      } else if (res === 'block') {
        this.audio.sfx('blockHit');
        this.fx.shake(1.5, .12);
      } else if (res === 'miss') {
        // dodged — award a sliver of spirit for a clean dodge
        p.addSpirit(4);
      }
    }
  }

  _projHit(proj, t) {
    if (t.isPlayer) {
      const p = this.player;
      const dir = Math.sign(proj.vx) || 1;
      const res = p.takeHit(proj.dmg * this._diffMul(), dir, 'projectile');
      if (res === 'parry') {
        // deflect: fire a friendly projectile back
        this.projectiles.fire({
          x: proj.x, y: proj.y, vx: -proj.vx * 1.4, vy: proj.vy * .5,
          grav: 0, dmg: proj.dmg * 2, kind: proj.kind, from: 'player', life: 2,
        });
        p.addSpirit(10);
        this.audio.sfx('parry');
      } else if (res === 'block') this.audio.sfx('blockHit');
    } else if (t.isEnemy && t.alive) {
      t.takeHit({ amount: proj.dmg, dir: Math.sign(proj.vx) || 1, knockback: 2.5, type: 'light' });
      this.audio.sfx('hit');
    }
  }

  onEnemyDeath(e) {
    const def = e.def;
    this.stats.kills++;
    this.quests.onKill(e.type, e);
    const p = this.player;
    if (p && !p.dead) {
      const mult = 1 + (p.coinPct || 0) / 100;
      const g = def.gold || [5, 10];
      const gold = Math.round(randInt(g[0], g[1]) * mult);
      this.pickups.push({ kind: 'coin', x: e.pos.x, y: e.pos.y + .8, vx: rand(-2, 2), vy: rand(4, 7), gold, key: null, bob: 0, loose: true, life: 14 });
      p.addXp(def.xp || 10);
    }
    this.fx.blood(e.center, Math.random() < .5 ? 0 : Math.PI);
    if (e.isBoss) {
      this.stats.bosses++;
      this._bosses.add(e.type);
      this.quests.onBoss(e.type);
      this._bossFight = null;
      this._bossEnemy = null;
      this.ui.hideBossBar();
      const R = this.world.level;
      this.gfx.cam.bounds = { x0: R.bounds.x0 + 4, x1: R.bounds.x1 - 4 };
      try { this.audio.music(R.music || 'explore', 2); } catch { }
      if (e.type === 'maskedRival') {
        this.state = 'cinematic';
        this.ui.cinematic(STORY.rivalAfter, () => {
          this.state = 'play';
          this.pickups.push({ kind: 'item', item: 'kiyomaru', x: e.pos.x, y: e.pos.y + 1, vx: 0, vy: 0, key: 'drop_kiyomaru', bob: 0 });
        });
      }
      if (e.type === 'shadowLord') {
        this.quests.onStory();
        this.state = 'cinematic';
        this.audio.music('victory', 2);
        this.ui.cinematic(STORY.victory, () => {
          this.state = 'victory';
          this.ui.victory(this._victoryStats());
        });
      }
    }
  }

  spawnEnemy(id, x, y, opts = {}) {
    const e = new Enemy(this, id, x, y, opts);
    this.enemies.push(e);
    return e;
  }
  removeEnemy(e) {
    const i = this.enemies.indexOf(e);
    if (i >= 0) this.enemies.splice(i, 1);
  }

  _victoryStats() {
    const s = this.stats;
    const m = Math.floor(this.playtime / 60);
    return `<p>Kagewaru falls. The masks shatter across the shadow realm — and with them, ten years of ash.</p>
      <p class="dim">Time ${m}m · Kills ${s.kills} · Deaths ${s.deaths} · Bosses ${s.bosses} · Gold ${s.gold} · Level ${this.player.level}</p>`;
  }

  // ================= bosses =================
  _updateBossTriggers() {
    if (this._bossFight) return;
    const R = this.world.level;
    const p = this.player;
    for (const bd of [R.boss, R.boss2]) {
      if (!bd || this._bosses.has(bd.type)) continue;
      if (p.pos.x > bd.triggerX && p.pos.x < bd.arena[1]) {
        this._startBossFight(bd);
        return;
      }
    }
  }

  _startBossFight(bd) {
    this._bossFight = bd.type;
    const p = this.player;
    const e = new Enemy(this, bd.type, bd.x, bd.y, { facing: p.pos.x < bd.x ? 1 : -1 });
    e.bossDef = bd;
    e.alert = true;
    this.enemies.push(e);
    this._bossEnemy = e;
    this.audio.sfx('bossRoar');
    try { this.audio.music('boss', 1.2); } catch { }
    const lines = BOSS_INTROS[bd.type] || [{ who: bd.name, text: 'You come to the ' + bd.title + '? Then stay.' }];
    this.state = 'cinematic';
    this.fx.shake(3, .6);
    setTimeout(() => {
      this.ui.cinematic(lines, () => {
        this.state = 'play';
        this._last = performance.now();
        e.alert = true;
        this.ui.showBossBar(e);
        this.ui.toast(bd.name, bd.title, 'quest', 3200);
      });
    }, 650);
  }

  // ================= frame =================
  frame(dt) {
    if (this.state === 'boot') return;
    if (this.state === 'menu') {
      this.time += dt;
      this._menuCam += dt * 1.4;
      const R = this.world.regions.village;
      const span = R.bounds.x1 - R.bounds.x0 - 20;
      const cx = R.bounds.x0 + 10 + (this._menuCam % span);
      this.gfx.cam.x = cx; this.gfx.cam.y = 5;
      this.gfx.cam.lookX = 0;
      this.gfx.clearLayers();
      this.world.draw(this.gfx.ctx, this.gfx, { x: cx, y: 5 });
      this.gfx.beginFrame(dt, this.time);
      return;
    }
    if (this.state === 'play') {
      this.playtime += dt;
      this.time += dt;
      const sdt = this.fx.update(dt);
      this._update(sdt, dt);
      this.gfx.clearLayers();
      this._registerWorld();
      this.gfx.beginFrame(sdt, this.time);
      this.ui.updateHud(this.player);
      this._autosaveT += dt;
      if (this._autosaveT > 30) { this._autosaveT = 0; this.quickSave(true); }
      return;
    }
    // paused / inventory / cinematic / dead / victory — frozen world, still rendered
    this.gfx.clearLayers();
    this._registerWorld();
    this.gfx.beginFrame(0, this.time);
    if (this.player) this.ui.updateHud(this.player);
    this.input.endFrame();
  }

  _update(sdt, dtReal) {
    const p = this.player;
    const R = this.world.level;
    // region-entry grace: brief no-gravity settle
    if (this._ngT > 0) {
      this._ngT -= sdt;
      if (this._ngT <= 0) p.actor.noGravity = false;
    }
    // player
    p.update(sdt, this.input, this);
    // sword trail while attacking
    if (p.actor.attack) this.trail.push(p.actor);
    // enemies
    for (const e of this.enemies) {
      // burn / slow status from weapons
      if (e._burnT > 0) {
        e._burnT -= sdt;
        e._burnTick = (e._burnTick || 0) - sdt;
        if (e._burnTick <= 0 && e.alive) {
          e._burnTick = .6;
          e.takeHit({ amount: 3, dir: 1, type: 'light' });
          this.fx.spawnBurst(e.center, { count: 3, color: 0xff6622, speed: 3, size: .16, life: .35, glow: true });
        }
      }
      e.update(sdt, this);
    }
    for (const n of this.npcs) n.update(sdt, this);
    // projectiles
    this.projectiles.update(sdt, [p, ...this.enemies], R);
    // weather + ambient audio
    this.weather.update(sdt, { regionId: this._regionId, time: this.time });
    try { this.audio.setRain(['rain', 'storm'].includes(this.weather.weather) ? .5 : 0); } catch { }
    // combat resolution
    this._resolvePlayerAttacks();
    this._resolveEnemyAttacks();
    // hazards
    this._hazCd -= sdt;
    for (const hz of R.hazards) {
      if (this._hazCd > 0) continue;
      if (p.pos.x > hz.x && p.pos.x < hz.x + hz.w && p.pos.y < hz.y + 1.3 && p.pos.y > hz.y - 1) {
        this._hazCd = 1.1;
        const dir = Math.sign(p.pos.x - (hz.x + hz.w / 2)) || 1;
        p.takeHitRaw(12 * this._diffMul(), dir, 'spike');
        p.actor.vel.y = 9;
        p.actor.vel.x = dir * 5;
        this.audio.sfx('hurt');
      }
    }
    // pit
    if (p.pos.y < R.killY) {
      const cp = this._lastCheckpoint || { region: this._regionId, x: R.spawn.x, y: R.spawn.y };
      p.takeHitRaw(15, 0, 'pit');
      p.pos.set(cp.x, cp.y);
      p.actor.vel.x = 0; p.actor.vel.y = 0;
      this.gfx.cam.snapTo(cp.x, cp.y + 2.4);
      this.ui.toast('The dark below', 'The shrine pulls you back', 'warn', 2200);
    }
    // checkpoints
    for (const cp of R.checkpoints) {
      const key = R.id + ':' + cp.name;
      if (this._cps.has(key)) continue;
      if (Math.abs(p.pos.x - cp.x) < 3 && Math.abs(p.pos.y - cp.y) < 4) {
        this._cps.add(key);
        this._lastCheckpoint = { region: R.id, x: cp.x, y: cp.y + .2 };
        p.hp = p.maxHp;
        p.stamina = p.maxStamina;
        this.audio.sfx('shrineBell');
        this.fx.spawnBurst({ x: cp.x, y: cp.y + 1 }, { count: 18, color: 0xffd88a, speed: 4, size: .2, life: .8, glow: true });
        this.ui.toast('Checkpoint', cp.name + ' — health restored', 'quest', 2600);
        this.quickSave(true);
      }
    }
    // reach-step quests
    const st = this.quests.currentStep;
    if (st && st.type === 'reach') {
      const t = st.target;
      if (Math.abs(p.pos.x - t.x) < (t.r || 4) && Math.abs(p.pos.y - (t.y ?? 0)) < 5) this.quests.advance();
    }
    // boss triggers + arena lock + bar
    this._updateBossTriggers();
    if (this._bossFight && this._bossEnemy) {
      const bd = this._bossEnemy.bossDef;
      if (bd && this._bossEnemy.alive) {
        p.pos.x = clamp(p.pos.x, bd.arena[0] + 1, bd.arena[1] - 1);
        this.gfx.cam.bounds = { x0: bd.arena[0], x1: bd.arena[1] };
        this.ui.updateBossBar(this._bossEnemy.hp / this._bossEnemy.maxHp);
      }
    }
    // pickups magnet + collect
    this._updatePickups(sdt);
    // interaction
    this._updateInteraction();
    // footsteps
    this._footT -= dtReal;
    if (p.actor.grounded && Math.abs(p.actor.vel.x) > 1.8 && this._footT <= 0) {
      this._footT = clamp(.42 - Math.abs(p.actor.vel.x) * .03, .18, .5);
      const surf = this._regionId === 'snow' ? 'snow' : this._regionId === 'bamboo' || this._regionId === 'castle' ? 'wood' : this._regionId === 'temple' ? 'stone' : 'dirt';
      try { this.audio.sfx('step_' + surf); } catch { }
    }
    // camera
    const a = p.actor;
    const look = a.facing * 2.6 + clamp(a.vel.x * .35, -2, 2);
    this.gfx.cam.update(dtReal, p.pos.x, p.pos.y + 2.2, look, clamp(a.vel.y * .1, -1, 1.2));
    try { this.audio.setListener(p.pos.x, p.pos.y, 0, 1, 0); } catch { }
    this.input.endFrame();
  }

  _updatePickups(dt) {
    const p = this.player;
    const R = this.world.level;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const it = this.pickups[i];
      if (it.loose) {
        it.vy -= 26 * dt;
        it.x += it.vx * dt; it.y += it.vy * dt;
        // land on first solid below
        for (const s of R.solids) {
          if (it.x > s.x && it.x < s.x + s.w && it.y < s.y + s.h && it.y > s.y) { it.y = s.y + s.h + .1; it.vy *= -.35; it.vx *= .7; }
        }
        it.life -= dt;
        if (it.life <= 0) { this.pickups.splice(i, 1); continue; }
        if (Math.abs(it.x - p.pos.x) < 1.2 && Math.abs(it.y - (p.pos.y + .7)) < 1.5) {
          p.gold += it.gold; this.stats.gold += it.gold;
          this.audio.sfx('gold');
          this.fx.spawnBurst({ x: it.x, y: it.y }, { count: 5, color: 0xffd88a, speed: 3, size: .14, life: .3, glow: true });
          this.pickups.splice(i, 1);
          continue;
        }
      } else if (it.kind === 'coin' || it.kind === 'gem') {
        const key = it.key;
        if (Math.abs(it.x - p.pos.x) < 1 && Math.abs(it.y - (p.pos.y + .7)) < 1.4) {
          this._looted.add(key);
          if (it.kind === 'coin') {
            const g = randInt(8, 16);
            p.gold += g; this.stats.gold += g;
            this.audio.sfx('gold');
          } else {
            p.gold += 40; this.stats.gold += 40;
            p.addXp(30);
            this.audio.sfx('pickup');
            this.fx.spawnBurst({ x: it.x, y: it.y }, { count: 12, color: 0x88d8e8, speed: 4, size: .18, life: .5, glow: true });
          }
          this.pickups.splice(i, 1);
        }
      } else if (it.kind === 'item' && it.item) {
        if (Math.abs(it.x - p.pos.x) < 1.3 && Math.abs(it.y - p.pos.y) < 1.8) {
          this._collectItem(it);
          this.pickups.splice(i, 1);
        }
      }
    }
  }

  _collectItem(it) {
    const p = this.player;
    const w = WEAPONS[it.item];
    if (!w) return;
    p.ownedWeapons[it.item] = p.ownedWeapons[it.item] || 0;
    this.audio.sfx('questComplete');
    this.ui.toast('Weapon discovered', w.name + ' — ' + w.desc, 'loot', 4600);
    this.quests.onItem(it.item);
    this.quests.onSecret(it.item);
    this.fx.spawnBurst(p.center, { count: 24, color: 0xffe9a0, speed: 6, size: .24, life: .7, glow: true });
    const names = { kiyomaru: 'The Pure Blade', shadow: 'Grave Walker', fire: 'Hinokami Keeper', cursed: 'Whisperbound', dual: 'Twin Cranes', odachi: 'Ember Fang' };
    if (names[it.item]) this.ui.achievement(names[it.item]);
  }

  // ================= interaction =================
  _updateInteraction() {
    const p = this.player;
    const R = this.world.level;
    let best = null, bestD = 2.8, action = null;
    const consider = (x, y, r, label, fn) => {
      const d = Math.hypot(x - p.pos.x, y - (p.pos.y + .8));
      if (d < r && d < bestD) { bestD = d; best = label; action = fn; }
    };
    for (const it of R.its) {
      switch (it.type) {
        case 'gate':
          consider(it.x, it.y + 1, 2.8, 'E — ' + (it.label || 'Travel'), () => this.gotoRegion(it.to, it));
          break;
        case 'sign':
          consider(it.x, it.y + 1, 2.2, 'E — Read', () => this.ui.dialogue([{ who: '', text: it.text }]));
          break;
        case 'elder':
          consider(it.x, it.y + 1, 2.6, 'E — Speak with the elder', () => this._talkElder('elder'));
          break;
        case 'elder2':
          consider(it.x, it.y + 1, 2.6, 'E — Speak with the monk', () => this._talkElder('elder2'));
          break;
        case 'merchant':
          consider(it.x, it.y + 1, 2.6, 'E — Trade', () => this._openShop());
          break;
        case 'forge':
          consider(it.x, it.y + 1, 2.8, 'E — Use the forge', () => this._openForge());
          break;
        case 'cage': {
          const cageId = it.id || 'cage';
          if (this._looted.has(R.id + ':cage' + cageId)) break;
          consider(it.x, it.y + 1, 2.4, 'E — Free the prisoner', () => this._freeCage(it, cageId));
          break;
        }
        case 'kitsune':
          if (this.quests.side['sq_kitsune']?.done) break;
          consider(it.x, it.y + 1, 2.6, 'E — The white fox', () => this._talkKitsune());
          break;
        case 'cat':
          consider(it.x, it.y + .6, 2.2, 'E — The shrine cat', () => this._petCat());
          break;
        case 'dig': {
          const key = R.id + ':dig' + (it.id || '');
          if (this._looted.has(key)) break;
          consider(it.x, it.y + .5, 2, 'E — Dig', () => this._dig(it, key));
          break;
        }
        case 'secret':
          if (this._revealed.has(R.id + ':secret')) break;
          consider(it.x, it.y + 1, 2.6, 'E — The wall sounds hollow…', () => this._revealSecret(it));
          break;
      }
    }
    // chests
    R.chests.forEach((ch, i) => {
      const key = R.id + ':chest' + i;
      if (this._looted.has(key)) return;
      if (ch.secret && !this._revealed.has(R.id + ':secretFire')) return;
      consider(ch.x, ch.y + .6, 2.4, 'E — Open the chest', () => this._openChest(ch, key, i));
    });
    this._interactAction = action;
    this.ui.setPrompt(best || '');
  }

  _talkElder(which) {
    if (which === 'elder') {
      this.state = 'cinematic';
      this.audio.music('explore', 1);
      this.ui.dialogue(STORY.elderIntro, () => {
        this.state = 'play';
        this._last = performance.now();
        this.quests.onInteract('elder');
      });
    } else {
      this.state = 'cinematic';
      this.ui.dialogue(STORY.elder2, () => {
        this.state = 'play';
        this._last = performance.now();
        this.quests.onInteract('elder2');
      });
    }
  }

  _talkKitsune() {
    this.state = 'cinematic';
    this.ui.dialogue(NPC_LINES.kitsune.concat([
      { who: 'White Fox', text: 'Take this charm. It hums when blades are parried — you will need it.' },
    ]), () => {
      this.state = 'play';
      this._last = performance.now();
      this.player.equipGear('spirit_charm');
      this.quests.onInteract('kitsune');
    });
  }

  _freeCage(it, cageId) {
    this._looted.add(this._regionId + ':cage' + cageId);
    const npc = this.npcs.find(n => n.cageId === cageId);
    if (npc) { npc.trapped = false; npc.pos.x += 1.4; }
    this.audio.sfx('chestOpen');
    this.player.addXp(40);
    this.ui.toast('Prisoner freed', 'They hurry toward the light', 'quest', 2600);
    this.quests.onInteract(cageId);
  }

  _petCat() {
    const p = this.player;
    if ((p.ownedItems.mochi || 0) > 0) {
      p.ownedItems.mochi--;
      this.audio.sfx('pickup');
      this.ui.toast('The cat eats the mochi', 'It purrs like a small drum', 'quest', 2600);
      this.quests.onItem('mochi');
      this.quests.onInteract('cat');
    } else {
      this.audio.sfx('uiHover');
      this.ui.toast('The cat', 'It stares at your empty hands… it wants mochi', '', 2400);
      this.quests.onInteract('cat');
    }
  }

  _dig(it, key) {
    this._looted.add(key);
    this.audio.sfx('slam');
    const gold = randInt(80, 170);
    this.player.gold += gold;
    this.stats.gold += gold;
    this.ui.toast('Buried fortune! +' + gold + ' gold', '', 'loot', 2600);
    this.fx.spawnBurst({ x: it.x, y: it.y + .5 }, { count: 16, color: 0xffd88a, speed: 5, size: .2, life: .6, glow: true });
    this.quests.onDig(it.id || it.type);
  }

  _revealSecret(it) {
    this._revealed.add(this._regionId + ':secret');
    this._revealed.add(this._regionId + ':secretFire');
    this.audio.sfx('doorOpen');
    this.ui.toast('A hidden compartment', 'Behind the wall — a chest!', 'quest', 3000);
    this.quests.onSecret('fire');
  }

  _openChest(ch, key, i) {
    this._looted.add(key);
    this.audio.sfx('chestOpen');
    this.fx.spawnBurst({ x: ch.x, y: ch.y + .6 }, { count: 16, color: 0xffd88a, speed: 5, size: .2, life: .6, glow: true });
    const p = this.player;
    this.stats.chests++;
    if (ch.weapon && WEAPONS[ch.weapon]) {
      p.ownedWeapons[ch.weapon] = p.ownedWeapons[ch.weapon] || 0;
      this.ui.toast('Weapon claimed', WEAPONS[ch.weapon].name + ' — ' + WEAPONS[ch.weapon].desc, 'loot', 4200);
      this.quests.onChest(ch.weapon);
      this.quests.onItem(ch.weapon);
      const names = { dual: 'Twin Cranes', odachi: 'Ember Fang', cursed: 'Whisperbound', fire: 'Hinokami Keeper', shadow: 'Grave Walker' };
      if (names[ch.weapon]) this.ui.achievement(names[ch.weapon]);
    }
    if (ch.item && ARMOR[ch.item]) {
      p.equipGear(ch.item);
      this.ui.toast('Armor claimed', ARMOR[ch.item].name, 'loot', 2800);
    }
    const gold = ch.gold || randInt(25, 70);
    p.gold += gold;
    this.stats.gold += gold;
    this.ui.toast('+' + gold + ' gold', '', 'loot', 1500);
    if (ch.xp) p.addXp(ch.xp);
  }

  _openShop() {
    const p = this.player;
    this.ui.shop([
      { id: 'healing_sake', name: 'Healing Sake', price: 60, desc: 'Restores 45% HP' },
      { id: 'mochi', name: 'Mochi', price: 25, desc: 'Someone is hungry' },
      { id: 'kasa', name: 'Straw Kasa', price: 40, desc: 'Def +1' },
      { id: 'fox_mask', name: 'Fox Mask', price: 150, desc: '+25% coin' },
      { id: 'coin_charm', name: 'Coin Charm', price: 120, desc: '+20% coin' },
    ], it => {
      if (p.gold < it.price) return false;
      p.gold -= it.price;
      p.ownedItems[it.id] = (p.ownedItems[it.id] || 0) + 1;
      if (ARMOR[it.id]) p.equipGear(it.id);
      return true;
    });
  }

  _openForge() {
    const p = this.player;
    const upgrades = () => Object.keys(p.ownedWeapons).map(id => ({
      id, name: WEAPONS[id].name, level: p.ownedWeapons[id], cost: 60 + p.ownedWeapons[id] * 50,
    })).filter(u => u.level < 3);
    if (!upgrades().length) { this.ui.toast('The smith shrugs', 'Everything you carry is already at +3', '', 2200); return; }
    this.ui.forge(upgrades(), u => {
      if (p.gold < u.cost) return false;
      p.gold -= u.cost;
      p.ownedWeapons[u.id]++;
      this.audio.sfx('chestOpen');
      return true;
    });
  }

  // ================= rendering =================
  _registerWorld() {
    const gfx = this.gfx;
    const p = this.player;
    if (!p) return;
    const R = this.world.level;
    // terrain, parallax, props, hazards, static lights
    this.world.draw(gfx.ctx, gfx, p.pos);
    const S = ART_PER_UNIT;
    // chests
    R.chests.forEach((ch, i) => {
      const key = R.id + ':chest' + i;
      const opened = this._looted.has(key);
      const hidden = ch.secret && !this._revealed.has(R.id + ':secretFire');
      if (hidden) return;
      gfx.push(10 + ch.y * .01, (c, g) => {
        if (!g.visible(ch.x, ch.y + 1, 6)) return;
        const pr = bakeProp(opened ? 'chestOpen' : 'chestClosed');
        const sc = g.worldToScreen(ch.x, ch.y);
        const dw = pr.aw / S * g.pxPerUnit, dh = pr.ah / S * g.pxPerUnit;
        g.blit(c, pr.cv, 0, 0, pr.aw, pr.ah, sc.x - dw / 2, sc.y - dh, dw, dh, false);
        if (!opened) g.addLight(ch.x, ch.y + .5, 1.8, 0xffcc66, .3, .2);
      });
    });
    // dig mounds
    for (const it of R.its) {
      if (it.type !== 'dig') continue;
      const key = R.id + ':dig' + (it.id || '');
      const dug = this._looted.has(key);
      gfx.push(9 + it.y * .01, (c, g) => {
        if (!g.visible(it.x, it.y + 1, 5)) return;
        const pr = bakeProp(dug ? 'dirtMound' : 'dirtMound');
        const sc = g.worldToScreen(it.x, it.y);
        const dw = pr.aw / S * g.pxPerUnit, dh = pr.ah / S * g.pxPerUnit;
        if (!dug) { c.globalAlpha = .9; g.blit(c, pr.cv, 0, 0, pr.aw, pr.ah, sc.x - dw / 2, sc.y - dh, dw, dh, false); c.globalAlpha = 1; }
        else { c.globalAlpha = .45; g.blit(c, pr.cv, 0, 0, pr.aw, pr.ah, sc.x - dw / 2, sc.y - dh * .5, dw, dh * .5, false); c.globalAlpha = 1; }
      });
    }
    // cat
    for (const it of R.its) {
      if (it.type !== 'cat') continue;
      gfx.push(9 + it.y * .01, (c, g) => {
        if (!g.visible(it.x, it.y + 1, 5)) return;
        const pr = bakeProp('cat');
        const f = ((g.time * 1.6) | 0) % (pr.frames || 1);
        const sc = g.worldToScreen(it.x, it.y);
        const dw = pr.aw / S * g.pxPerUnit, dh = pr.ah / S * g.pxPerUnit;
        g.blit(c, pr.cv, f * pr.aw, 0, pr.aw, pr.ah, sc.x - dw / 2, sc.y - dh, dw, dh, false);
      });
    }
    // pickups
    for (const it of this.pickups) {
      gfx.push(11 + it.y * .01, (c, g) => {
        if (!g.visible(it.x, it.y + .5, 5)) return;
        const bob = Math.sin(g.time * 3.4 + (it.bob || 0)) * .1;
        if (it.kind === 'coin' || it.kind === 'gem') {
          const pr = bakeProp(it.kind);
          const sc = g.worldToScreen(it.x, it.y + bob);
          const dw = pr.aw / S * g.pxPerUnit * .8, dh = pr.ah / S * g.pxPerUnit * .8;
          g.blit(c, pr.cv, 0, 0, pr.aw, pr.ah, sc.x - dw / 2, sc.y - dh, dw, dh, false);
          g.addLight(it.x, it.y + .3, 1.4, it.kind === 'gem' ? 0x88d8e8 : 0xffcc66, .25);
        } else if (it.kind === 'item') {
          const pr = bakeProp('bladePickup');
          const f = ((g.time * 3) | 0) % (pr.frames || 1);
          const sc = g.worldToScreen(it.x, it.y + bob);
          const dw = pr.aw / S * g.pxPerUnit, dh = pr.ah / S * g.pxPerUnit;
          g.blit(c, pr.cv, f * pr.aw, 0, pr.aw, pr.ah, sc.x - dw / 2, sc.y - dh, dw, dh, false);
          g.addLight(it.x, it.y + 1, 3.4, 0xffe9a0, .7 + Math.sin(g.time * 3) * .15, .2);
        }
      });
    }
    // npcs
    for (const n of this.npcs) {
      gfx.push(12 + n.pos.y * .01, (c, g) => n.draw(c, g));
    }
    // enemies (y-sorted)
    const sorted = [...this.enemies].sort((a, b) => a.pos.y - b.pos.y);
    for (const e of sorted) {
      gfx.push(12 + e.pos.y * .01, (c, g) => { if (!e.removed) e.draw(c, g); });
    }
    // player (+ faint self-glow so the hero reads in dark regions)
    gfx.push(12 + p.pos.y * .01, (c, g) => p.actor.draw(c, g));
    gfx.push(-8000, (c, g) => g.addLight(p.pos.x, p.pos.y + 1.1, p.actor.attack ? 6 : 4.5, p.actor.attack ? 0xffe9b0 : 0x9aa8c8, p.actor.attack ? .5 : .3, .15));
    // projectiles
    gfx.push(30, (c, g) => this.projectiles.draw(c, g));
    // particles + trail in the additive glow pass
    gfx.glow((c, g) => { this.trail.draw(c, g); this.fx.draw(c, g); });
    // weather overlay
    this.weather.draw(gfx);
  }
}

function critColorFor(p) {
  const wf = p.weapon().fx;
  return wf === 'burn' ? 0xff7733 : wf === 'phase' ? 0x8866cc : wf === 'pure' ? 0xaaffee : 0xffdd66;
}