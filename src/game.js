// ============================================================
// game.js — the orchestrator: engine, states, loop, camera,
// cinematics, quest engine, spawns, interactions, saves.
// ============================================================
import * as THREE from 'three';
import { World, REGIONS, SUBREGIONS, DUNGEON, WORLD } from './world.js';
import { Weather } from './weather.js';
import { FX, ProjectilePool, SwordTrail } from './effects.js';
import { Player } from './player.js';
import { Enemy } from './enemies.js';
import { NPC } from './npcs.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { AudioSys } from './audio.js';
import { Emitter, clamp, lerp, damp, dampAngle, rand, randInt, choice, chance, TAU, dist2D, easeInOut } from './util.js';
import { CHAPTERS, SIDE_QUESTS, LORE_SHARDS, ACHIEVEMENTS, NPC_DEFS, DIALOGUE, TIPS } from './data/quests.js';
import { ITEMS, getItem } from './data/items.js';
import { BOSSES, ENEMIES, enemyScale } from './data/bestiary.js';
import { hasAnySave, latestSlot, saveGame, loadGame, getMeta, deleteSave } from './save.js';

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();

// extra spawn tables (quest-critical enemies added at runtime)
const EXTRA_SPAWNS = [
  { enemy: 'ninja', x: 240, z: 20, r: 20, region: 'bamboo' },
  { enemy: 'ninja', x: 140, z: -10, r: 20, region: 'bamboo' },
  { enemy: 'skeleton', x: DUNGEON.cave.x - 30, z: DUNGEON.cave.z + 10, r: 10, region: 'cave' },
  { enemy: 'skeleton', x: DUNGEON.cave.x + 30, z: DUNGEON.cave.z + 10, r: 10, region: 'cave' },
  { enemy: 'skeleton', x: DUNGEON.cave.x, z: DUNGEON.cave.z + 35, r: 10, region: 'cave' },
  { enemy: 'golem', x: DUNGEON.cave.x + 25, z: DUNGEON.cave.z - 30, r: 10, region: 'cave' },
];

const MAIN_REGION_IDS = ['village', 'sakura', 'bamboo', 'shrine', 'snow', 'cave', 'castle', 'forest', 'throne'];

export class Game extends Emitter {
  constructor(canvas) {
    super();
    this.canvas = canvas;
    this.state = 'boot';
    this.inGame = false;
    this.time = 0;
    this.playtime = 0;
    this.camYaw = Math.PI;
    this.camPitch = .28;
    this.camDist = 5.6;
    this.camPos = new THREE.Vector3(0, 12, 170);
    this.camLook = new THREE.Vector3();
    this.inCombat = false;
    this.uiOpen = false;
    this.settings = { master: .8, music: .65, sfx: .85, sensitivity: 1, invertY: false, quality: 'high', difficulty: 'normal', showDamage: true, showFps: false, shake: 1, subtitles: true };
    this.region = null;
    this.discoveredRegions = [];
    this.discoveredShrines = [];
    this.openedChests = [];
    this.bossesDefeated = [];
    this.lastShrine = { x: 0, z: 152, id: 'shrine_village', name: 'Hinomura Shrine' };
    this.enemies = [];
    this.npcs = [];
    this.trial = null;
    this.bossFight = null;
    this.cinematic = null;
    this.cineFocus = null;
    this._animLids = [];
    this.hintQueue = [];
    this._hudT = 0;
    this._musicT = 0;
    this._combatT = 0;
    this._saveHintT = 0;
  }

