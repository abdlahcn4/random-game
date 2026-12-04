// ============================================================
// ui.js — every screen: HUD, menus, inventory, skills, journal,
// map, shop/forge, dialogue, creation (with 2D sprite preview), death,
// endings, settings, toasts, subtitles, boss bar.
// ============================================================
import { bakePlayer } from './sprites.js';
import { SpriteActor } from './actor.js';
import { ITEMS, WEAPONS, RARITY_COLOR, RARITY_NAME, upgradeCost, weaponDamage, armorDef } from './data/items.js';
import { SKILLS, BRANCHES, SKILL_MAP, ARTS } from './data/skills.js';
import { CHAPTERS, SIDE_QUESTS, LORE_SHARDS, ACHIEVEMENTS, NPC_DEFS, DIALOGUE, TIPS } from './data/quests.js';
import { BOSSES } from './data/bestiary.js';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './save.js';
import { clamp, rand, choice, romanize } from './util.js';

const $ = id => document.getElementById(id);
const WEAPON_ICONS = { katana: '刀', dual: '双', spear: '槍', odachi: '大', club: '棍', fists: '手' };

export class UI {
  constructor(game) {
    this.game = game;
    this.settings = loadSettings();
    this.screenStack = [];
    this.dialogueOpen = false;
    this._dlg = null;
    this._twTimer = null;
    this._hpGhost = 1;
    this._boss = null;
    this._hintT = null;
    this.mapCache = null;
    this._preview = null;
    this._loadTips = TIPS;
    this.bindStatic();
    this.buildSettings();
    this.buildControls();
    this.buildCreation();
    this.updateHud();
  }

  // ================= screen stack =================
  showScreen(name) {
    const el = $('screen-' + name);
    if (!el) return;
    el.classList.remove('hidden');
    if (!this.screenStack.includes(name)) this.screenStack.push(name);
    this.game.onScreenChange(name, true);
    this.game.audio.sfx('uiClick');
  }
  hideScreen(name) {
    const el = $('screen-' + name);
    if (el) el.classList.add('hidden');
    const i = this.screenStack.indexOf(name);
    if (i >= 0) this.screenStack.splice(i, 1);
    this.game.onScreenChange(name, false);
    this.game.audio.sfx('uiBack');
  }
  hideAllScreens() {
    for (const n of [...this.screenStack]) this.hideScreen(n);
    $('dialogue').classList.add('hidden');
    this.dialogueOpen = false;
  }
  get isOpen() { return this.screenStack.length > 0 || this.dialogueOpen; }
  closeTop() {
    if (this.dialogueOpen) { this._endDialogue(); return; }
    const top = this.screenStack[this.screenStack.length - 1];
    if (top === 'menu' || top === 'death' || top === 'ending' || top === 'loading' || top === 'confirm') return;
    if (top === 'inventory') this.hideScreen('inventory');
    else if (top === 'skills') this.hideScreen('skills');
    else if (top === 'journal') this.hideScreen('journal');
    else if (top === 'map') this.hideScreen('map');
    else if (top === 'shop') this.hideScreen('shop');
    else if (top === 'settings' || top === 'controls' || top === 'credits') {
      this.hideScreen(top);
      const back = this._settingsBack || 'menu';
      this._settingsBack = null;
      if (back !== 'menu' || !this.game.inGame) this.showScreen(back);
    }
    else if (top === 'create') { this.hideScreen('create'); }
    else if (top === 'pause') this.game.resumeGame();
  }

  // ================= static bindings =================
  bindStatic() {
    const g = this.game;
    $('btn-new').onclick = () => {
      if (g.hasSave) this.confirm('Begin Anew?', 'A saved journey exists. Starting a new game will overwrite your latest save when you next rest at a shrine. Continue regardless?', () => this.openCreation());
      else this.openCreation();
    };
    $('btn-continue').onclick = () => g.continueGame();
    $('btn-settings-menu').onclick = () => { this._settingsBack = 'menu'; this.showScreen('menu'); this.hideScreen('menu'); this.showScreen('settings'); };
    $('btn-controls-menu').onclick = () => { this._settingsBack = 'menu'; this.hideScreen('menu'); this.showScreen('controls'); };
    $('btn-credits-menu').onclick = () => { this._settingsBack = 'menu'; this.hideScreen('menu'); this.showScreen('credits'); };
    $('btn-resume').onclick = () => g.resumeGame();
    $('btn-save-game').onclick = () => { g.saveGame('auto'); this.toast('Journey Saved', 'The spirits remember you.', 'loot'); };
    $('btn-load-game').onclick = () => g.continueGame();
    $('btn-settings-pause').onclick = () => { this._settingsBack = 'pause'; this.showScreen('pause'); this.hideScreen('pause'); this.showScreen('settings'); };
    $('btn-controls-pause').onclick = () => { this._settingsBack = 'pause'; this.hideScreen('pause'); this.showScreen('controls'); };
    $('btn-quit-menu').onclick = () => { g.confirm?.('Quit to Menu?', 'Unsaved progress since your last shrine will be lost.', () => g.quitToMenu()); };
    $('btn-settings-back').onclick = () => { const back = this._settingsBack || 'menu'; this._settingsBack = null; this.hideScreen('settings'); this.showScreen(back); saveSettings(this.settings); };
    $('btn-controls-back').onclick = () => { const back = this._settingsBack || 'menu'; this._settingsBack = null; this.hideScreen('controls'); this.showScreen(back); };
    $('btn-credits-back').onclick = () => { const back = this._settingsBack || 'menu'; this._settingsBack = null; this.hideScreen('credits'); this.showScreen(back); };
    $('btn-create-back').onclick = () => { this.hideScreen('create'); this.showScreen('menu'); };
    $('btn-create-start').onclick = () => this._startCreation();
    $('btn-inv-close').onclick = () => this.hideScreen('inventory');
    $('btn-skills-close').onclick = () => this.hideScreen('skills');
    $('btn-journal-close').onclick = () => this.hideScreen('journal');
    $('btn-map-close').onclick = () => this.hideScreen('map');
    $('btn-shop-close').onclick = () => this.hideScreen('shop');
    $('btn-respawn').onclick = () => g.respawn();
    $('btn-ending-continue').onclick = () => g.endingContinue();
    $('btn-ending-menu').onclick = () => g.quitToMenu();
    $('btn-confirm-no').onclick = () => { this._confirmCb = null; this.hideScreen('confirm'); };
    $('btn-confirm-yes').onclick = () => { const cb = this._confirmCb; this._confirmCb = null; this.hideScreen('confirm'); cb?.(); };
    // dialogue click-to-advance
    $('dialogue').onclick = () => this._dlgAdvance();
    // journal tabs
    for (const t of document.querySelectorAll('#journal-tabs .tab')) {
      t.onclick = () => {
        for (const o of document.querySelectorAll('#journal-tabs .tab')) o.classList.remove('active');
        t.classList.add('active');
        this.renderJournal(t.dataset.tab);
      };
    }
    for (const t of document.querySelectorAll('#shop-tabs .tab')) {
      t.onclick = () => {
        for (const o of document.querySelectorAll('#shop-tabs .tab')) o.classList.remove('active');
        t.classList.add('active');
        this.renderShop(t.dataset.tab);
      };
    }
    // map interactions
    const mc = $('map-canvas');
    mc.addEventListener('mousemove', e => this._mapHover(e));
    mc.addEventListener('click', e => this._mapClick(e));
    // menu hover sounds
    for (const b of document.querySelectorAll('.menu-btn, .btn')) {
      b.addEventListener('mouseenter', () => this.game.audio.sfx('uiHover', { vol: .4 }));
    }
  }