  // ================= boot =================
  async init() {
    const canvas = this.canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    const q = this.settings.quality;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q === 'low' ? 1 : q === 'medium' ? 1.5 : 2));
    this.renderer.shadowMap.enabled = q !== 'low';
    this.renderer.shadowMap.type = q === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, .1, 1100);
    this.camera.position.copy(this.camPos);

    window.addEventListener('resize', () => this._resize());

    this.audio = new AudioSys();
    this.audio.setVolumes(this.settings);
    this.input = new Input(canvas);
    this.input.sensitivity = this.settings.sensitivity;
    this.input.invertY = this.settings.invertY;

    this.fx = new FX(this.scene, document.getElementById('app'), this.camera);
    this.fx.settings.showDamage = this.settings.showDamage;
    this.fx.settings.shakeScale = this.settings.shake;
    this.projectiles = new ProjectilePool(this.scene, this.fx);
    this.projectiles.onHit = (p, target) => this._projectileHit(p, target);
    this.trail = new SwordTrail(this.scene, 0xbfe8ff);

    this.ui = new UI(this);

    // build world
    this.ui.setLoading(true, .05, 'Sculpting the land…');
    this.world = new World(this.scene);
    await this.world.build((p, label) => this.ui.setLoading(true, .05 + p * .85, label));
    this.weather = new Weather(this.scene, this.camera, this.renderer);
    this.weather.setQuality(this.settings.quality);
    this.weather.timeOfDay = .74; // dusk for the menu
    this.weather.setWeather('clear', true);
    this.weather.onThunder = () => this.audio.sfx('thunder', { vol: .8, delay: 0 });
    this.ui.setLoading(true, .95, 'Lighting lanterns…');
    await new Promise(r => setTimeout(r, 30));
    this.ui.setLoading(false);

    // Ganrin's arena trigger inside the Emberdeep dungeon
    const gx = DUNGEON.cave.x - 15, gz = DUNGEON.cave.z - 15;
    this.world.interactables.push({ id: 'boss_ganrin', type: 'bossAltar', boss: 'ganrin', x: gx, z: gz, y: .2 });
    const stoneM = new (await import('./rig.js')).mat(0x3a322a, { rough: 1 });
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.BoxGeometry(1.4, 5 + (i % 3), 1.2), stoneM);
      st.position.set(gx + Math.cos(a) * 9, 2.5, gz + Math.sin(a) * 9);
      st.rotation.y = a; st.rotation.z = (i % 2 ? .06 : -.06);
      st.castShadow = true;
      this.scene.add(st);
    }

    this.setState('menu');
    this.ui.showScreen('menu');
    document.getElementById('btn-continue').disabled = !this.hasSave;
    this._startLoop();
    // click to lock / advance dialogue
    canvas.addEventListener('mousedown', () => {
      this.audio.init(); this.audio.resume();
      if (this.ui.dialogueOpen) { this.ui._dlgAdvance(); return; }
      if (this.state === 'playing' && !this.ui.isOpen) this.input.requestLock();
    });
  }

  _resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setState(s) {
    this.state = s;
    this.inGame = (s === 'playing' || s === 'paused' || s === 'dead' || s === 'ending' || s === 'cinematic');
  }

  onScreenChange(name, showing) {
    if (name === 'pause' && showing) this.audio.duck?.(.4, 1);
    if (!this.ui.isOpen) {
      this.input.enabled = this.state === 'playing' && !this.cinematic;
      if (this.state === 'playing' && !this.cinematic && !this.ui.dialogueOpen) this.input.requestLock();
      else this.input.exitLock();
    } else {
      this.input.exitLock();
    }
  }

  // ================= menu / new game =================
  get hasSave() { return latestSlot() !== null; }

  startNewGame(opts) {
    this.audio.init(); this.audio.resume();
    this.ui.fade(true);
    setTimeout(() => {
      // fresh quests
      this.quests = {
        chapter: 0, step: 0,
        side: {}, flags: {}, talked: {}, lore: [], achv: [],
        counts: {},
        stats: { kills: 0, goldEarned: 0, dmgDealt: 0, dmgTaken: 0, parries: 0, finishers: 0, distance: 0, playtime: 0 },
      };
      this.openedChests = [];
      this.bossesDefeated = [];
      this.discoveredRegions = [];
      this.discoveredShrines = [];
      this.player = new Player(this, opts.appearance, opts.name, opts.origin);
      this.player.pos.set(2, this.world.groundAt(2, 150), 150);
      this.player.yaw = Math.PI;
      this.rigAdd(this.player.rig.root);
      this.lastShrine = { x: 2, z: 152, id: 'shrine_village', name: 'Hinomura Shrine' };
      this._resetWorldDynamics();
      this._spawnNPCs();
      this._buildEnemyTable();
      this.weather.timeOfDay = .3; // morning
      this.weather.setWeather('clear', true);
      this.setState('playing');
      this.ui.hideAllScreens();
      document.getElementById('hud').classList.remove('hidden');
      this.ui.updateHud();
      this.ui.updateQuestTracker();
      this.audio.music('village');
      this.ui.fade(false);
      this._showHint('<span class="key">WASD</span> move · <span class="key">Mouse</span> look · click to capture the mouse', 7000);
      setTimeout(() => this._showHint('Speak with <b>Elder Sayo</b> by the shrine — <span class="key">E</span> to interact', 6000), 7000);
      this.emit('newGame', {});
      // prologue raiders arrive shortly
      setTimeout(() => this._spawnPrologue(), 6000);
      this._autosave();
    }, 700);
  }

  continueGame() {
    const slot = latestSlot();
    if (!slot) { this.ui.toast('No Save Found', 'Begin a new journey.', 'quest'); return; }
    const data = loadGame(slot);
    if (!data) return;
    this.audio.init(); this.audio.resume();
    this.ui.setLoading(true, .3, 'Remembering…');
    setTimeout(() => {
      try {
        this._applySaveData(data);
        this.ui.setLoading(false);
        this.setState('playing');
        this.ui.hideAllScreens();
        document.getElementById('hud').classList.remove('hidden');
        this.ui.updateHud();
        this.ui.updateQuestTracker();
        this.ui.toast('Welcome Back', `${this.player.name} — Level ${this.player.level}`, 'loot');
        this.audio.music(this.region?.music || 'explore');
      } catch (e) {
        console.error(e);
        this.ui.setLoading(false);
        this.ui.toast('Save Corrupted', 'The spirits could not read this journey.', 'quest');
      }
    }, 100);
  }

  _applySaveData(data) {
    this.quests = data.quests;
    this.openedChests = data.openedChests || [];
    this.bossesDefeated = data.bossesDefeated || [];
    this.discoveredRegions = data.discoveredRegions || [];
    this.discoveredShrines = data.discoveredShrines || [];
    this.lastShrine = data.lastShrine || this.lastShrine;
    this.playtime = data.playtime || 0;
    if (this.player) this._clearPlayer();
    const opts = { appearance: data.player.appearance, name: data.player.name, origin: data.player.origin };
    this.player = new Player(this, opts.appearance, data.player.name, data.player.origin);
    this.player.deserialize(data.player);
    this.rigAdd(this.player.rig.root);
    this._resetWorldDynamics();
    this._spawnNPCs();
    this._buildEnemyTable();
    this.weather.timeOfDay = data.timeOfDay ?? .5;
    // apply world flags
    const f = this.quests.flags;
    if (f.gateOpen) this._openGate(true);
    if (f.secretRevealed) { const it = this.world.interactables.find(i => i.id === 'portal_sanctuary'); if (it) it.disabled = false; }
    for (const lid of this.openedChests) {
      const it = this.world.interactables.find(i => i.id === lid);
      if (it?.lid) it.lid.rotation.x = -1.9;
    }
    // teleport
    const p = data.player.pos;
    this.player.pos.set(p.x, this.world.groundAt(p.x, p.z), p.z);
    this._updateRegion(true);
  }

  _clearPlayer() {
    if (this.player) { this.scene.remove(this.player.rig.root); this.player = null; }
    for (const e of this.enemies) e.remove();
    this.enemies = [];
    for (const n of this.npcs) this.scene.remove(n.rig.root);
    this.npcs = [];
  }

  rigAdd(o) { if (!this.scene.children.includes(o)) this.scene.add(o); }

  _resetWorldDynamics() {
    // reset chest lids, gates, lanterns, altars
    for (const it of this.world.interactables) {
      if (it.type === 'chest') {
        it.disabled = this.openedChests.includes(it.id);
        if (it.lid) it.lid.rotation.x = it.disabled ? -1.9 : 0;
      }
      if (it.type === 'lantern' && !this.quests.flags['lantern_' + it.id]) {
        if (it.lantern) it.lantern.traverse(o => { if (o.material?.emissiveIntensity > 1) o.material.emissiveIntensity = 1.6; });
      }
    }
    if (this.world.gateMesh) this.world.gateMesh.position.y = this.world.gateMesh.position.y; // handled by _openGate
    if (!this.quests.flags.gateOpen && this.world.gateMesh) {
      // find original y
      if (this.world.gateMesh.userData.homeY === undefined) this.world.gateMesh.userData.homeY = this.world.gateMesh.position.y;
      this.world.gateMesh.position.y = this.world.gateMesh.userData.homeY;
    }
    const gateIt = this.world.interactables.find(i => i.id === 'castle_gate');
    if (gateIt) gateIt.disabled = !!this.quests.flags.gateOpen;
    const portal = this.world.interactables.find(i => i.id === 'portal_sanctuary');
    if (portal) portal.disabled = !this.quests.flags.secretRevealed;
    for (const b of this.bossesDefeated) {
      const it = this.world.interactables.find(i => i.boss === b);
      if (it) it.disabled = true;
    }
    for (const lid of this.openedChests) {
      const it = this.world.interactables.find(i => i.id === lid);
      if (it?.lid) it.lid.rotation.x = -1.9;
    }
  }

  _spawnNPCs() {
    for (const s of this.world.npcSpawns) {
      if (s.id === 'hunter' && !this.quests.flags.hunterFreed && this.quests.chapter < 3) continue; // appears in ch3
      const npc = new NPC(this, s.id, s.x, s.z, s.yaw);
      this.npcs.push(npc);
    }
    // trapped hunter always present from ch3
    if (this.quests.chapter >= 3 && !this.quests.flags.hunterFreed && !this.npcs.find(n => n.id === 'hunter')) {
      const s = this.world.interactables.find(i => i.id === 'trapped_hunter');
      const npc = new NPC(this, 'hunter', s.x, s.z, 0);
      this.npcs.push(npc);
    }
  }

  _buildEnemyTable() {
    this.spawnTable = [
      ...this.world.enemySpawns.map((s, i) => ({ ...s, spawnId: 'w' + i, spawned: false })),
      ...EXTRA_SPAWNS.map((s, i) => ({ ...s, spawnId: 'x' + i, spawned: false })),
    ];
    // boss altars get their fights registered on interact
  }

  // ================= loop =================
  _startLoop() {
    this._last = performance.now();
    const frame = (now) => {
      requestAnimationFrame(frame);
      const dtReal = clamp((now - this._last) / 1000, 0, .05);
      this._last = now;
      try {
        this._frame(dtReal, now);
      } catch (e) {
        console.error('frame error', e);
        if (!this._errShown) { this._errShown = true; this.ui?.toast('A spirit stumbled', String(e).slice(0, 90), 'quest'); }
      }
      this.input.endFrame();
    };
    requestAnimationFrame(frame);
  }

  _frame(dtReal, now) {
    this.fx.update(dtReal);
    const dt = dtReal * this.fx.timeScale;
    this._handleGlobalKeys();

    if (this.state === 'menu' || this.state === 'boot') {
      this._updateMenu(dtReal);
    } else if (this.state === 'playing' || this.state === 'cinematic' || this.state === 'dead') {
      this.time += dt;
      this.playtime += dtReal;
      this.quests.stats.playtime += dtReal;
      this._updatePlaying(dt, dtReal);
    } else if (this.state === 'paused' || this.state === 'ending') {
      // frozen; still render
      this.world.update(0, this.time);
    }

    this.renderer.render(this.scene, this.camera);
    if (this.settings.showFps) {
      this._fpsN = (this._fpsN || 0) + 1; this._fpsT = (this._fpsT || 0) + dtReal;
      if (this._fpsT > .5) { document.getElementById('load-indicator').classList.remove('hidden'); this.ui.fps(`${Math.round(this._fpsN / this._fpsT)} fps · ${this.renderer.info.render.calls} calls`); this._fpsN = 0; this._fpsT = 0; }
    }
  }

  _handleGlobalKeys() {
    const inp = this.input;
    this.uiOpen = this.ui.isOpen;
    // dialogue keys
    if (this.ui.dialogueOpen) {
      if (inp.wasPressed('KeyE') || inp.wasPressed('Space') || inp.mousePressed(0)) this.ui._dlgAdvance();
      for (let i = 0; i < 4; i++) if (inp.wasPressed('Digit' + (i + 1))) this.ui.dialogueChoice(i);
      if (inp.wasPressed('Escape')) this.ui._endDialogue();
      inp.enabled = false;
      inp.mouse.dx = 0; inp.mouse.dy = 0;
      return;
    }
    inp.enabled = this.state === 'playing' && !this.cinematic && !this.ui.isOpen;
    if (!inp.enabled) { inp.mouse.dx = 0; inp.mouse.dy = 0; }
    if (inp.wasPressed('Escape')) {
      if (this.ui.isOpen) this.ui.closeTop();
      else if (this.state === 'playing') this.pauseGame();
      else if (this.state === 'paused') this.resumeGame();
      return;
    }
    if (this.ui.isOpen) {
      // screens: allow toggling closed
      if (inp.wasPressed('KeyI') && this.ui.screenStack.includes('inventory')) this.ui.hideScreen('inventory');
      if (inp.wasPressed('KeyK') && this.ui.screenStack.includes('skills')) this.ui.hideScreen('skills');
      if (inp.wasPressed('KeyJ') && this.ui.screenStack.includes('journal')) this.ui.hideScreen('journal');
      if (inp.wasPressed('Tab') && this.ui.screenStack.includes('map')) this.ui.hideScreen('map');
      return;
    }
    if (this.state !== 'playing' || this.cinematic) return;
    if (inp.wasPressed('KeyI')) this.ui.openInventory();
    if (inp.wasPressed('KeyK')) this.ui.openSkills();
    if (inp.wasPressed('KeyJ')) this.ui.openJournal();
    if (inp.wasPressed('Tab')) this.ui.openMap();
    if (inp.wasPressed('KeyE')) this.tryInteract();
    // gamepad start
    const gp = inp.pollGamepad();
    if (gp?.start) this.pauseGame();
  }

  _updateMenu(dt) {
    // slow cinematic orbit over the village at dusk
    this.time += dt * .5;
    const t = this.time * .045;
    const R = 58, cx = 0, cz = 140;
    this.camera.position.set(cx + Math.sin(t) * R, this.world.groundAt(cx, cz) + 14 + Math.sin(t * .7) * 2, cz + Math.cos(t) * R);
    this.camera.lookAt(cx, this.world.groundAt(cx, cz) + 4, cz);
    this.weather.update(dt, { playerPos: new THREE.Vector3(cx, 10, cz), region: REGIONS[0], world: this.world, time: this.time });
    this.world.update(dt, this.time);
    this.fx.update(0);
    if (!this._menuAmbient) {
      this._menuAmbient = true;
      this.audio.music('menu');
      this.audio.setAmbient('village');
    }
  }

  // ================= playing =================
  _updatePlaying(dt, dtReal) {
    const p = this.player;
    if (!p) return;

    // camera
    this._updateCamera(dt);

    if (!this.cinematic) {
      p.update(dt, this.input, this.camera, this.world);
    } else {
      p.rig.update(dt, this.time);
    }

    // spawns & enemies
    this._manageSpawns();
    for (const e of this.enemies) e.update(dt, this);

    // npcs
    for (const n of this.npcs) n.update(dt, this);

    // projectiles
    const targets = [p, ...this.enemies.filter(e => e.alive)];
    this.projectiles.update(dt, targets, this.world);

    // world & weather
    this.world.update(dt, this.time);
    const interior = this.world.inDungeon(p.pos.x, p.pos.z);
    this.weather.interior = !!interior;
    this._updateRegion(false, interior);
    this.weather.update(dt, { playerPos: p.pos, region: this.region, world: this.world, time: this.time });

    // fx
    if (this.trail) {
      const tip = p.rig.bladeTip;
      if (tip && this._trailOn) { tip.getWorldPosition(_v1); this.trail.update(dt, _v1, null); }
      else this.trail.update(dt, null, null);
    }
    this.fx.update === undefined; // no-op

    // chest lid animations
    for (const a of this._animLids) {
      a.t += dtReal;
      const k = clamp(a.t / .45, 0, 1);
      a.lid.rotation.x = -1.9 * easeInOut(k);
      if (k >= 1) this._animLids.splice(this._animLids.indexOf(a), 1);
    }

    // interact prompt
    this._updateInteractPrompt();

    // cinematic focus (finisher cam)
    if (this.cineFocus) {
      this.cineFocus.t += dtReal;
      if (this.cineFocus.t >= this.cineFocus.dur) this.cineFocus = null;
    }

    // music / combat state
    this._combatT -= dtReal;
    if (this._combatT <= 0) { this._combatT = .5; this._updateCombatMusic(); }
    // hud throttle
    this._hudT -= dtReal;
    if (this._hudT <= 0) { this._hudT = .1; this.ui.updateHud(); this.ui.updateQuestTracker(); if (this._boss) this.ui.updateBossBar(this._boss); }
    // stats
    const moved = Math.hypot(p.vel.x, p.vel.z) * dt;
    this.quests.stats.distance += moved;
    // rain audio
    this._rainT = (this._rainT || 0) - dtReal;
    if (this._rainT <= 0) {
      this._rainT = 1;
      const w = this.weather.weather;
      this.audio.setRain((w === 'rain' || w === 'storm') && !this.weather.interior ? (w === 'storm' ? 1 : .6) : 0);
    }
    // autosave hint after 90s of no shrine save
    this._saveHintT += dtReal;
    if (this._saveHintT > 120 && !this.quests.flags._saveHinted) {
      this.quests.flags._saveHinted = true;
      this.ui.hint('Rest at a shrine (<span style="color:var(--spirit)">⛩</span> on the map) to save your journey.', 6000);
    }
  }

  _updateCamera(dt) {
    const p = this.player;
    // cinematic overrides
    if (this.cinematic) { this._updateCinematicCamera(dt); return; }
    // lock-on yaw follow
    if (p.lockTarget && p.lockTarget.alive) {
      const ty = Math.atan2(p.lockTarget.pos.x - p.pos.x, p.lockTarget.pos.z - p.pos.z);
      this.camYaw = dampAngle(this.camYaw, ty + Math.PI, 4, dt);
    }
    // input look
    const look = this.input.enabled ? this.input.look() : { dx: 0, dy: 0 };
    const gp = this.input.pollGamepad();
    let dx = look.dx, dy = look.dy;
    if (gp) { dx += gp.lookX * .05; dy += gp.lookY * .04; }
    this.camYaw -= dx;
    this.camPitch = clamp(this.camPitch + dy * .9, -.4, 1.15);
    // distance
    const wantDist = p.lockTarget ? 6.4 : 5.6;
    this.camDist = damp(this.camDist, wantDist, 4, dt);
    // desired position
    const target = _v1.set(p.pos.x, p.pos.y + 1.55, p.pos.z);
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    let cx = target.x + Math.sin(this.camYaw) * this.camDist * cp;
    let cz = target.z + Math.cos(this.camYaw) * this.camDist * cp;
    let cy = target.y + this.camDist * sp + .35;
    // terrain & dungeon ceiling avoidance
    const gy = this.world.groundAt(cx, cz);
    if (cy < gy + .7) cy = gy + .7;
    if (this.weather.interior && cy > 30) cy = 30;
    this.camPos.x = damp(this.camPos.x, cx, 12, dt);
    this.camPos.y = damp(this.camPos.y, cy, 12, dt);
    this.camPos.z = damp(this.camPos.z, cz, 12, dt);
    // cine focus (finisher / death)
    let lookAt = target.clone();
    if (this.cineFocus) {
      const f = this.cineFocus;
      const k = clamp(f.t / f.dur, 0, 1);
      const belly = Math.sin(k * Math.PI);
      this.camPos.lerp(_v2.set(f.cam.x, f.cam.y, f.cam.z), belly * .2);
      lookAt.lerp(_v3.copy(f.look), belly);
    }
    // shake
    const sh = this.fx.shakeOffset;
    this.camera.position.set(this.camPos.x + sh.x, this.camPos.y + sh.y, this.camPos.z + sh.z);
    this.camLook.lerp(lookAt, 1 - Math.exp(-14 * dt));
    this.camera.lookAt(this.camLook);
  }
  _updateCinematicCamera(dt) {
    const c = this.cinematic;
    c.t += dt;
    if (c.type === 'bossIntro') {
      const b = c.boss;
      const k = clamp(c.t / c.dur, 0, 1);
      const ang = c.baseAng + Math.sin(c.t * .3) * .5;
      const R = lerp(14, 6.5, easeInOut(k));
      const h = lerp(5, 2.2, easeInOut(k));
      this.camPos.set(b.pos.x + Math.sin(ang) * R, b.pos.y + h, b.pos.z + Math.cos(ang) * R);
      this.camera.position.copy(this.camPos);
      this.camLook.lerp(_v1.set(b.pos.x, b.pos.y + 1.4, b.pos.z), 1 - Math.exp(-8 * dt));
      this.camera.lookAt(this.camLook);
    } else if (c.type === 'ending') {
      c.t2 = (c.t2 || 0) + dt;
      const p = this.player;
      const ang = c.t2 * .25;
      this.camPos.set(p.pos.x + Math.sin(ang) * 7, p.pos.y + 3.2, p.pos.z + Math.cos(ang) * 7);
      this.camera.position.copy(this.camPos);
      this.camLook.lerp(_v1.set(p.pos.x, p.pos.y + 1.4, p.pos.z), 1 - Math.exp(-4 * dt));
      this.camera.lookAt(this.camLook);
    }
  }

  // ================= region tracking =================
  _updateRegion(force, interior) {
    const p = this.player;
    const reg = this.world.regionAt(p.pos.x, p.pos.z);
    if (reg !== this.region || force) {
      const prev = this.region;
      this.region = reg;
      if (!force && prev !== reg) {
        // discovery
        if (!this.discoveredRegions.find(r => r.id === reg.id)) {
          this.discoveredRegions.push({ id: reg.id, name: reg.name, jp: reg.jp, sub: reg.sub, x: reg.x ?? p.pos.x, z: reg.z ?? p.pos.z, r: reg.r });
          this.ui.regionCard(reg);
          this.audio.sfx('questUpdate');
          if (reg.id === 'sanctuary') this.achv('ach_secret');
          if (MAIN_REGION_IDS.every(id => this.discoveredRegions.find(r => r.id === id))) this.achv('ach_explorer');
        } else if (reg.sub2) {
          this.ui.regionCard(reg);
        }
        // ambient + music
        this.audio.setAmbient(interior ? (reg.dungeon === 'cave' ? 'cave' : 'shrine') : (reg.ambient || 'forest'));
        if (!this.bossFight) this.audio.music(reg.music || 'explore');
        this.emit('region', { region: reg });
        this._checkQuestStep('region', reg.id);
      }
      if (force && !this.discoveredRegions.find(r => r.id === reg.id)) {
        this.discoveredRegions.push({ id: reg.id, name: reg.name, jp: reg.jp, sub: reg.sub, x: reg.x ?? p.pos.x, z: reg.z ?? p.pos.z, r: reg.r });
      }
    }
  }

  // ================= spawns =================
  _manageSpawns() {
    const p = this.player;
    for (const s of this.spawnTable) {
      if (s.spawned) continue;
      // quest gating: prologue/road raiders only spawn when their steps are active
      if (s.tag && s.tag !== this._spawnTag()) continue;
      const d = dist2D(s.x, s.z, p.pos.x, p.pos.z);
      const inSameArea = (this.world.inDungeon(s.x, s.z) === this.world.inDungeon(p.pos.x, p.pos.z));
      if (d < 105 && inSameArea) {
        const e = new Enemy(this, s.enemy, s.x, s.z, { r: s.r });
        e.spawnId = s.spawnId;
        s.spawned = true;
        this.enemies.push(e);
      }
    }
    // despawn far enemies (non-boss, not aggroed near player)
    for (const e of [...this.enemies]) {
      if (e.isBoss || e.dying) continue;
      const d = dist2D(e.pos.x, e.pos.z, p.pos.x, p.pos.z);
      if (d > 165) {
        const s = this.spawnTable.find(t => t.spawnId === e.spawnId);
        if (s) s.spawned = false;
        e.remove();
        const idx = this.enemies.indexOf(e);
        if (idx >= 0) this.enemies.splice(idx, 1);
      }
    }
  }
  _spawnTag() {
    const ch = this.quests.chapter, st = this.quests.step;
    const chId = CHAPTERS[ch]?.id;
    if (chId === 'ch0' && (st === 1 || st === 3)) return 'prologue';
    if (chId === 'ch0') return 'prologue';
    return null;
  }

  _spawnPrologue() {
    // raiders closing on the village
    const spots = [[24, 108], [-20, 112], [44, 126], [-38, 128], [8, 96]];
    for (const [x, z] of spots) {
      const e = new Enemy(this, 'raider', x, z, { r: 8 });
      e.tag = 'prologue';
      e.state = 'chase';
      e.alertT = 999;
      this.enemies.push(e);
    }
    this.audio.sfx('bossRoar', { vol: .4 });
    this.ui.subtitle('', 'Horns carry over the hills — raiders ride for Hinomura!', 4);
    this._updateCombatMusic();
  }

  // ================= combat events =================
  _projectileHit(p, target) {
    if (p.fromPlayer) {
      // hit enemy handled via damage below (target is enemy)
      if (target.takeDamage) {
        const killed = target.takeDamage({ amount: p.dmg, fromPos: p.mesh.position, stagger: .5, type: 'ranged' });
        this.fx.swordHit(target.center.clone ? target.center.clone() : target.center, {});
        this.fx.damageNumber(target.center, String(p.dmg), '');
        this.audio.playAt('hit', target.center);
        if (killed) this.emit('kill', { enemy: target });
      }
    } else if (target === this.player) {
      this.player.takeDamage(p.dmg, p.mesh.position, { attackId: 'proj' + Math.random(), attacker: p.owner });
    }
    if (p.aoe) {
      // meteor splash
      for (const e of this.enemies) {
        if (!e.alive || e === target || !p.fromPlayer) continue;
        if (e.pos.distanceTo(p.mesh.position) < p.aoe) {
          e.takeDamage({ amount: Math.round(p.dmg * .7), fromPos: p.mesh.position, stagger: .6 });
        }
      }
      const pp = this.player;
      if (!p.fromPlayer && pp.alive && pp.pos.distanceTo(p.mesh.position) < p.aoe) {
        pp.takeDamage(Math.round(p.dmg * .7), p.mesh.position, { attackId: 'meteor' });
      }
    }
  }

  executeEnemy(e, by) {
    // finisher cinematic
    this.quests.stats.finishers++;
    this.achv('ach_finisher');
    this.fx.setTimeScale(.18, .75);
    this.audio.sfx('finisher');
    const camOff = _v1.subVectors(this.camera.position, e.center).setY(0).normalize();
    this.cineFocus = { t: 0, dur: 1.1, cam: { x: e.pos.x + camOff.x * 2.6, y: e.pos.y + 1.7, z: e.pos.z + camOff.z * 2.6 }, look: e.center.clone ? e.center.clone() : e.center.clone() };
    by.rig.play('slashDown', .5);
    setTimeout(() => {
      if (e.alive) e.takeDamage({ amount: 99999, fromPos: by.pos, stagger: 1, type: 'finisher' });
      this.fx.swordHit(e.center.clone ? e.center.clone() : e.center, { crit: true });
      this.fx.shake(.5, .4);
      if (by.has?.('executioner')) by.heal(by.maxHp * .15);
      by.spirit = clamp(by.spirit + 15 * by.spiritMult, 0, 100);
    }, 380);
  }

  onBossDefeat(e) {
    this.bossesDefeated.push(e.defId);
    this._boss = null;
    this.ui.hideBossBar();
    this.bossFight = null;
    const altar = this.world.interactables.find(i => i.boss === e.defId);
    if (altar) altar.disabled = true;
    this.fx.setTimeScale(.3, 1.2);
    this.audio.sfx('questComplete');
    this.audio.music('victory');
    setTimeout(() => { if (!this.bossFight) this.audio.music(this.region?.music || 'explore'); }, 6000);
    // rewards
    const r = e.def.rewards;
    if (r) {
      this.player.addXp(r.xp);
      const g = Array.isArray(r.gold) ? randInt(r.gold[0], r.gold[1]) : r.gold;
      this.player.addGold(g);
      for (const it of r.items) this.player.acquireItem(it, 1);
      this.player.skillPoints += r.skillPoints || 0;
      this.player.recalcStats();
    }
    this.ui.subtitle(e.def.name, e.def.deathLine, 5);
    // achievements
    if (e.defId === 'kagami') this.achv('ach_boss1');
    if (e.defId === 'ganrin') this.achv('ach_boss2');
    if (e.defId === 'fubuki') this.achv('ach_boss3');
    if (e.defId === 'shogun') this.achv('ach_final');
    this.emit('bossDefeat', { boss: e });
    // final boss -> ending choice
    if (e.def.final) {
      setTimeout(() => this._endingChoice(), 5200);
    }
    this._autosave();
  }

  onPlayerDeath() {
    this.setState('dead');
    this.audio.music('dark');
    this.input.exitLock();
    document.getElementById('death-hint').innerHTML = choice([
      'Parry is a promise made one heartbeat before the blow. Keep it.',
      'Stamina is a blade too. Spend it, and sheathe it in time to draw.',
      'The dead grow patient. You should not.',
      'Watch the weapon, not the feet. Wind-ups are windows.',
      'A shrine\'s warmth respawns the world — and you with it.',
    ]);
    setTimeout(() => {
      document.getElementById('screen-death').classList.remove('hidden');
      this.ui.screenStack.push('death');
    }, 1400);
  }

  respawn() {
    document.getElementById('screen-death').classList.add('hidden');
    const i = this.ui.screenStack.indexOf('death');
    if (i >= 0) this.ui.screenStack.splice(i, 1);
    const p = this.player;
    p.dead = false;
    p.hp = p.maxHp; p.stamina = p.maxStamina; p.spirit = Math.max(p.spirit, 30);
    p.state = 'idle';
    p.rig.mode = 'locomotion';
    p.rig.pivot.rotation.set(0, 0, 0);
    p.rig.pivot.position.set(0, 0, 0);
    p.reviveUsed = false;
    p.pos.set(this.lastShrine.x, this.world.groundAt(this.lastShrine.x, this.lastShrine.z), this.lastShrine.z);
    p.vel.set(0, 0, 0);
    this.setState('playing');
    this.audio.music(this.region?.music || 'explore');
    this._updateRegion(true);
    this.ui.updateHud();
  }

  // ================= interactions =================
  _interactLabel(it) {
    switch (it.type) {
      case 'chest': return 'Open Chest';
      case 'shrine': return 'Rest at ' + it.name;
      case 'npc': return 'Talk';
      case 'merchant': return 'Trade';
      case 'forge': return 'Use the Forge';
      case 'portal': return it.to === 'surface' ? it.name : 'Enter ' + (it.name || 'the passage');
      case 'gate': return this.quests.flags.oniGate ? 'The gate stands open' : 'Open the Black Gate';
      case 'altar': return 'Take ' + (getItem(it.item)?.name || 'the relic');
      case 'lore': return 'Read the inscription';
      case 'pickup': return it.collectible === 'scroll' ? 'Take the scroll' : 'Take ' + (getItem(it.item)?.name || 'it');
      case 'cat': return 'Pet Mochi';
      case 'clue': return 'Investigate';
      case 'lantern': return 'Light the lantern';
      case 'crate': return 'Take the crate';
      case 'trapped': return 'Free the hunter';
      case 'secret': return 'Study the fox statues';
      case 'bossAltar': return this.bossesDefeated.includes(it.boss) ? 'A quiet place' : 'Face ' + (BOSSES[it.boss]?.name || 'what waits');
      case 'trial': return this.quests.side['sq_trial']?.done ? 'The trial is complete' : 'Begin the Trial of Embers';
      default: return 'Interact';
    }
  }

  _updateInteractPrompt() {
    const p = this.player;
    if (!p.alive || this.cinematic || this.ui.isOpen) { this.ui.setInteract(null); return; }
    const it = this.world.nearestInteractable(p.pos.x, p.pos.z, 3.4, i => {
      if (i.type === 'npc' || i.disabled) return false;
      return true;
    });
    this._nearestIt = it;
    // NPCs are separate entities — check proximity too
    let npc = null, npcD = 3.4;
    for (const n of this.npcs) {
      if (n.id === 'hunter' && !this.quests.flags.hunterFreed && this.quests.chapter < 3) continue;
      const d = dist2D(n.pos.x, n.pos.z, p.pos.x, p.pos.z);
      if (d < npcD) { npcD = d; npc = n; }
    }
    this._nearestNPC = npc;
    if (npc) {
      this.ui.setInteract(this._npcLabel(npc));
    } else if (it) {
      this.ui.setInteract(this._interactLabel(it));
    } else this.ui.setInteract(null);
  }
  _npcLabel(npc) {
    const def = NPC_DEFS[npc.id];
    if (npc.id === 'hunter' && !this.quests.flags.hunterFreed) return 'Free the trapped hunter';
    return 'Talk to ' + (def?.name || npc.id);
  }

  tryInteract() {
    const p = this.player;
    if (!p.alive) return;
    if (this._nearestNPC) { this._interactNPC(this._nearestNPC); return; }
    const it = this._nearestIt;
    if (!it || it.disabled) return;
    this._handleInteract(it);
  }

  _interactNPC(npc) {
    if (npc.id === 'hunter' && !this.quests.flags.hunterFreed) {
      // free him
      this.quests.flags.hunterFreed = true;
      npc.trapped = false;
      const cage = this.world.interactables.find(i => i.id === 'trapped_hunter');
      if (cage?.cage) { cage.cage.traverse(o => { if (o.material) { o.material.transparent = true; } }); cage.disabled = true; }
      this.audio.sfx('doorOpen', { pos: npc.pos });
      this.ui.subtitle('Trapped Hunter', 'The wolves... they drove us from the vein. Chief Tsurugi will want to hear this — from a blade like yours.');
      this._checkQuestStep('interact', 'trapped_hunter');
      this._checkSideStep('sq_crates', 'interact', 'trapped_hunter');
      return;
    }
    this.audio.sfx('uiClick');
    npc.rig.play('bow', 1.2);
    this.quests.talked[npc.id] = (this.quests.talked[npc.id] || 0) + 1;
    // main quest talk checks
    this._checkQuestStep('talk', npc.id);
    this._checkSideStep('sq_crates', 'talk', npc.id);
    // dialogue
    if (DIALOGUE[npc.id]) this.ui.startNPCDialogue(npc.id);
    else this.ui.startCustom({ name: NPC_DEFS[npc.id]?.name || npc.id, portrait: NPC_DEFS[npc.id]?.portrait || '人', lines: ['...'] });
  }

  _handleInteract(it) {
    const p = this.player;
    switch (it.type) {
      case 'chest': {
        it.disabled = true;
        this.openedChests.push(it.id);
        this._animLids.push({ lid: it.lid, t: 0 });
        this.audio.sfx('chestOpen', { pos: it.pos || it });
        const loot = it.loot;
        const gold = randInt(loot.gold[0], loot.gold[1]);
        p.addGold(gold);
        this.quests.stats.goldEarned += gold;
        this.ui.toast('Chest Opened', `◈ ${gold} gold`, 'loot', 2200);
        for (const itemId of loot.items) {
          const item = getItem(itemId);
          if (item.kind === 'weapon') p.acquireWeapon(itemId);
          else p.acquireItem(itemId, 1);
          this.ui.toast(item.name, RARITY_LINE(item.rarity), 'loot', 3000);
        }
        this.fx.spawnBurst(_v1.set(it.x, it.y + 1, it.z), { count: 18, color: 0xffd977, speed: 4, size: .25, life: .8, glow: true, grav: -3 });
        if (this.openedChests.length >= 10) this.achv('ach_treasure');
        this.emit('collect', { kind: 'chest', id: it.id });
        this._autosave();
        break;
      }
      case 'shrine': {
        this.ui.startCustom({
          name: it.name, portrait: '⛩', jp: '神社',
          lines: [
            'The shrine\'s incense smoke rises straight, untroubled by wind. This is a place of rest. What do you seek?',
          ],
          choices: [
            { text: 'Rest — heal, save, and let the world breathe', do: () => this._restAtShrine(it) },
            { text: 'Open the map — fast travel to discovered shrines', do: () => { this.ui.hideAllScreens(); this.ui.openMap(); } },
            { text: 'Leave', do: () => { } },
          ],
          onChoice: (i, c) => { c.do(); this.ui._endDialogue(); },
        });
        this.audio.sfx('shrineBell', { pos: it, vol: .8 });
        break;
      }
      case 'merchant':
        this.audio.sfx('uiClick');
        this.ui.openShop('merchant', { title: "Akemi's Wares — 明美の行商人" });
        break;
      case 'forge':
        this.ui.startNPCDialogue('genzo');
        break;
      case 'portal': {
        this._usePortal(it);
        break;
      }
      case 'gate': {
        if (this.quests.flags.gateOpen) { this.ui.hint('The Black Gate stands open.'); break; }
        if (p.countItem('oni_seal') > 0) {
          this._openGate(false);
          this.quests.flags.gateOpen = true;
          this.audio.sfx('gateRumble', { pos: it, vol: 1.4 });
          this.fx.shake(.4, 1.2);
          this.ui.subtitle('', 'The Oni Seal grows warm. The Black Gate remembers its master — and obeys.', 4.5);
          this._checkQuestStep('interact', 'castle_gate');
          this._autosave();
        } else {
          this.ui.subtitle('', 'The Black Gate. Seals of oni-iron cover it. An ancient brand is needed — the Oni Lord kept one, they say…', 5);
          this.audio.sfx('gateRumble', { pos: it, vol: .5 });
        }
        break;
      }
      case 'altar': {
        if (this.quests.flags['taken_' + it.id]) { this.ui.hint('Nothing remains but dust-light.'); break; }
        this.quests.flags['taken_' + it.id] = true;
        p.acquireItem(it.item, 1);
        const item = getItem(it.item);
        this.ui.toast(item.name, 'A relic of the Forgotten Empire.', 'loot', 3500);
        this.audio.sfx('questComplete');
        this.fx.spawnBurst(_v1.set(it.x, it.y + 1.5, it.z), { count: 30, color: 0x88aaff, speed: 5, size: .3, life: 1, glow: true, grav: -2 });
        if (it.item === 'mirror_shard') { this.quests.flags.shardTaken = true; }
        this.emit('collect', { kind: it.item });
        this._autosave();
        break;
      }
      case 'lore': {
        if (!this.quests.lore.includes(it.lore)) {
          this.quests.lore.push(it.lore);
          const L = LORE_SHARDS.find(l => l.id === it.lore);
          if (L) {
            this.ui.startCustom({ name: 'Memory Shard', portrait: '記', lines: [L.text], onEnd: () => { this.ui.toast('Memory Recovered', L.title, 'loot'); if (this.quests.lore.length >= LORE_SHARDS.length) this.achv('ach_lore'); this._checkQuestStep('collect', 'lore'); } });
          }
        } else this.ui.hint('You have already read this memory.');
        break;
      }
      case 'pickup': {
        it.disabled = true;
        if (it.mesh) it.mesh.visible = false;
        if (it.collectible === 'scroll') {
          p.acquireItem('scroll', 1);
          this.ui.toast('Daimyō Scroll', 'A sealed scroll of the old empire.', 'loot');
          this.audio.sfx('pickup');
          this.emit('collect', { kind: 'scroll' });
          const n = ['scroll_sakura', 'scroll_bamboo', 'scroll_shrine', 'scroll_snow', 'scroll_cave', 'scroll_castle'].filter(id => this.world.interactables.find(i => i.id === id && i.disabled)).length;
          this._checkQuestStep('collect', 'scroll', n);
        } else if (it.item === 'mochi') {
          this.ui.hint('Mochi blinks slowly, unimpressed.');
        }
        if (it.type === 'cat') {
          this.audio.playAt('cat', it, { vol: 1 });
          this.quests.flags['cat_' + it.id] = true;
          const n = ['mochi1', 'mochi2', 'mochi3'].filter(id => this.quests.flags['cat_' + id]).length;
          this.ui.subtitle('Mochi', n < 3 ? `Mochi purrs. (${n}/3 found)` : 'Mochi purrs — all three places! She follows you a step, then vanishes.', 3.5);
          if (n >= 3) { this.achv('ach_cat'); if (this.quests.side['sq_cat']?.active) this._completeSideStep('sq_cat'); }
        }
        this.emit('collect', { kind: it.collectible || it.item });
        break;
      }
      case 'clue': {
        if (this.quests.flags['clue_' + it.id]) { this.ui.hint('Nothing more here but footprints in the moss.'); break; }
        this.quests.flags['clue_' + it.id] = true;
        const lines = {
          clue1: 'A torn scarf, snagged on bamboo. The weave is village-fine. Drag marks lead east — and they are not human drag marks.',
          clue2: 'A broken kunai, black-steel, ninja-forged. Someone was hunted here. Recently. The bamboo is still springing back.',
          clue3: 'Scorch circles and fox-hair. Something performed a ritual here — or was performed upon. The earth remembers badly.',
        };
        this.ui.startCustom({ name: 'Investigation', portrait: '査', lines: [lines[it.id] || 'Clues.'] });
        this.audio.sfx('pickup');
        const n = ['clue1', 'clue2', 'clue3'].filter(id => this.quests.flags['clue_' + id]).length;
        this._checkQuestStep('interact', 'clue', n);
        break;
      }
      case 'lantern': {
        if (this.quests.flags['lit_' + it.id]) { this.ui.hint('This lantern already burns for the dead.'); break; }
        this.quests.flags['lit_' + it.id] = true;
        this.quests.flags['lantern_' + it.id] = true;
        if (it.lantern) {
          it.lantern.traverse(o => {
            if (o.material?.emissive) { o.material.emissiveIntensity = 3.2; }
          });
          const pl = new THREE.PointLight(0xffaa55, 8, 16, 2);
          pl.position.y = 1.5;
          it.lantern.add(pl);
          this.world.lights.push({ light: pl, x: it.x, z: it.z, base: 8 });
        }
        this.audio.sfx('torch', { pos: it });
        this.fx.spawnBurst(_v1.set(it.x, it.y + 1.6, it.z), { count: 10, color: 0xffaa44, speed: 1.5, size: .3, life: .8, glow: true, grav: 1 });
        const n = Array.from({ length: 8 }, (_, i) => 'grave_lantern_' + i).filter(id => this.quests.flags['lit_' + id]).length;
        this.ui.subtitle('Old Iso', n < 8 ? `The lanterns remember. (${n}/8)` : 'All eight burn. The dead can find the road.', 3);
        this._checkSideStep('sq_lanterns', 'interact', 'grave_lantern', n);
        break;
      }
      case 'crate': {
        if (!this.quests.side['sq_crates']?.active || this.quests.side['sq_crates'].step < 2) {
          this.ui.hint('A merchant\'s crate — taken, not abandoned. Perhaps Akemi knows who carried it here.');
          break;
        }
        it.disabled = true;
        if (it.mesh) it.mesh.visible = false;
        this.audio.sfx('pickup', { pos: it });
        this.ui.subtitle('Akemi\'s Crate', 'Silks, bells, and one very offended mother\'s recipes. Time to walk them home.', 3.5);
        this._checkSideStep('sq_crates', 'interact', 'merchant_crate');
        break;
      }
      case 'trapped': break; // handled via NPC
      case 'secret': {
        if (this.quests.flags.secretRevealed) { this.ui.hint('The path below is open. The foxes approve.'); break; }
        if (this.quests.chapter !== 1 && this.quests.chapter < 1) {
          this.ui.hint('Four fox statues watch an empty ring of stone. Something hums beneath — but the grove is not ready to speak.');
          this.audio.sfx('portal', { pos: it, vol: .3 });
          break;
        }
        this.quests.flags.secretRevealed = true;
        const portal = this.world.interactables.find(i => i.id === 'portal_sanctuary');
        if (portal) portal.disabled = false;
        if (it.ring) { it.ring.material.opacity = .8; it.ring.material.color.set(0x66d9e8); }
        this.audio.sfx('portal', { pos: it, vol: 1 });
        this.fx.rings.spawn(it, { color: 0x66d9e8, maxR: 6, dur: 1.2 });
        this.ui.subtitle('The Fox Spirit', 'The statues turn — not their heads, their shadows. A stair opens beneath the roots. The Sunken Sanctuary accepts you.', 5);
        this._checkQuestStep('interact', 'secret_path');
        break;
      }
      case 'bossAltar': {
        const b = BOSSES[it.boss];
        if (!b) break;
        if (this.bossesDefeated.includes(it.boss)) { this.ui.hint('Only silence remains here.'); break; }
        this._startBossIntro(it.boss, it);
        break;
      }
      case 'trial': {
        this._startTrial();
        break;
      }
    }
  }

  _usePortal(it) {
    const p = this.player;
    if (it.to === 'surface') {
      this.ui.fade(true);
      setTimeout(() => {
        p.pos.set(it.returnX, this.world.groundAt(it.returnX, it.returnZ), it.returnZ);
        p.vel.set(0, 0, 0);
        this.camPos.set(it.returnX + 4, p.pos.y + 4, it.returnZ + 4);
        this._updateRegion(true);
        this.audio.sfx('portal', { vol: .6 });
        this.ui.fade(false);
      }, 650);
    } else {
      const dest = it.to === 'sanctuary' ? DUNGEON.sanctuary : DUNGEON.cave;
      const ox = it.to === 'sanctuary' ? 0 : 40, oz = it.to === 'sanctuary' ? 60 : 60;
      this.audio.sfx('doorOpen', { pos: it, vol: 1 });
      this.ui.fade(true);
      setTimeout(() => {
        p.pos.set(dest.x + ox, .2, dest.z + oz);
        p.vel.set(0, 0, 0);
        this.camPos.set(p.pos.x + 5, p.pos.y + 4, p.pos.z + 5);
        this._updateRegion(true);
        this.ui.fade(false, () => {
          const reg = this.world.regionAt(p.pos.x, p.pos.z);
          this._checkQuestStep('region', reg.id);
        });
        if (it.to === 'cave' && this.quests.chapter === 4) this._checkQuestStep('interact', 'cave_entrance');
      }, 650);
    }
  }

  _openGate(instant) {
    const gate = this.world.gateMesh;
    if (!gate) return;
    if (instant) { gate.position.y -= 7.6; return; }
    const startY = gate.position.y;
    let t = 0;
    const anim = () => {
      t += .016;
      gate.position.y = startY - 7.6 * easeInOut(clamp(t / 2.2, 0, 1));
      if (t < 2.2) requestAnimationFrame(anim);
    };
    anim();
  }

  _restAtShrine(it) {
    const p = this.player;
    p.hp = p.maxHp; p.stamina = p.maxStamina; p.spirit = Math.max(p.spirit, 40);
    p.reviveUsed = false;
    this.lastShrine = { x: it.x, z: it.z + 2, id: it.id, name: it.name };
    if (!this.discoveredShrines.includes(it.id)) this.discoveredShrines.push(it.id);
    this.audio.sfx('shrineBell', { pos: it, vol: 1 });
    this.ui.toast('Rested', `Health restored · Journey saved at ${it.name}`, 'loot');
    // respawn the world's ordinary enemies (bosses stay fallen)
    for (const e of [...this.enemies]) {
      if (e.isBoss) continue;
      const s = this.spawnTable.find(t2 => t2.spawnId === e.spawnId);
      if (s) s.spawned = false;
      e.remove();
      const idx = this.enemies.indexOf(e);
      if (idx >= 0) this.enemies.splice(idx, 1);
    }
    this._saveGame();
    this._autosave();
    this.ui.updateHud();
  }

  // ================= boss intro =================
  _startBossIntro(bossId, altar) {
    if (this.cinematic) return;
    const def = BOSSES[bossId];
    const spawn = new THREE.Vector3(altar.x, this.world.groundAt(altar.x, altar.z), altar.z);
    // spawn boss asleep a bit ahead
    const boss = new Enemy(this, bossId, spawn.x, spawn.z - 2, { asleep: true, intro: true });
    boss.isIntroBoss = true;
    this.enemies.push(boss);
    this.bossFight = { boss, altar };
    this._boss = boss;
    this.setState('cinematic');
    this.cinematic = { type: 'bossIntro', t: 0, dur: 7.5, boss, baseAng: Math.atan2(this.player.pos.x - spawn.x, this.player.pos.z - spawn.z) };
    this.audio.music('boss');
    this.audio.sfx('bossRoar', { pos: boss.pos, vol: def.final ? 1.6 : 1.1, delay: 1.2 });
    this.input.exitLock();
    // name card after camera settles
    setTimeout(() => {
      this.ui.showBossBar(boss);
      if (def.intro?.lines) {
        this.ui.startCustom({
          name: def.name, portrait: def.jp[0] || '魔', jp: def.jp,
          lines: def.intro.lines.map(l => l.text),
          onEnd: () => this._beginBossFight(boss),
        });
      } else this._beginBossFight(boss);
    }, 2600);
  }
  _beginBossFight(boss) {
    this.cinematic = null;
    this.setState('playing');
    boss.state = 'chase';
    boss.alertT = 999;
    boss.intro = false;
    this.player.lockTarget = boss;
    this.fx.shake(.3, .5);
    this.audio.sfx('bossRoar', { pos: boss.pos, vol: 1.2 });
    this.ui.updateBossBar(boss);
    this._checkQuestStep('boss', boss.defId);
  }

  // ================= trials =================
  _startTrial() {
    const sq = this.quests.side['sq_trial'];
    if (sq?.done) { this.ui.hint('The Ember Champion remembers your name — with respect.'); return; }
    if (this.trial) { this.ui.hint('The trial is already burning!'); return; }
    if (!sq) {
      this.quests.side['sq_trial'] = { active: true, step: 0, done: false };
      this.ui.toast('Side Quest — Trial of Embers', 'Survive three waves at the training grounds.', 'quest');
    }
    const p = this.player;
    this.trial = { wave: 0, active: true };
    this.audio.sfx('fireWhoosh');
    this.ui.subtitle('Genzo', 'Puppets! No mercy in training — only honesty. Wave one!', 3.5);
    this._spawnTrialWave(1);
  }
  _spawnTrialWave(n) {
    const center = { x: 44, z: 180 };
    const defs = {
      1: [['raider', 3, 1]],
      2: [['ronin', 3, 1.1], ['raider', 2, 1]],
      3: [['skeleton', 3, 1.2], ['ronin', 2, 1.2], ['bandit_chief', 1, 1]],
    }[n] || [];
    for (const [id, count, mult] of defs) {
      const eid = id === 'bandit_chief' ? 'oni' : id;
      for (let i = 0; i < count; i++) {
        const a = rand(0, TAU), d = rand(6, 11);
        const e = new Enemy(this, eid, center.x + Math.cos(a) * d, center.z + Math.sin(a) * d, { hpMult: mult, dmgMult: mult * .9 });
        e.trial = true;
        e.state = 'chase';
        e.alertT = 999;
        this.enemies.push(e);
      }
    }
    this.ui.toast(`Trial — Wave ${n}`, 'Survive!', 'quest', 2500);
    this.audio.music('combat');
  }
  _updateTrial(dt) {
    if (!this.trial?.active) return;
    const alive = this.enemies.filter(e => e.trial && e.alive).length;
    if (alive === 0 && !this.trial._transition) {
      this.trial._transition = true;
      const w = this.trial.wave;
      if (w >= 3) {
        this.trial.active = false;
        this.trial = null;
        this._completeSideStep('sq_trial');
        this.achv('ach_trial');
        this.ui.subtitle('Genzo', 'The Feather was never the point. You are. — Take it.', 4);
        this.audio.music(this.region?.music || 'explore');
      } else {
        setTimeout(() => {
          if (!this.trial) return;
          this.trial.wave++;
          this.trial._transition = false;
          this._spawnTrialWave(this.trial.wave);
        }, 2200);
      }
    }
  }

  // ================= quest engine =================
  getActiveQuests() {
    const list = [];
    if (this.quests.chapter < CHAPTERS.length) list.push(CHAPTERS[this.quests.chapter]);
    for (const sq of SIDE_QUESTS) {
      const st = this.quests.side[sq.id];
      if (st?.active && !st.done) list.push({ ...sq, _side: true });
    }
    return list;
  }
  getCurrentStep(ch) {
    if (ch._side) {
      const st = this.quests.side[ch.id];
      return ch.steps[st.step] || null;
    }
    return ch.steps[this.quests.step] || null;
  }
  getStepProgress(ch) {
    const step = this.getCurrentStep(ch);
    if (!step) return '';
    if (step.count) {
      const have = this.quests.counts[step.id] || 0;
      return `${Math.min(have, step.count)}/${step.count}`;
    }
    return '';
  }
  getSideStepProgress(sq) {
    const st = this.quests.side[sq.id];
    const step = sq.steps[st.step];
    if (step?.count) return `${Math.min(this.quests.counts[step.id] || 0, step.count)}/${step.count}`;
    return '';
  }
  // world-space marker for the current main objective (map + compass)
  currentQuestTarget() {
    const q = this.quests;
    if (!q || !this.player || q.chapter >= CHAPTERS.length) return null;
    const step = CHAPTERS[q.chapter].steps[q.step];
    if (!step || !step.target) return null;
    const t = String(step.target);
    // interactable / collectible target
    const it = this.world.interactables.find(i => i.id === t || i.id.startsWith(t));
    if (it) return { x: it.x, z: it.z };
    // npc target (live first, then its spawn point)
    const npc = this.npcs.find(n => n.id === t);
    if (npc) return { x: npc.pos.x, z: npc.pos.z };
    const spawn = this.world.npcSpawns.find(s => s.id === t);
    if (spawn) return { x: spawn.x, z: spawn.z };
    // region target
    const reg = REGIONS.find(r => r.id === t) || SUBREGIONS.find(r => r.id === t);
    if (reg) return { x: reg.x, z: reg.z };
    // kill / boss target: nearest living exemplar, else the spawn table
    if (step.type === 'kill' || step.type === 'boss') {
      let best = null, bd = 1e9;
      for (const e of this.enemies) {
        if (!e.alive || e.defId !== t) continue;
        const d = dist2D(e.pos.x, e.pos.z, this.player.pos.x, this.player.pos.z);
        if (d < bd) { bd = d; best = e; }
      }
      if (best) return { x: best.pos.x, z: best.pos.z };
      const sp = this.world.enemySpawns.find(s => s.enemy === t);
      if (sp) return { x: sp.x, z: sp.z };
    }
    return null;
  }

  _checkQuestStep(type, target, count = null) {
    const q = this.quests;
    if (q.chapter >= CHAPTERS.length) return;
    const ch = CHAPTERS[q.chapter];
    const step = ch.steps[q.step];
    if (!step) return;
    if (step.type !== type) return;
    let match = false;
    if (type === 'kill' || type === 'boss' || type === 'region' || type === 'talk' || type === 'trial') match = step.target === target;
    else if (type === 'interact') match = target.startsWith(step.target) || target === step.target;
    else if (type === 'collect') match = target === step.target || String(target).startsWith(step.target);
    else if (type === 'choice') match = true;
    if (!match) return;
    if (step.count) {
      const have = (count !== null ? count : (q.counts[step.id] || 0) + 1);
      q.counts[step.id] = have;
      if (have < step.count) {
        this.audio.sfx('questUpdate');
        this.ui.updateQuestTracker();
        return;
      }
    }
    this._advanceChapterStep();
  }
  _advanceChapterStep() {
    const q = this.quests;
    const ch = CHAPTERS[q.chapter];
    const step = ch.steps[q.step];
    if (step) this.ui.toast('Objective Complete', step.text, 'quest', 2600);
    this.audio.sfx('questUpdate');
    q.step++;
    if (q.step >= ch.steps.length) {
      this._completeChapter(ch);
    } else {
      this.ui.updateQuestTracker();
      const ns = ch.steps[q.step];
      if (ns?.hint) this.ui.hint(ns.hint, 5000);
    }
  }
  _completeChapter(ch) {
    const q = this.quests;
    const r = ch.reward || {};
    if (r.xp) this.player.addXp(r.xp);
    if (r.gold) { this.player.addGold(r.gold); q.stats.goldEarned += r.gold; }
    for (const it of (r.items || [])) this.player.acquireItem(it, 1);
    if (r.skillPoints) this.player.skillPoints += r.skillPoints;
    this.player.recalcStats();
    this.audio.sfx('questComplete');
    this.ui.toast(`Chapter ${roman(ch.chapter)} Complete — ${ch.title}`, `+${r.xp || 0} XP · +◈${r.gold || 0}${r.skillPoints ? ' · +' + r.skillPoints + ' skill point' + (r.skillPoints > 1 ? 's' : '') : ''}`, 'ach', 6000);
    q.chapter++;
    q.step = 0;
    this._autosave();
    this.ui.updateQuestTracker();
    // chapter transition cards
    if (q.chapter < CHAPTERS.length) {
      const next = CHAPTERS[q.chapter];
      setTimeout(() => {
        this.ui.subtitle('', `— Chapter ${roman(next.chapter)}: ${next.title} —`, 5);
        this.ui.updateQuestTracker();
      }, 2500);
    } else {
      // epilogue: free roam
      setTimeout(() => this.ui.subtitle('', 'The land breathes. Wander it as you choose — every secret is still out there.', 6), 3000);
    }
  }
  _checkSideStep(sqId, type, target, count = null) {
    const q = this.quests;
    const st = q.side[sqId];
    if (!st?.active || st.done) return;
    const sq = SIDE_QUESTS.find(s => s.id === sqId);
    const step = sq.steps[st.step];
    if (!step || step.type !== type) return;
    let match = false;
    if (type === 'kill' || type === 'talk' || type === 'interact' || type === 'region') match = target.startsWith(step.target);
    else if (type === 'collect') match = target === step.target;
    else if (type === 'trial') match = step.target === ('trial_' + target);
    if (!match) return;
    if (step.count) {
      const have = count !== null ? count : (q.counts[step.id] || 0) + 1;
      q.counts[step.id] = have;
      if (have < step.count) { this.audio.sfx('questUpdate'); this.ui.updateQuestTracker(); return; }
    }
    st.step++;
    this.audio.sfx('questUpdate');
    this.ui.toast('Objective Complete', step.text, 'quest', 2400);
    if (st.step >= sq.steps.length) {
      st.done = true;
      const r = sq.reward || {};
      if (r.xp) this.player.addXp(r.xp);
      if (r.gold) { this.player.addGold(r.gold); q.stats.goldEarned += r.gold; }
      for (const it of (r.items || [])) this.player.acquireItem(it, 1);
      if (r.skillPoints) this.player.skillPoints += r.skillPoints;
      this.player.recalcStats();
      this.audio.sfx('questComplete');
      this.ui.toast(`Quest Complete — ${sq.title}`, `+${r.xp || 0} XP · +◈${r.gold || 0}${r.items?.length ? ' · ' + r.items.map(i => getItem(i)?.name).join(', ') : ''}`, 'ach', 6000);
    }
    this.ui.updateQuestTracker();
  }

  // quest event bus
  emit(ev, data) {
    super.emit(ev, data);
    if (ev === 'kill') {
      const { enemy } = data;
      this.quests.stats.kills++;
      this.achv('ach_first_blood');
      this._checkQuestStep('kill', enemy.defId);
      // side quests
      for (const sq of SIDE_QUESTS) {
        const st = this.quests.side[sq.id];
        if (st?.active && !st.done) {
          const step = sq.steps[st.step];
          if (step?.type === 'kill' && step.target === enemy.defId) this._checkSideStep(sq.id, 'kill', enemy.defId);
        }
      }
      if (enemy.trial) this._updateTrial(0);
    }
    if (ev === 'bossDefeat') {
      this._checkQuestStep('boss', data.boss.defId);
    }
    if (ev === 'parry') this.quests.stats.parries++;
    if (ev === 'playerHit') this.quests.stats.dmgDealt += data.dmg || 0;
    if (ev === 'playerHurt') this.quests.stats.dmgTaken += data.dmg || 0;
    if (ev === 'region') {
      const reg = data.region;
      for (const sq of SIDE_QUESTS) {
        const st = this.quests.side[sq.id];
        if (st?.active && !st.done) {
          const step = sq.steps[st.step];
          if (step?.type === 'region' && step.target === reg.id) this._checkSideStep(sq.id, 'region', reg.id);
        }
      }
    }
    if (ev === 'collect') {
      const kind = data.kind;
      if (kind === 'scroll') {
        const n = this._countCollect('scroll');
        this._checkQuestStep('collect', 'scroll', n);
        this._checkSideStep('sq_scrolls', 'collect', 'scroll', n);
      }
    }
    if (ev === 'levelup') this._autosave();
  }
  _countCollect(kind) {
    let n = 0;
    for (const it of this.world.interactables) {
      if (it.disabled && (it.collectible === kind || it.item === kind)) n++;
      if (it.type === 'cat' && kind === 'mochi' && this.quests.flags['cat_' + it.id]) n++;
    }
    return n;
  }

  _completeSideStep(sqId) {
    // force-complete remaining steps (used when progress happened off-script)
    const st = this.quests.side[sqId];
    if (!st) return;
    const sq = SIDE_QUESTS.find(s => s.id === sqId);
    st.step = sq.steps.length;
    st.done = true;
    const r = sq.reward || {};
    if (r.xp) this.player.addXp(r.xp);
    if (r.gold) this.player.addGold(r.gold);
    for (const it of (r.items || [])) this.player.acquireItem(it, 1);
    if (r.skillPoints) this.player.skillPoints += r.skillPoints;
    this.player.recalcStats();
    this.audio.sfx('questComplete');
    this.ui.toast(`Quest Complete — ${sq.title}`, 'The journal records your deed.', 'ach', 5000);
    this.ui.updateQuestTracker();
  }

  // ================= dialogue hooks =================
  dialogueCtx() {
    const q = this.quests;
    const ch = CHAPTERS[q.chapter];
    return {
      chapter: q.chapter,
      step: ch?.steps[q.step]?.id || null,
      flags: q.flags,
      talked: q.talked,
      sideActive: id => !!q.side[id]?.active && !q.side[id]?.done,
      sideStep: id => {
        const st = q.side[id];
        if (!st?.active) return null;
        const sq = SIDE_QUESTS.find(s => s.id === id);
        return st.done ? 'done' : sq?.steps[st.step]?.id;
      },
    };
  }

  onDialogueEnd(npcId) {
    const q = this.quests;
    switch (npcId) {
      case 'elder': {
        const ctx = this.dialogueCtx();
        if (ctx.chapter === 2 && ctx.step === 'c2s4' && this.player.countItem('tear_of_moon') > 0) {
          this.player.consumeItem('tear_of_moon');
          this._checkQuestStep('talk', 'elder');
        } else if (ctx.chapter === 0 && ctx.step === 'c0s1') {
          this._checkQuestStep('talk', 'elder');
        }
        break;
      }
      case 'genzo': {
        const ctx = this.dialogueCtx();
        if (ctx.chapter === 0 && ctx.step === 'c0s2') {
          // after raiders: give blade + sake
          this.player.acquireItem('healing_sake', 2);
          this.player.acquireWeapon('crane_katana');
          this.ui.toast('Received', "Crane's Wing Katana · Healing Sake ×2", 'loot', 3500);
        }
        if (ctx.chapter === 0 && ctx.step === 'c0s3') {
          this._checkQuestStep('talk', 'genzo');
          // spawn road raiders
          this._spawnRoadRaiders();
        }
        if (ctx.chapter === 3 && ctx.step === 'c3s5' && q.flags.embersteel && !q.flags.reforged) {
          q.flags.reforged = true;
          this.player.consumeItem('embersteel');
          this.player.acquireWeapon('ashen_phoenix');
          this.player.equipWeapon('ashen_phoenix');
          this.ui.toast('Reforged', 'Ashen Phoenix — your blade, reborn in ember-steel', 'ach', 6000);
          this.audio.sfx('levelup');
          this.fx.spawnBurst(this.player.center.clone(), { count: 50, color: 0xff8844, speed: 6, size: .35, life: 1.4, glow: true, grav: -1 });
          this._checkQuestStep('talk', 'genzo');
        }
        if (!q.flags.reforged || npcId !== 'genzo') {
          // open forge after dialogue (unless mid-reforge drama)
          if (!(ctx.chapter === 3 && ctx.step === 'c3s5' && q.flags.embersteel)) {
            setTimeout(() => this.ui.openShop('forge'), 300);
          }
        }
        break;
      }
      case 'akemi': {
        const ctx = this.dialogueCtx();
        if (!q.side['sq_crates']) q.side['sq_crates'] = { active: false, step: 0, done: false };
        if (!q.side['sq_crates'].active && !q.side['sq_crates'].done) {
          q.side['sq_crates'].active = true;
          this.ui.toast('Side Quest — The Merchant\'s Crate', 'Recover the crate from the bamboo raiders.', 'quest', 4500);
        }
        if (ctx.sideStep('sq_crates') === 'sqc4') {
          this._checkSideStep('sq_crates', 'talk', 'akemi');
        }
        setTimeout(() => this.ui.openShop('merchant', { title: "Akemi's Wares — 明美の行商人" }), 300);
        break;
      }
      case 'kitsune_spirit': {
        const ctx = this.dialogueCtx();
        if (ctx.chapter === 1 && ctx.step === 'c1s2') this._checkQuestStep('talk', 'kitsune_spirit');
        if (ctx.chapter === 1 && ctx.step === 'c1s8') this._checkQuestStep('talk', 'kitsune_spirit');
        break;
      }
      case 'hunter_chief': {
        const ctx = this.dialogueCtx();
        if (ctx.chapter >= 3 && ctx.step === 'c3s4' && q.flags.hunterFreed && !q.flags.embersteelGiven) {
          q.flags.embersteelGiven = true;
          this.player.acquireItem('embersteel', 1);
          this.ui.toast('Received', 'Ember-Steel Ingot — warm as a heartbeat', 'loot', 4000);
          this.audio.sfx('gold');
          this._checkQuestStep('talk', 'hunter_chief');
        }
        break;
      }
      case 'gravedigger': {
        if (!this.quests.side['sq_lanterns']) {
          this.quests.side['sq_lanterns'] = { active: true, step: 0, done: false };
          this.ui.toast('Side Quest — Lanterns of the Departed', 'Light all eight grave lanterns below the shrine.', 'quest', 4500);
          this.ui.updateQuestTracker();
        }
        break;
      }
      case 'child': {
        if (!this.quests.side['sq_cat']) {
          this.quests.side['sq_cat'] = { active: true, step: 0, done: false };
          this.ui.toast('Side Quest — The Cat of Hinomura', 'Find Mochi in three strange places.', 'quest', 4500);
          this.ui.updateQuestTracker();
        }
        break;
      }
    }
    this.ui.updateQuestTracker();
  }
  onDialogueClose() { /* hook for future */ }

  _spawnRoadRaiders() {
    const spots = [[-60, 100], [-85, 82], [-105, 62], [-122, 46]];
    for (const [x, z] of spots) {
      const e = new Enemy(this, 'raider', x, z, { r: 10, tag: 'road' });
      this.enemies.push(e);
      const s = { spawnId: 'road' + x, spawned: true };
      this.spawnTable.push(s);
    }
    this.ui.subtitle('', 'Stragglers from the raiding party block the north road.', 3.5);
  }

  // ================= ending =================
  _endingChoice() {
    this.ui.startCustom({
      name: 'The Black Sun', portrait: '暗', jp: '黒日',
      lines: [
        'Kagemori\'s throne splits light from shadow. The Heart of Yami beats once — twice — and the whole empire holds its breath, waiting for the nameless blade to decide.',
        'The Mirror shards in your pack hum. The Oni Seal is warm. Three hundred years of stolen future press on this single moment.',
      ],
      choices: [
        { text: 'SEAL the Black Sun — give the stolen future back to the land', do: () => this._showEnding('seal') },
        { text: 'CLAIM its power — an empire reborn under one blade', do: () => this._showEnding('claim') },
      ],
      onChoice: (i, c) => { c.do(); this.ui._endDialogue(); },
    });
  }
  _showEnding(kind) {
    const q = this.quests;
    // finish final chapter
    if (q.chapter === CHAPTERS.length - 1) { q.step = CHAPTERS[q.chapter].steps.length; this._completeChapter(CHAPTERS[q.chapter]); }
    this.setState('ending');
    this.cinematic = { type: 'ending', t: 0 };
    this.audio.music('victory');
    const el = document.getElementById('screen-ending');
    document.getElementById('ending-jp').textContent = kind === 'seal' ? '封印' : '戴冠';
    document.getElementById('ending-title').textContent = kind === 'seal' ? 'THE DAWN RESTORED' : 'THE BLACK SUN CROWNED';
    document.getElementById('ending-text').textContent = kind === 'seal'
      ? 'You drive the shards into the Heart of Yami and speak the name the Mirror kept: not conqueror, not god — just a man who sat too long.\n\nThe Black Sun gutters like a candle in a cathedral door. Across the empire, snow lets fall as snow. The bamboo remembers how to sing. The shrine stops weeping — and for the first time in three hundred years, the dead of Hinomura are buried in peace.\n\nThey will tell stories of you, nameless one. You will let them, and walk on on down the road, the Ashen Phoenix on your hip, the morning at your back.\n\nThe empire is forgotten again. This time, kindly.'
      : 'You close your fist around the Heart of Yami, and it closes around you.\n\nPower beyond counting settles into your bones like debt. The castle rebuilds itself around you, stone by stone, out of memory. Somewhere, a shrine stops weeping — and a fox spirit turns its back on you.\n\nThe land will flourish, they say, under a strong hand. The nights will be short. The dead will not rest, but neither will you.\n\nOn the throne of ash, a new shadow sits. It has your name now. It will forget it slowly, over centuries, the way Kagemori did.\n\nThe cycle is patient. So are you.';
    document.getElementById('ending-stats').innerHTML = `
      <div><b>${Math.floor(q.stats.playtime / 60)}m</b>Time Played</div>
      <div><b>${q.stats.kills}</b>Foes Felled</div>
      <div><b>${this.bossesDefeated.length}</b>Bosses</div>
      <div><b>${q.lore.length}/8</b>Memories</div>
      <div><b>${q.achv.length}/${ACHIEVEMENTS.length}</b>Achievements</div>
      <div><b>${this.player.level}</b>Level</div>`;
    el.classList.remove('hidden');
    this.ui.screenStack.push('ending');
    this.input.exitLock();
    document.getElementById('hud').classList.add('hidden');
  }
  endingContinue() {
    document.getElementById('screen-ending').classList.add('hidden');
    const i = this.ui.screenStack.indexOf('ending');
    if (i >= 0) this.ui.screenStack.splice(i, 1);
    this.cinematic = null;
    this.setState('playing');
    document.getElementById('hud').classList.remove('hidden');
    this.audio.music(this.region?.music || 'explore');
    this.ui.toast('Free Roam', 'The empire is yours to wander. Every secret remains.', 'loot', 5000);
  }

  // ================= save/load =================
  _saveGame() {
    if (!this.player || !this.quests) return false;
    const data = {
      version: 1,
      player: this.player.serialize(),
      quests: this.quests,
      openedChests: this.openedChests,
      bossesDefeated: this.bossesDefeated,
      discoveredRegions: this.discoveredRegions,
      discoveredShrines: this.discoveredShrines,
      lastShrine: this.lastShrine,
      timeOfDay: this.weather.timeOfDay,
      playtime: this.playtime,
    };
    return saveGame('auto', data);
  }
  _autosave() {
    if (this._saveHintT > 25) { this._saveHintT = 0; this._saveGame(); }
  }
  saveGame(slot) {
    const ok = this._saveGame();
    this.ui.toast(ok ? 'Journey Saved' : 'Save Failed', ok ? 'The spirits remember.' : 'The ink would not dry.', ok ? 'loot' : 'quest');
  }
  loadGame() { this.continueGame(); }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.setState('paused');
    this.input.exitLock();
    const s = this.quests.stats;
    document.getElementById('pause-stats').innerHTML =
      `${this.player.name} · Level ${this.player.level} · ◈${this.player.gold}<br>` +
      `Chapter ${roman(this.quests.chapter + 1)} — ${CHAPTERS[Math.min(this.quests.chapter, CHAPTERS.length - 1)].title}<br>` +
      `${s.kills} foes felled · ${Math.floor(s.playtime / 60)} min played`;
    this.ui.showScreen('pause');
  }
  resumeGame() {
    this.ui.hideAllScreens();
    this.setState('playing');
    this.input.requestLock();
  }
  quitToMenu() {
    this._saveGame();
    this.ui.hideAllScreens();
    document.getElementById('hud').classList.add('hidden');
    document.getElementById('screen-death').classList.add('hidden');
    this._clearPlayer();
    this.setState('menu');
    this.cinematic = null;
    this.bossFight = null;
    this._boss = null;
    this.ui.hideBossBar();
    this.weather.timeOfDay = .74;
    this.audio.music('menu');
    this.ui.showScreen('menu');
    document.getElementById('btn-continue').disabled = !this.hasSave;
  }

  requestFastTravel(shrineId) {
    const s = this.world.shrines.find(x => x.id === shrineId);
    if (!s || !this.discoveredShrines.includes(shrineId)) return;
    this.ui.fade(true);
    this.audio.sfx('portal');
    setTimeout(() => {
      const p = this.player;
      p.pos.set(s.x, this.world.groundAt(s.x, s.z), s.z + 2);
      p.vel.set(0, 0, 0);
      this.camPos.set(s.x + 5, p.pos.y + 4, s.z + 6);
      this._updateRegion(true);
      this.ui.fade(false);
      this.ui.toast('Fast Traveled', s.name, 'loot', 2000);
    }, 700);
  }

  applySettings(s) {
    Object.assign(this.settings, s);
    this.audio.setVolumes(this.settings);
    this.input.sensitivity = this.settings.sensitivity;
    this.input.invertY = this.settings.invertY;
    this.fx.settings.showDamage = this.settings.showDamage;
    this.fx.settings.shakeScale = this.settings.shake;
    this.weather.setQuality(this.settings.quality);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.settings.quality === 'low' ? 1 : this.settings.quality === 'medium' ? 1.5 : 2));
    this.renderer.shadowMap.enabled = this.settings.quality !== 'low';
  }

  achv(id) {
    if (this.quests.achv.includes(id)) return;
    const a = ACHIEVEMENTS.find(x => x.id === id);
    if (!a) return;
    this.quests.achv.push(id);
    this.ui.toast(`${a.icon} ${a.name}`, a.desc, 'ach', 5000);
  }

  _showHint(html, dur = 4000) { this.ui.hint(html, dur); }
  throwKunai() { this.player?.throwKunai(); }

  _updateCombatMusic() {
    if (this.bossFight && this.enemies.find(e => e === this.bossFight?.boss && e.alive)) {
      this.audio.music('boss');
      this.inCombat = true;
      return;
    }
    const p = this.player;
    let combat = p.isInCombat;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = dist2D(e.pos.x, e.pos.z, p.pos.x, p.pos.z);
      if (d < 34 && (e.state === 'chase' || e.state === 'strafe' || e.attack)) { combat = true; break; }
    }
    this.inCombat = combat;
    if (combat) this.audio.music('combat');
    else if (!this.bossFight) {
      const want = this.region?.id === 'village' ? 'village' : (this.region?.music || 'explore');
      this.audio.music(want);
    }
  }
}

function roman(n) {
  const R = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = ''; for (const [v, r] of R) while (n >= v) { s += r; n -= v; } return s;
}
function RARITY_LINE(r) {
  return { common: 'Common find', uncommon: 'An uncommon prize', rare: 'A rare treasure!', legendary: '★ LEGENDARY ★' }[r] || '';
}