  confirm(title, text, cb) {
    $('confirm-title').textContent = title;
    $('confirm-text').textContent = text;
    this._confirmCb = cb;
    this.showScreen('confirm');
  }

  // ================= settings =================
  buildSettings() {
    const body = $('settings-body');
    const S = this.settings;
    const rows = [];
    const range = (key, label, min, max, step, fmt) => `
      <div class="set-row"><label>${label}</label><input type="range" data-set="${key}" min="${min}" max="${max}" step="${step}" value="${S[key]}"><span class="set-val" id="val-${key}">${fmt ? fmt(S[key]) : S[key]}</span></div>`;
    const toggle = (key, label) => `
      <div class="set-row"><label>${label}</label><input type="checkbox" data-set="${key}" ${S[key] ? 'checked' : ''}><span class="set-val"></span></div>`;
    const select = (key, label, opts) => `
      <div class="set-row"><label>${label}</label><select data-set="${key}">${opts.map(([v, l]) => `<option value="${v}" ${S[key] === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
    body.innerHTML =
      '<div class="ctrl-head" style="grid-column:auto">Audio</div>' +
      range('master', 'Master Volume', 0, 1, .05, v => Math.round(v * 100) + '%') +
      range('music', 'Music', 0, 1, .05, v => Math.round(v * 100) + '%') +
      range('sfx', 'Effects', 0, 1, .05, v => Math.round(v * 100) + '%') +
      '<div class="ctrl-head" style="grid-column:auto">Gameplay</div>' +
      range('sensitivity', 'Camera Sensitivity', .2, 2.5, .1, v => v.toFixed(1)) +
      toggle('invertY', 'Invert Y Axis') +
      select('difficulty', 'Difficulty', [['story', 'Story — for the tale'], ['normal', 'Normal — the intended path'], ['nightmare', 'Nightmare — the empire remembers']]) +
      '<div class="ctrl-head" style="grid-column:auto">Visuals</div>' +
      select('quality', 'Quality', [['low', 'Low — swift as wind'], ['medium', 'Medium'], ['high', 'High — cinematic']]) +
      toggle('showDamage', 'Damage Numbers') +
      toggle('subtitles', 'Dialogue Subtitles') +
      toggle('showFps', 'Show FPS') +
      range('shake', 'Camera Shake', 0, 1.5, .1, v => v.toFixed(1));
    body.querySelectorAll('[data-set]').forEach(el => {
      const key = el.dataset.set;
      const handler = () => {
        let v;
        if (el.type === 'checkbox') v = el.checked;
        else if (el.type === 'range') v = parseFloat(el.value);
        else v = el.value;
        S[key] = v;
        const valEl = $('val-' + key);
        if (valEl) valEl.textContent = key === 'sensitivity' ? v.toFixed(1) : key === 'shake' ? v.toFixed(1) : Math.round(v * 100) + '%';
        saveSettings(S);
        this.game.applySettings(S);
      };
      el.addEventListener(el.type === 'range' ? 'input' : 'change', handler);
    });
  }

  buildControls() {
    $('controls-body').innerHTML = `
      <div class="ctrl-head">Movement</div>
      <div class="ctrl-row"><span>Move</span><span>W A S D</span></div>
      <div class="ctrl-row"><span>Camera</span><span>Mouse / Arrow Keys</span></div>
      <div class="ctrl-row"><span>Sprint</span><span>Shift (hold)</span></div>
      <div class="ctrl-row"><span>Jump</span><span>Space</span></div>
      <div class="ctrl-row"><span>Dodge Roll (i-frames)</span><span>F</span></div>
      <div class="ctrl-head">Combat</div>
      <div class="ctrl-row"><span>Light Attack (combo)</span><span>Left Mouse</span></div>
      <div class="ctrl-row"><span>Heavy Attack (guard break)</span><span>Right Mouse</span></div>
      <div class="ctrl-row"><span>Block / Parry</span><span>Q (hold) — tap as blow lands to parry</span></div>
      <div class="ctrl-row"><span>Riposte</span><span>Heavy attack right after a parry</span></div>
      <div class="ctrl-row"><span>Finisher</span><span>Heavy on a staggered, weakened foe</span></div>
      <div class="ctrl-row"><span>Lock On</span><span>V</span></div>
      <div class="ctrl-row"><span>Quick Heal</span><span>R</span></div>
      <div class="ctrl-head">Techniques</div>
      <div class="ctrl-row"><span>Technique X / C</span><span>X / C (unlock in Techniques)</span></div>
      <div class="ctrl-row"><span>Switch Weapon</span><span>1 – 4</span></div>
      <div class="ctrl-head">World</div>
      <div class="ctrl-row"><span>Interact / Talk / Open</span><span>E</span></div>
      <div class="ctrl-row"><span>Inventory</span><span>I</span></div>
      <div class="ctrl-row"><span>Techniques Tree</span><span>K</span></div>
      <div class="ctrl-row"><span>Journal</span><span>J</span></div>
      <div class="ctrl-row"><span>Map &amp; Fast Travel</span><span>TAB</span></div>
      <div class="ctrl-row"><span>Pause</span><span>ESC</span></div>
      <div class="ctrl-head">Tips of the Blade</div>
      <div class="ctrl-row" style="border:none"><span style="font-style:italic;color:var(--paper2)">Parries build Spirit faster than anything else. A tired samurai is a dead samurai. Roll <i>through</i> attacks, not away.</span><span></span></div>
    `;
  }

  // ================= character creation =================
  buildCreation() {
    const opts = {
      gender: [['male', 'He / Him'], ['female', 'She / Her']],
      hair: [['topknot', 'Topknot'], ['ponytail', 'Ponytail'], ['long', 'Long'], ['bald', 'Shaven']],
      face: [['none', 'Unmarked'], ['scar', 'Old Scar'], ['mask', 'Kitsune Mask']],
      armor: [[0x2c3a4a, 'Indigo'], [0x5a1810, 'Crimson'], [0x33403a, 'Pine'], [0x4a4038, 'Earth'], [0x1a1a22, 'Night'], [0x6a5a3a, 'Bronze']],
      cloak: [[0x5a1810, 'Red'], [0x24201c, 'Black'], [0x3a4a5a, 'Storm'], [0x6a5236, 'Hide'], [0x7a2a3a, 'Wine'], [0x40483a, 'Moss']],
    };
    this.creation = { gender: 'male', hairStyle: 'topknot', face: 'scar', armorColor: 0x2c3a4a, cloakColor: 0x5a1810, name: 'Kael', origin: 'swordsmith' };
    const mkRow = (elId, list, key, isColor) => {
      const el = $(elId);
      el.innerHTML = '';
      for (const [v, label] of list) {
        const b = document.createElement('button');
        b.className = 'opt-btn' + (this.creation[key] === v ? ' sel' : '');
        if (isColor) { b.style.background = '#' + v.toString(16).padStart(6, '0'); b.style.width = '34px'; b.style.height = '24px'; b.title = label; }
        else b.textContent = label;
        b.onclick = () => {
          this.creation[key] = v;
          for (const o of el.children) o.classList.remove('sel');
          b.classList.add('sel');
          this.game.audio.sfx('uiClick');
          this._updatePreview();
        };
        el.appendChild(b);
      }
    };
    mkRow('create-gender', opts.gender, 'gender');
    mkRow('create-hair', opts.hair, 'hairStyle');
    mkRow('create-face', opts.face, 'face');
    mkRow('create-armor', opts.armor, 'armorColor', true);
    mkRow('create-cloak', opts.cloak, 'cloakColor', true);
    $('create-name').addEventListener('input', e => this.creation.name = e.target.value || 'Ronin');
    $('create-origin').addEventListener('change', e => this.creation.origin = e.target.value);
  }
  openCreation() {
    this.hideAllScreens();
    this.showScreen('create');
    this._initPreview();
  }
  _initPreview() {
    const holder = $('create-portrait');
    holder.innerHTML = '';
    if (!this._preview) {
      const cv = document.createElement('canvas');
      cv.width = 220 * (window.devicePixelRatio || 1);
      cv.height = 380 * (window.devicePixelRatio || 1);
      cv.style.width = '220px'; cv.style.height = '380px';
      holder.appendChild(cv);
      const ctx = cv.getContext('2d');
      this._preview = { cv, ctx, actor: null, t: 0 };
    }
    this._updatePreview();
    if (!this._previewLoop) {
      this._previewLoop = setInterval(() => {
        if (!this._preview || this.screenStack[this.screenStack.length - 1] !== 'create') return;
        const p = this._preview;
        p.t += .016;
        if (p.actor) {
          const a = p.actor;
          a.root.rotation.y = Math.sin(p.t * .5) * .7;
          a.move.speed = 0;
          a.update(.016, p.t);
          this._drawPreview();
        }
      }, 16);
    }
  }
  _drawPreview() {
    const p = this._preview;
    if (!p || !p.actor) return;
    const { ctx, cv } = p;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.scale(dpr, dpr);
    // soft backdrop
    const g = ctx.createRadialGradient(110, 190, 20, 110, 190, 190);
    g.addColorStop(0, 'rgba(60,50,40,.55)');
    g.addColorStop(1, 'rgba(10,8,6,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 220, 380);
    p.actor.drawTo(ctx, 110, 330, 9.5, p.actor.yaw);
  }
  _updatePreview() {
    const p = this._preview;
    if (!p) return;
    const c = this.creation;
    const pal = {
      skin: 0xc99a6a, hair: 0x181210, hairStyle: c.hairStyle === 'bald' ? 'bald' : c.hairStyle,
      face: c.face, armor: c.armorColor, trim: 0xc8321e, cloth: c.armorColor, cloak: c.cloakColor,
      scarf: c.cloakColor, helmet: 'kasa', kasaColor: 0x8a7248, kimonoSleeves: true,
    };
    const set = bakePlayer('ronin', pal, c.gender === 'female' ? .95 : 1.02);
    const actor = new SpriteActor(set, 0, 0, { yaw: 0 });
    actor.setWeapon({ type: 'katana' }, 'R');
    p.actor = actor;
    this._drawPreview();
  }
  _startCreation() {
    const c = this.creation;
    const name = ($('create-name').value || 'Ronin').slice(0, 16);
    const origin = $('create-origin').value;
    this.hideAllScreens();
    this.game.startNewGame({ ...c, name, origin });
  }

  // ================= HUD =================
  updateHud() {
    const p = this.game.player;
    if (!p) return;
    const hpF = clamp(p.hp / p.maxHp, 0, 1);
    $('hp-fill').style.transform = `scaleX(${hpF})`;
    $('hp-label').textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    $('st-fill').style.transform = `scaleX(${clamp(p.stamina / p.maxStamina, 0, 1)})`;
    $('sp-fill').style.transform = `scaleX(${clamp(p.spirit / 100, 0, 1)})`;
    $('xp-fill').style.transform = `scaleX(${clamp(p.xp / p.xpNext, 0, 1)})`;
    $('xp-label').textContent = `XP ${p.xp}/${p.xpNext}`;
    $('gold-hud').textContent = p.gold;
    $('player-name-hud').textContent = p.name;
    $('player-level').textContent = 'Lv ' + p.level;
    $('vignette').style.opacity = p.hp / p.maxHp < .3 ? String(.4 + (1 - p.hp / p.maxHp)) : '0';
    this.updateAbilityRow();
    this.updateWeaponRow();
  }
  updateAbilityRow() {
    const p = this.game.player;
    if (!p) return;
    for (const slot of ['X', 'C']) {
      const artId = p.arts[slot];
      const icon = $('ability-' + slot.toLowerCase() + '-icon');
      const cd = $('ability-' + slot.toLowerCase() + '-cd');
      const wrap = $('ability-' + slot.toLowerCase());
      if (!artId) { icon.textContent = '·'; wrap.classList.remove('ready'); cd.style.transform = 'scaleY(0)'; continue; }
      const art = ARTS[artId];
      icon.textContent = art.icon;
      wrap.title = art.name + ' — ' + art.desc;
      const frac = p.artCooldowns[slot] / art.cooldown;
      cd.style.transform = `scaleY(${clamp(frac, 0, 1)})`;
      wrap.classList.toggle('ready', frac <= 0 && p.spirit >= art.spiritCost);
    }
  }
  updateWeaponRow() {
    const p = this.game.player;
    if (!p) return;
    const row = $('weapon-row');
    row.innerHTML = '';
    p.quickSlots.forEach((id, i) => {
      if (!id) return;
      const w = ITEMS[id];
      if (!w) return;
      const el = document.createElement('div');
      el.className = 'wslot' + (p.equipment.weapon === id ? ' active' : '');
      el.innerHTML = `<span>${WEAPON_ICONS[w.type] || '刀'}</span><span class="wn">${i + 1}</span>`;
      el.title = w.name;
      row.appendChild(el);
    });
  }
  setInteract(text) {
    const el = $('interact-prompt');
    if (!text) { el.classList.add('hidden'); return; }
    $('interact-text').textContent = text;
    el.classList.remove('hidden');
  }
  toast(title, body, cls = '', dur = 4200) {
    const el = document.createElement('div');
    el.className = 'toast ' + cls;
    el.innerHTML = `<div class="t-title">${title}</div>${body ? `<div class="t-body">${body}</div>` : ''}`;
    $('toast-stack').appendChild(el);
    setTimeout(() => el.remove(), dur + 200);
    if (cls === 'ach') this.game.audio.sfx('achievement');
    else if (cls === 'quest') this.game.audio.sfx('questUpdate');
  }
  hint(text, dur = 2600) {
    const el = $('hint-box');
    el.innerHTML = text;
    el.classList.remove('hidden');
    clearTimeout(this._hintT);
    this._hintT = setTimeout(() => el.classList.add('hidden'), dur);
  }
  subtitle(name, text, dur = 3) {
    if (!this.settings.subtitles && !name) return;
    const box = $('subtitle-box');
    $('subtitle-name').textContent = name ? name + ':' : '';
    $('subtitle-text').textContent = text;
    box.classList.remove('hidden');
    clearTimeout(this._subT);
    this._subT = setTimeout(() => box.classList.add('hidden'), dur * 1000);
  }
  damageFlash() {
    const el = $('damage-flash');
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }
  levelUpFlare(level) {
    const old = $('levelup'); if (old) old.remove();
    const el = document.createElement('div');
    el.id = 'levelup';
    el.innerHTML = `<div class="lu-jp">昇進</div><div class="lu-sub">LEVEL ${level} — the blade grows heavier in a good way</div>`;
    $('app').appendChild(el);
    setTimeout(() => el.remove(), 2700);
  }
  regionCard(region) {
    $('region-card-jp').textContent = region.jp || '';
    $('region-card-name').textContent = region.name || '';
    $('region-card-sub').textContent = region.sub || '';
    const el = $('region-card');
    el.classList.remove('hidden');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    clearTimeout(this._regionT);
    this._regionT = setTimeout(() => el.classList.add('hidden'), 4100);
  }
  // boss bar
  showBossBar(enemy) {
    this._boss = enemy;
    $('boss-bar').classList.remove('hidden');
    $('boss-name').textContent = enemy.def.name;
    $('boss-title').textContent = enemy.def.title || '';
    this.updateBossBar(enemy);
  }
  updateBossBar(enemy) {
    if (!enemy) enemy = this._boss;
    if (!enemy) return;
    $('boss-fill').style.transform = `scaleX(${clamp(enemy.hp / enemy.maxHp, 0, 1)})`;
    const phases = enemy.def.phases;
    if (phases && phases.length > 1) $('boss-phase').textContent = `Phase ${romanize(enemy.phaseIdx + 1)} of ${romanize(phases.length)}`;
  }
  hideBossBar() { this._boss = null; $('boss-bar').classList.add('hidden'); }

  // ================= quest tracker =================
  updateQuestTracker() {
    const q = this.game.quests;
    const el = $('quest-tracker');
    el.innerHTML = '';
    if (!q) return;
    const actives = this.game.getActiveQuests().slice(0, 2);
    for (const a of actives) {
      const d = document.createElement('div');
      d.className = 'qt-quest';
      const step = this.game.getCurrentStep(a);
      const prog = this.game.getStepProgress(a);
      d.innerHTML = `<div class="qt-title">${a.title}</div><div class="qt-obj">${step ? step.text : 'Complete'}</div>${prog ? `<div class="qt-prog">${prog}</div>` : ''}`;
      el.appendChild(d);
    }
  }

  // ================= map =================
  toggleMap() {
    if (this.screenStack.includes('map')) this.hideScreen('map');
    else if (!this.isOpen) this.openMap();
  }
  openMap() {
    this.showScreen('map');
    this.renderMap();
  }
  renderMap() {
    const g = this.game;
    if (!this.mapCache && g.world) this.mapCache = g.world.renderMinimap(320);
    const cv = $('map-canvas');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, W, H);
    if (this.mapCache) ctx.drawImage(this.mapCache, 0, 0, W, H);
    const toMap = (x, z) => [(x + 450) / 900 * W, (z + 450) / 900 * H];
    // regions (discovered)
    ctx.font = '10px serif';
    for (const r of g.discoveredRegions) {
      const [mx, my] = toMap(r.x, r.z);
      ctx.fillStyle = 'rgba(232,221,196,.55)';
      ctx.textAlign = 'center';
      ctx.fillText(r.jp || r.name, mx, my);
    }
    // shrines
    for (const s of g.world.shrines) {
      if (!g.discoveredShrines.includes(s.id)) continue;
      const [mx, my] = toMap(s.x, s.z);
      ctx.fillStyle = '#66d9e8';
      ctx.beginPath(); ctx.arc(mx, my, 5, 0, 7); ctx.fill();
      ctx.strokeStyle = '#0a2a30'; ctx.stroke();
    }
    // opened chests
    for (const c of g.world.interactables) {
      if (c.type !== 'chest' || !g.openedChests.includes(c.id)) continue;
      const [mx, my] = toMap(c.x, c.z);
      ctx.fillStyle = '#d4a94e';
      ctx.fillRect(mx - 3, my - 3, 6, 6);
    }
    // quest target
    const qt = g.currentQuestTarget();
    if (qt) {
      const [mx, my] = toMap(qt.x, qt.z);
      ctx.fillStyle = '#e8452a';
      ctx.beginPath();
      ctx.moveTo(mx, my - 8); ctx.lineTo(mx + 6, my + 4); ctx.lineTo(mx - 6, my + 4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
    }
    // danger zones (bosses not yet defeated)
    for (const b of g.world.interactables) {
      if (b.type !== 'bossAltar' || g.bossesDefeated.includes(b.boss)) continue;
      const [mx, my] = toMap(b.x, b.z);
      ctx.fillStyle = 'rgba(122,30,30,.85)';
      ctx.beginPath(); ctx.arc(mx, my, 7, 0, 7); ctx.fill();
      ctx.fillStyle = '#ff8a6a'; ctx.font = '9px serif'; ctx.fillText('☠', mx, my + 3);
    }
    // player arrow
    const p = g.player;
    if (p) {
      const [mx, my] = toMap(p.pos.x, p.pos.z);
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(-p.yaw + Math.PI);
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#000';
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // compass
    ctx.fillStyle = 'rgba(232,221,196,.7)';
    ctx.font = 'bold 13px serif';
    ctx.fillText('N', W / 2, 14);
  }
  _mapWorldFromEvent(e) {
    const cv = $('map-canvas');
    const r = cv.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width * cv.width;
    const py = (e.clientY - r.top) / r.height * cv.height;
    return { x: px / cv.width * 900 - 450, z: py / cv.height * 900 - 450 };
  }
  _mapHover(e) {
    const w = this._mapWorldFromEvent(e);
    const g = this.game;
    let info = '';
    for (const s of g.world.shrines) {
      if (Math.hypot(w.x - s.x, w.z - s.z) < 18 && g.discoveredShrines.includes(s.id)) {
        info = `<b>${s.name}</b><br>Shrine of rest and memory.<br><button class="btn ft-btn" data-ft="${s.id}">Fast Travel Here</button>`;
        this._mapInfo = info;
        $('map-info').innerHTML = info;
        const b = $('map-info').querySelector('[data-ft]');
        if (b) b.onclick = () => { this.hideScreen('map'); g.requestFastTravel(b.dataset.ft); };
        return;
      }
    }
    for (const reg of g.discoveredRegions) {
      if (Math.hypot(w.x - reg.x, w.z - reg.z) < (reg.r || 60)) {
        $('map-info').innerHTML = `<b>${reg.name}</b> <span class="jp">${reg.jp || ''}</span><br>${reg.sub || ''}`;
        return;
      }
    }
    $('map-info').innerHTML = `The unmapped wilds.<br><span style="opacity:.6">x: ${Math.round(w.x)}, z: ${Math.round(w.z)}</span>`;
  }
  _mapClick(e) { /* hover handles interactions */ }

  // ================= journal =================
  openJournal(tab = 'quests') {
    this.showScreen('journal');
    for (const t of document.querySelectorAll('#journal-tabs .tab')) t.classList.toggle('active', t.dataset.tab === tab);
    this.renderJournal(tab);
  }
  renderJournal(tab) {
    const g = this.game, q = g.quests, body = $('journal-body');
    if (tab === 'quests') {
      let html = '';
      const chapters = CHAPTERS.slice(0, q.chapter + 1);
      for (let i = 0; i < chapters.length; i++) {
        const ch = chapters[i];
        const done = i < q.chapter;
        html += `<div class="j-quest"><h4>${romanize(ch.chapter)}. ${ch.title} <span class="jp">${ch.jp}</span> ${done ? '✓' : ''}</h4>`;
        html += `<div class="j-region">${ch.region}</div>`;
        if (!done || i === q.chapter) {
          html += `<div class="j-desc">${ch.desc}</div>`;
          ch.steps.forEach((s, si) => {
            const cur = i === q.chapter && si === q.step;
            const sdone = i < q.chapter || si < q.step;
            const prog = cur ? g.getStepProgress(ch) : '';
            html += `<div class="j-step ${sdone ? 'done' : cur ? 'active' : ''}">${s.text}${prog ? ` <span style="color:var(--gold)">(${prog})</span>` : ''}${s.hint && cur ? `<div style="font-size:11.5px;color:var(--paper2);margin-top:2px">— ${s.hint}</div>` : ''}</div>`;
          });
        } else {
          html += `<div class="j-desc">${ch.desc}</div><div class="j-step done">Chapter complete.</div>`;
        }
        html += '</div>';
      }
      // side quests
      for (const sq of SIDE_QUESTS) {
        const st = q.side[sq.id];
        if (!st || !st.active) continue;
        html += `<div class="j-quest"><h4>${sq.title} <span class="jp">${sq.jp}</span></h4><div class="j-region">Side Quest — ${sq.region}</div><div class="j-desc">${sq.desc}</div>`;
        sq.steps.forEach((s, si) => {
          const sdone = st.step > si || st.done;
          const cur = !st.done && st.step === si;
          const prog = cur ? g.getSideStepProgress(sq) : '';
          html += `<div class="j-step ${sdone ? 'done' : cur ? 'active' : ''}">${s.text}${prog ? ` (${prog})` : ''}</div>`;
        });
        html += '</div>';
      }
      body.innerHTML = html;
    } else if (tab === 'lore') {
      let html = '';
      if (!q.lore.length) html = '<p style="color:var(--paper2);font-style:italic;padding:20px">No Memory Shards recovered yet. They glimmer where the empire fell hardest — check the journals of the fallen, glowing faintly blue.</p>';
      for (const id of LORE_SHARDS) {
        if (!q.lore.includes(id.id)) continue;
        html += `<div class="j-lore-entry"><h4>${id.title}</h4><p>${id.text}</p></div>`;
      }
      body.innerHTML = html;
    } else if (tab === 'ach') {
      let html = '';
      for (const a of ACHIEVEMENTS) {
        const un = q.achv.includes(a.id);
        html += `<div class="j-ach ${un ? 'unlocked' : ''}"><div class="a-icon">${a.icon}</div><div><div class="a-name">${a.name} <span class="jp" style="font-size:11px">${a.jp}</span></div><div class="a-desc">${a.desc}</div></div></div>`;
      }
      body.innerHTML = html;
    } else if (tab === 'stats') {
      const s = q.stats;
      body.innerHTML = `<div class="j-stats">
        <div><span>Enemies defeated</span><b>${s.kills}</b></div>
        <div><span>Bosses felled</span><b>${g.bossesDefeated.length}</b></div>
        <div><span>Chests opened</span><b>${g.openedChests.length}</b></div>
        <div><span>Gold earned</span><b>${s.goldEarned}</b></div>
        <div><span>Damage dealt</span><b>${s.dmgDealt}</b></div>
        <div><span>Damage taken</span><b>${s.dmgTaken}</b></div>
        <div><span>Perfect parries</span><b>${s.parries}</b></div>
        <div><span>Finishers</span><b>${s.finishers}</b></div>
        <div><span>Distance walked</span><b>${Math.round(s.distance)} m</b></div>
        <div><span>Time played</span><b>${Math.floor(s.playtime / 60)}m ${Math.floor(s.playtime % 60)}s</b></div>
        <div><span>Memory shards</span><b>${q.lore.length} / ${LORE_SHARDS.length}</b></div>
        <div><span>Achievements</span><b>${q.achv.length} / ${ACHIEVEMENTS.length}</b></div>
        <div><span>Regions discovered</span><b>${g.discoveredRegions.length} / ${CHAPTERS.length + 3}</b></div>
        <div><span>Skills learned</span><b>${g.player ? g.player.ownedSkills.size : 0} / ${SKILLS.length}</b></div>
      </div>`;
    }
  }

  // ================= inventory =================
  openInventory() {
    this.showScreen('inventory');
    this._invSel = { kind: 'weapon', id: this.game.player.equipment.weapon };
    this.renderInventory();
  }
  renderInventory() {
    const p = this.game.player;
    // doll
    const doll = $('inv-doll');
    const slots = [['weapon', 'Weapon'], ['helm', 'Helm'], ['body', 'Armor'], ['cloak', 'Cloak'], ['charm1', 'Charm I'], ['charm2', 'Charm II']];
    doll.innerHTML = '';
    for (const [slot, label] of slots) {
      const id = p.equipment[slot];
      const it = id ? ITEMS[id] : null;
      const el = document.createElement('div');
      el.className = 'doll-slot';
      el.innerHTML = `<div class="slot-name">${label}</div><div class="slot-item ${it ? '' : 'empty'}" data-slot="${slot}">${it ? `${it.name}${slot === 'weapon' ? ' +' + (p.ownedWeapons[id] || 0) : ''}` : '— empty —'}</div>`;
      el.querySelector('.slot-item').onclick = () => {
        if (!it) return;
        if (it.kind === 'weapon') { this._invSel = { kind: 'weapon', id }; this.renderInventory(); }
        else { this._invSel = { kind: 'armor', id }; this.renderInventory(); }
      };
      doll.appendChild(el);
    }
    // weapons
    const wlist = $('inv-weapons');
    wlist.innerHTML = '';
    for (const wid in p.ownedWeapons) {
      const w = ITEMS[wid];
      const el = document.createElement('div');
      el.className = 'item-row' + (this._invSel.id === wid ? ' sel' : '');
      el.innerHTML = `<span class="i-name r-${w.rarity}">${WEAPON_ICONS[w.type]} ${w.name} +${p.ownedWeapons[wid]}</span><span class="i-meta">${w.type}</span>`;
      el.onclick = () => { this._invSel = { kind: 'weapon', id: wid }; this.renderInventory(); };
      wlist.appendChild(el);
    }
    // armor & charms
    const alist = $('inv-armor');
    alist.innerHTML = '';
    const armorIds = new Set([...Object.values(p.equipment).filter(x => x && ITEMS[x]?.kind !== 'weapon')]);
    // also show owned armor pieces stored in ownedItems? keep: equipment only + charms owned
    for (const aid of armorIds) {
      const it = ITEMS[aid];
      if (!it || it.kind === 'weapon') continue;
      const el = document.createElement('div');
      el.className = 'item-row' + (this._invSel.id === aid ? ' sel' : '');
      el.innerHTML = `<span class="i-name r-${it.rarity}">${it.name}</span><span class="i-meta">${it.slot}</span>`;
      el.onclick = () => { this._invSel = { kind: 'armor', id: aid }; this.renderInventory(); };
      alist.appendChild(el);
    }
    // items
    const ilist = $('inv-items');
    ilist.innerHTML = '';
    for (const iid in p.ownedItems) {
      const it = ITEMS[iid];
      if (!it) continue;
      const el = document.createElement('div');
      el.className = 'item-row' + (this._invSel.id === iid ? ' sel' : '');
      el.innerHTML = `<span class="i-name">${it.name}</span><span class="i-meta">×${p.ownedItems[iid]}</span>`;
      el.onclick = () => { this._invSel = { kind: 'item', id: iid }; this.renderInventory(); };
      ilist.appendChild(el);
    }
    // detail
    this._renderInvDetail();
  }
  _renderInvDetail() {
    const p = this.game.player;
    const d = $('inv-detail');
    const { kind, id } = this._invSel;
    const it = ITEMS[id];
    if (!it) { d.innerHTML = '<p style="color:var(--paper2);font-style:italic">Select an item.</p>'; return; }
    let html = `<h4 class="r-${it.rarity}">${it.name} <span class="jp" style="font-size:12px">${it.jp}</span></h4>`;
    html += `<div style="font-size:11px;letter-spacing:2px;color:${RARITY_COLOR[it.rarity]}">${RARITY_NAME[it.rarity].toUpperCase()} ${it.kind.toUpperCase()}</div>`;
    if (kind === 'weapon') {
      const up = p.ownedWeapons[id] || 0;
      html += `<div class="stat-line"><span>Damage</span><b>${weaponDamage(it, up)}</b></div>`;
      html += `<div class="stat-line"><span>Speed</span><b>${it.speed.toFixed(2)}×</b></div>`;
      html += `<div class="stat-line"><span>Reach</span><b>${it.reach} m</b></div>`;
      html += `<div class="stat-line"><span>Stamina / hit</span><b>${it.stam}</b></div>`;
      html += `<div class="desc">${it.desc}</div>`;
      html += `<div class="desc" style="color:var(--gold)">Upgrade at Genzo's forge (needs ore, silk${it.rarity === 'legendary' ? ', ember' : ''}).</div>`;
      if (p.equipment.weapon !== id) html += `<button class="btn primary" id="det-equip">Equip</button>`;
    } else if (it.kind === 'armor' || it.kind === 'charm') {
      if (it.def) html += `<div class="stat-line"><span>Defense</span><b>${it.def}</b></div>`;
      for (const b in it.bonuses) html += `<div class="stat-line"><span>${b}</span><b>+${it.bonuses[b]}</b></div>`;
      html += `<div class="desc">${it.desc}</div>`;
      const curSlot = it.kind === 'charm' ? (p.equipment.charm1 ? (p.equipment.charm2 ? 'charm2' : 'charm1') : it.slot) : it.slot;
      if (p.equipment[curSlot] !== id) html += `<button class="btn primary" id="det-equip">Equip to ${curSlot.replace(/\d/, m => ' ' + m)}</button>`;
    } else if (it.kind === 'consumable') {
      html += `<div class="desc">${it.desc}</div>`;
      if (it.use) html += `<button class="btn primary" id="det-use">Use (×${p.countItem(id)})</button>`;
    } else {
      html += `<div class="desc">${it.desc}</div>`;
    }
    d.innerHTML = html;
    const eq = $('det-equip');
    if (eq) eq.onclick = () => {
      if (kind === 'weapon') p.equipWeapon(id);
      else {
        const slot = it.kind === 'charm' ? (p.equipment.charm1 && !p.equipment.charm2 ? 'charm2' : it.slot === 'charm' ? 'charm1' : it.slot) : it.slot;
        // if equipping a charm and both full, replace charm1
        if (it.kind === 'charm') {
          if (p.equipment.charm1 === id || p.equipment.charm2 === id) { /* already equipped */ }
          else if (!p.equipment.charm1) p.equipment.charm1 = id;
          else if (!p.equipment.charm2) p.equipment.charm2 = id;
          else p.equipment.charm1 = id;
        } else p.equipment[slot] = id;
        p.recalcStats();
        this.game.audio.sfx('uiClick');
      }
      this.renderInventory();
      this.game.ui.updateHud();
    };
    const use = $('det-use');
    if (use) use.onclick = () => { if (p.useItem(id) !== false) { this.game.audio.sfx('potion'); this.renderInventory(); this.game.ui.updateHud(); } };
  }

  // ================= skills =================
  openSkills() {
    this.showScreen('skills');
    this.renderSkills();
  }
  renderSkills() {
    const p = this.game.player;
    $('skill-points-label').textContent = `— ${p.skillPoints} point${p.skillPoints === 1 ? '' : 's'} unspent`;
    const body = $('skills-body');
    body.innerHTML = '';
    for (const br of BRANCHES) {
      const col = document.createElement('div');
      col.className = 'skill-branch branch-' + br.id;
      col.innerHTML = `<h3>${br.name} <span class="jp">${br.jp}</span></h3><div class="b-sub">${br.sub}</div>`;
      const nodes = SKILLS.filter(s => s.branch === br.id).sort((a, b) => a.tier - b.tier);
      for (const s of nodes) {
        const owned = p.ownedSkills.has(s.id);
        const avail = s.requires.every(r => p.ownedSkills.has(r));
        const el = document.createElement('div');
        el.className = 'skill-node' + (owned ? ' owned' : !avail ? ' locked' : '') + (s.tier > 1 ? ' linked' : '');
        const art = Object.values(ARTS).find(a => a.skill === s.id);
        el.innerHTML = `<div class="sn-name">${s.name}${art ? `<span class="active-tag">ART</span>` : ''}</div><div class="sn-cost">${owned ? '✓' : s.cost + ' pt'}</div><div class="sn-desc">${s.desc}</div>`;
        if (!owned && avail) {
          el.onclick = () => {
            if (p.unlockSkill(s.id)) { this.renderSkills(); this.game.ui.updateHud(); }
            else this.game.audio.sfx('uiBack');
          };
        }
        col.appendChild(el);
      }
      body.appendChild(col);
    }
  }

  // ================= shop / forge =================
  openShop(mode, data = {}) {
    if (!this.game.inGame || !this.game.player || this.game.state === 'menu' || this.game.state === 'boot') return;
    this._shop = { mode, ...data };
    $('shop-title').textContent = mode === 'forge' ? "Genzo's Forge — 鍛冶場" : data.title || 'Merchant';
    this.showScreen('shop');
    for (const t of document.querySelectorAll('#shop-tabs .tab')) t.classList.toggle('active', t.dataset.tab === 'buy');
    $('shop-tabs').style.display = mode === 'forge' ? 'none' : 'flex';
    this.renderShop('buy');
  }
  _stock() {
    const g = this.game, ch = g.quests.chapter;
    const stock = [
      ['healing_sake', 1], ['iron_ore', 1], ['silk', 1], ['kunai', 5], ['spirit_incense', 1],
    ];
    if (ch >= 1) stock.push(['greater_healing', 1]);
    if (ch >= 2) stock.push(['crane_katana', 1], ['kitsune_mask', 1], ['wind_charm', 1]);
    if (ch >= 3) stock.push(['willow_katana', 1], ['twin_cicadas', 1], ['elixir', 1], ['crimson_mane', 1]);
    if (ch >= 4) stock.push(['moonlight_katana', 1], ['iron_do', 1], ['wolf_pelt', 1], ['iron_talisman', 1]);
    return stock.map(([id, n]) => ({ id, n }));
  }
  renderShop(tab) {
    const g = this.game, p = g.player;
    if (!p || !this._shop) return;
    const list = tab === 'buy' ? $('shop-stock') : $('shop-carry');
    $('shop-player-gold').innerHTML = `◈ ${p.gold} gold &nbsp; <span style="font-size:12px;color:var(--paper2)">ore: ${p.countItem('iron_ore')} · silk: ${p.countItem('silk')} · ember: ${p.countItem('embersteel')}</span>`;
    list.innerHTML = '';
    if (this._shop.mode === 'forge') {
      // upgrade owned weapons
      for (const wid in p.ownedWeapons) {
        const it = ITEMS[wid];
        if (!it.upgradeable) continue;
        const up = p.ownedWeapons[wid];
        if (up >= 5) {
          const el = document.createElement('div');
          el.className = 'item-row';
          el.innerHTML = `<span class="i-name r-${it.rarity}">${it.name} +${up}</span><span class="i-meta">MAX</span>`;
          list.appendChild(el);
          continue;
        }
        const cost = upgradeCost(up, it.rarity);
        const el = document.createElement('div');
        el.className = 'item-row';
        const can = p.gold >= cost.gold && p.countItem('iron_ore') >= cost.ore && p.countItem('silk') >= cost.silk && (cost.ember === 0 || p.countItem('embersteel') >= cost.ember);
        el.innerHTML = `<span class="i-name r-${it.rarity}">${it.name} +${up} → +${up + 1}</span><span class="i-meta" style="color:${can ? 'var(--stam)' : '#c86a5a'}">◈${cost.gold} · ore${cost.ore} · silk${cost.silk}${cost.ember ? ' · ember' + cost.ember : ''}</span>`;
        el.onclick = () => {
          if (!can) { this.toast('Not enough materials', `Needs ◈${cost.gold}, ${cost.ore} ore${cost.silk ? `, ${cost.silk} silk` : ''}${cost.ember ? `, ${cost.ember} ember-steel` : ''}`, 'quest'); return; }
          p.gold -= cost.gold;
          p.consumeItem('iron_ore', cost.ore); p.consumeItem('silk', cost.silk);
          if (cost.ember) p.consumeItem('embersteel', cost.ember);
          p.ownedWeapons[wid] = up + 1;
          g.audio.sfx('clash', { rate: .8 });
          g.fx.shake(.15, .2);
          this.toast('Weapon Reforged', `${it.name} +${up + 1} — damage ${weaponDamage(it, up + 1)}`, 'loot');
          this.renderShop('buy');
          g.ui.updateHud();
        };
        list.appendChild(el);
      }
      return;
    }
    if (tab === 'buy') {
      for (const s of this._stock()) {
        const it = ITEMS[s.id];
        const price = Math.round(it.value * 1.0);
        const el = document.createElement('div');
        el.className = 'item-row';
        el.innerHTML = `<span class="i-name r-${it.rarity || 'common'}">${it.name}${s.n > 1 ? ' ×' + s.n : ''}</span><span class="i-meta">◈${price}</span>`;
        el.onclick = () => {
          if (p.gold < price) { this.toast('Not enough gold', `${it.name} costs ◈${price}`, 'quest'); return; }
          p.gold -= price;
          p.acquireItem(s.id, s.n);
          g.audio.sfx('gold');
          this.toast('Purchased', it.name + (s.n > 1 ? ' ×' + s.n : ''), 'loot', 1600);
          this.renderShop('buy');
        };
        list.appendChild(el);
      }
      // weapons
      for (const w of WEAPONS) {
        if (w.noDrop || p.ownsWeapon(w.id) || w.value <= 0) continue;
        if (w.rarity === 'legendary') continue;
        const el = document.createElement('div');
        el.className = 'item-row';
        el.innerHTML = `<span class="i-name r-${w.rarity}">${WEAPON_ICONS[w.type]} ${w.name}</span><span class="i-meta">◈${w.value}</span>`;
        el.onclick = () => {
          if (p.gold < w.value) { this.toast('Not enough gold', `${w.name} costs ◈${w.value}`, 'quest'); return; }
          p.gold -= w.value;
          p.acquireWeapon(w.id);
          g.audio.sfx('gold');
          this.toast('Purchased', w.name, 'loot');
          this.renderShop('buy');
        };
        list.appendChild(el);
      }
    } else {
      let any = false;
      for (const iid in p.ownedItems) {
        const it = ITEMS[iid];
        if (!it || it.value <= 0 || it.kind === 'material' && ['embersteel', 'mirror_shard', 'tear_of_moon', 'oni_seal'].includes(iid)) continue;
        const price = Math.max(1, Math.round(it.value * .4));
        any = true;
        const el = document.createElement('div');
        el.className = 'item-row';
        el.innerHTML = `<span class="i-name">${it.name} ×${p.countItem(iid)}</span><span class="i-meta">◈${price}</span>`;
        el.onclick = () => {
          p.consumeItem(iid);
          p.gold += price;
          g.quests.stats.goldEarned += price;
          g.audio.sfx('gold');
          this.renderShop('sell');
        };
        list.appendChild(el);
      }
      if (!any) list.innerHTML = '<p style="color:var(--paper2);font-style:italic;font-size:13px">Nothing to sell. The empire takes all anyway.</p>';
    }
  }

  // ================= dialogue =================
  startNPCDialogue(npcId) {
    const def = NPC_DEFS[npcId];
    if (!def) return;
    const dlg = DIALOGUE[npcId];
    if (!dlg) return;
    const ctx = this.game.dialogueCtx();
    const nodeId = dlg.pick(ctx) || 'default';
    const lines = (dlg.nodes[nodeId] || dlg.nodes.default || []).map(l => l.text || l);
    this.startCustom({
      name: def.name, portrait: def.portrait, jp: def.jp,
      lines,
      onEnd: () => this.game.onDialogueEnd(npcId),
    });
  }
  startCustom({ name, portrait = '人', jp = '', lines, choices = null, onEnd, onChoice }) {
    this._dlg = { lines: [...lines], idx: 0, choices, onEnd, onChoice, name, portrait, jp };
    this.dialogueOpen = true;
    $('dialogue').classList.remove('hidden');
    $('dlg-portrait').textContent = portrait;
    $('dlg-name').innerHTML = `${name}${jp ? ` <span class="jp" style="font-size:12px">${jp}</span>` : ''}`;
    $('dlg-choices').innerHTML = '';
    this._typeLine(lines[0]);
  }
  _typeLine(text) {
    const el = $('dlg-text');
    el.textContent = '';
    $('dlg-continue').classList.add('hidden');
    clearInterval(this._twTimer);
    let i = 0;
    const speed = 18;
    this._twTimer = setInterval(() => {
      i += 2;
      el.textContent = text.slice(0, i);
      if (i >= text.length) {
        clearInterval(this._twTimer);
        this._twTimer = null;
        this._showDlgContinue();
      }
    }, speed);
    this._fullLine = text;
  }
  _showDlgContinue() {
    const last = this._dlg.idx >= this._dlg.lines.length - 1;
    if (last && this._dlg.choices) {
      const box = $('dlg-choices');
      box.innerHTML = '';
      this._dlg.choices.forEach((c, i) => {
        const b = document.createElement('button');
        b.className = 'dlg-choice';
        b.textContent = (i + 1) + '. ' + c.text;
        b.onclick = (e) => {
          e.stopPropagation();
          this.game.audio.sfx('uiClick');
          if (this._dlg.onChoice) this._dlg.onChoice(i, c);
        };
        box.appendChild(b);
      });
    } else {
      $('dlg-continue').classList.remove('hidden');
    }
  }
  _dlgAdvance() {
    if (!this._dlg) return;
    if (this._twTimer) { // skip typing
      clearInterval(this._twTimer); this._twTimer = null;
      $('dlg-text').textContent = this._fullLine;
      this._showDlgContinue();
      return;
    }
    const last = this._dlg.idx >= this._dlg.lines.length - 1;
    if (last) {
      if (this._dlg.choices) return; // wait for a choice
      this._endDialogue();
      return;
    }
    this._dlg.idx++;
    this._typeLine(this._dlg.lines[this._dlg.idx]);
  }
  _endDialogue() {
    clearInterval(this._twTimer); this._twTimer = null;
    $('dialogue').classList.add('hidden');
    this.dialogueOpen = false;
    const cb = this._dlg?.onEnd;
    this._dlg = null;
    cb?.();
    this.game.onDialogueClose?.();
  }
  dialogueChoice(i) { // keyboard 1-4 during choices
    if (!this._dlg?.choices) return;
    const c = this._dlg.choices[i];
    if (!c) return;
    this.game.audio.sfx('uiClick');
    if (this._dlg.onChoice) this._dlg.onChoice(i, c);
  }
  // dialogue with next-line continuation: called by _dlgAdvance when last line & no choices
  finishLastLine() { this._endDialogue(); }

  // ================= loading =================
  setLoading(show, progress = 0, label = '') {
    const el = $('screen-loading');
    if (show) {
      el.classList.remove('hidden');
      $('loading-fill').style.width = (progress * 100) + '%';
      if (label) $('loading-fill').parentElement.title = label;
      $('loading-tip').textContent = choice(TIPS);
      if (!this._screenLoading) this.screenStack.push('loading');
      this._screenLoading = true;
    } else {
      el.classList.add('hidden');
      const i = this.screenStack.indexOf('loading');
      if (i >= 0) this.screenStack.splice(i, 1);
      this._screenLoading = false;
    }
  }
  fade(on, cb) {
    const el = $('fade');
    if (on) {
      el.classList.remove('hidden');
      requestAnimationFrame(() => el.classList.add('on'));
    } else {
      el.classList.remove('on');
      setTimeout(() => { el.classList.add('hidden'); cb?.(); }, 650);
    }
  }
  fps(text) { $('load-indicator').textContent = text; }
}