// ============================================================
// ui.js — DOM interface: menu, character creation, HUD, boss
// bar, quest tracker, dialogue, inventory/equipment/skills,
// shop & forge, pause, game over, victory, toasts, fades.
// ============================================================
import { bakeChar, CHARS } from './sprites.js';
import { WEAPONS, ARMOR, SKILLS, QUESTS } from './data/defs.js';
import { clamp } from './util.js';

const $ = id => document.getElementById(id);

export class UI {
  constructor(game) {
    this.game = game;
    this.screenStack = [];
    this.creation = {
      gender: 'male', hairStyle: 'topknot', face: 'scar',
      armorColor: 0x2c3a4a, trimColor: 0xc8321e, cloakColor: 0x5a1810, skin: 0xc99a6a,
      name: 'Kaito', origin: 'swordsmith',
    };
    this._preview = null;
    this._previewT = 0;
    this._dlg = null;
    this._toasts = 0;
    this._wire();
  }

  // ---------------- wiring ----------------
  _wire() {
    const click = (id, fn) => { const el = $(id); if (el) el.addEventListener('click', () => { this.game.audio?.sfx?.('uiClick'); fn(); }); };
    const hover = (id) => { const el = $(id); if (el) el.addEventListener('mouseenter', () => this.game.audio?.sfx?.('uiHover')); };
    ['btn-new', 'btn-continue', 'btn-settings', 'btn-resume', 'btn-pause-save', 'btn-pause-settings', 'btn-pause-quit',
      'btn-go', 'btn-back-menu', 'btn-go-menu', 'btn-vic-menu', 'btn-dlg-next', 'btn-inv-close', 'btn-pause-resume2',
    ].forEach(id => hover(id));
    click('btn-new', () => this.openCreation());
    click('btn-continue', () => this.game.continueGame(this._lastSlot ?? 0));
    click('btn-settings', () => this.showScreen('settings'));
    click('btn-settings-back', () => this.showScreen(this._settingsFrom || 'menu'));
    click('btn-begin', () => this._startCreation());
    click('btn-create-back', () => this.showScreen('menu'));
    click('btn-resume', () => this.game.togglePause());
    click('btn-pause-resume2', () => this.game.togglePause());
    click('btn-pause-save', () => this.game.quickSave());
    click('btn-pause-settings', () => { this._settingsFrom = 'pause'; this.showScreen('settings'); });
    click('btn-pause-quit', () => this.game.quitToMenu());
    click('btn-go', () => this.game.respawnAtCheckpoint());
    click('btn-go-menu', () => this.game.quitToMenu());
    click('btn-vic-menu', () => this.game.quitToMenu());
    click('btn-dlg-next', () => this._dlgNext());
    click('btn-inv-close', () => this.game.toggleInventory(false));
    click('tab-equip', () => this._invTab('equip'));
    click('tab-weapons', () => this._invTab('weapons'));
    click('tab-skills', () => this._invTab('skills'));
    click('tab-quests', () => this._invTab('quests'));
    // settings controls
    const bindRange = (id, key, fmt) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        this.game.settings[key] = el.value / 100;
        $(id + '-val').textContent = fmt ? fmt(el.value / 100) : Math.round(el.value / 100 * 100) + '%';
        this.game.applySettings(this.game.settings);
      });
    };
    bindRange('set-master', 'master');
    bindRange('set-music', 'music');
    bindRange('set-sfx', 'sfx');
    bindRange('set-shake', 'shake');
    const q = $('set-quality');
    if (q) q.addEventListener('change', () => { this.game.settings.quality = q.value; this.game.applySettings(this.game.settings); });
    const d = $('set-difficulty');
    if (d) d.addEventListener('change', () => { this.game.settings.difficulty = d.value; this.game.applySettings(this.game.settings); });
    const sd = $('set-damage');
    if (sd) sd.addEventListener('change', () => { this.game.settings.showDamage = sd.value === 'on'; this.game.applySettings(this.game.settings); });
    // creation options
    this._wireGroup('create-gender', 'gender');
    this._wireGroup('create-hair', 'hairStyle');
    this._wireGroup('create-face', 'face');
    this._wireSwatches('create-armor', 'armorColor');
    this._wireSwatches('create-trim', 'trimColor');
    this._wireSwatches('create-cloak', 'cloakColor');
    this._wireGroup('create-origin', 'origin');
    const nameEl = $('create-name');
    if (nameEl) nameEl.addEventListener('input', () => { this.creation.name = nameEl.value.slice(0, 14) || 'Ronin'; });
    $('dialogue')?.addEventListener('click', () => this._dlgNext());
  }
  _wireGroup(groupId, key) {
    const g = $(groupId);
    if (!g) return;
    g.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      this.game.audio.sfx('uiClick');
      g.querySelectorAll('button').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
      this.creation[key] = b.dataset.val;
      this._updatePreview();
    }));
  }
  _wireSwatches(groupId, key) {
    const g = $(groupId);
    if (!g) return;
    g.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      this.game.audio.sfx('uiClick');
      g.querySelectorAll('button').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
      this.creation[key] = parseInt(b.dataset.val, 16);
      this._updatePreview();
    }));
  }

  // ---------------- screens ----------------
  showScreen(name) {
    for (const s of document.querySelectorAll('.screen:not(#boot)')) s.classList.add('hidden');
    if (name) {
      const el = $('screen-' + name);
      if (el) el.classList.remove('hidden');
      if (name === 'create') { this._initPreview(); }
      if (name === 'settings') this._syncSettings();
    }
    this.currentScreen = name;
  }
  setLoading(p, label) {
    const b = $('boot-fill');
    if (b) b.style.width = Math.round(p * 100) + '%';
    const l = $('boot-label');
    if (l && label) l.textContent = label;
  }

  // ---------------- character creation ----------------
  openCreation() {
    this.showScreen('create');
    this._initPreview();
  }
  _initPreview() {
    const cv = $('create-canvas');
    if (!cv) return;
    cv.width = 220; cv.height = 300;
    this._preview = { cv, ctx: cv.getContext('2d'), t: 0 };
    this._updatePreview();
    if (this._previewTimer) clearInterval(this._previewTimer);
    this._previewTimer = setInterval(() => this._updatePreview(), 90);
  }
  _updatePreview() {
    const p = this._preview;
    if (!p) return;
    const c = this.creation;
    const pal = {
      skin: c.skin, hair: 0x181210, hairStyle: c.hairStyle, face: c.face,
      armor: c.armorColor, trim: c.trimColor, cloth: c.armorColor, cloak: c.cloakColor,
      helmet: 'kasa', kasaColor: 0x8a7248, weapon: 'katana',
    };
    const set = bakeChar('ronin', pal, c.gender === 'female' ? .95 : 1.02);
    p.set = set;
    p.t += .09;
    const ctx = p.ctx;
    ctx.clearRect(0, 0, 220, 300);
    const g = ctx.createLinearGradient(0, 0, 0, 300);
    g.addColorStop(0, 'rgba(40,34,28,.9)');
    g.addColorStop(1, 'rgba(12,10,8,.95)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 220, 300);
    // ground shadow
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.beginPath(); ctx.ellipse(110, 262, 52, 12, 0, 0, 7); ctx.fill();
    const fr = set.frame('idle', ((p.t * 2.2) % 4) | 0);
    const scale = 6.4;
    const dw = fr.w / 16 * 16 * scale / 16 * 16 / 16; // art px * scale
    const s = scale;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(fr.sheet, fr.x, fr.y, fr.w, fr.h, 110 - fr.w * s / 2, 262 - fr.h * s, fr.w * s, fr.h * s);
    ctx.imageSmoothingEnabled = true;
  }
  _startCreation() {
    if (this._previewTimer) clearInterval(this._previewTimer);
    this.showScreen(null);
    this.game.startNewGame({ ...this.creation });
  }

  // ---------------- HUD ----------------
  updateHud(pl) {
    if (!pl) return;
    const setBar = (id, v, m) => { const el = $(id); if (el) el.style.width = clamp(v / m * 100, 0, 100) + '%'; };
    setBar('hp-fill', pl.hp, pl.maxHp);
    setBar('stam-fill', pl.stamina, pl.maxStamina);
    setBar('spirit-fill', pl.spirit, 100);
    setBar('xp-fill', pl.xp, pl._xpNeed ? pl._xpNeed() : 100);
    const lv = $('hud-level'); if (lv) lv.textContent = pl.level;
    const coins = $('coin-count'); if (coins) coins.textContent = pl.gold;
    const sp = $('hud-sp'); if (sp) sp.textContent = pl.skillPoints > 0 ? pl.skillPoints + ' SP' : '';
    $('hud')?.classList.remove('hidden');
  }
  setPrompt(text) {
    const el = $('prompt');
    if (!el) return;
    if (text) { el.textContent = text; el.classList.remove('hidden'); }
    else el.classList.add('hidden');
  }
  showBossBar(boss) {
    const el = $('boss-bar');
    if (!el) return;
    el.classList.remove('hidden');
    $('boss-name').textContent = boss.name || boss.def?.boss?.name || '';
    $('boss-title').textContent = boss.def?.boss?.title || boss.title || '';
    this._bossRef = boss;
    this.updateBossBar(boss.hp / boss.maxHp);
  }
  updateBossBar(frac) {
    const el = $('boss-fill');
    if (el) el.style.width = clamp(frac * 100, 0, 100) + '%';
  }
  hideBossBar() { $('boss-bar')?.classList.add('hidden'); }

  updateQuestTracker(qs) {
    const ch = $('qt-chapter'), st = $('qt-step'), side = $('qt-side');
    if (!ch || !st) return;
    const main = QUESTS.main[qs.chapter];
    if (main) {
      ch.textContent = main.chapter;
      const step = main.steps[qs.step];
      st.textContent = step ? step.text : 'Chapter complete';
    } else { ch.textContent = 'Epilogue'; st.textContent = 'The story is yours now'; }
    const act = QUESTS.side.filter(s => qs.side[s.id]?.active && !(qs.side[s.id].done));
    side.textContent = act.length ? 'Side: ' + act[0].name : '';
  }

  // ---------------- dialogue / cinematic ----------------
  cinematic(lines, cb) {
    this._dlg = { lines, i: 0, cb, cinematic: true };
    $('letterbox-top')?.classList.remove('hidden');
    $('letterbox-bot')?.classList.remove('hidden');
    this._showDlgLine();
  }
  dialogue(lines, cb) {
    this._dlg = { lines, i: 0, cb, cinematic: false };
    this._showDlgLine();
  }
  _showDlgLine() {
    const d = this._dlg;
    if (!d) return;
    const box = $('dialogue');
    if (!box) return;
    box.classList.remove('hidden');
    const line = d.lines[d.i];
    $('dlg-who').textContent = line.who || '';
    $('dlg-text').textContent = line.text;
    $('dlg-next').textContent = d.i >= d.lines.length - 1 ? '▸ close' : '▸ next';
  }
  _dlgNext() {
    const d = this._dlg;
    if (!d) return;
    this.game.audio?.sfx?.('uiClick');
    d.i++;
    if (d.i >= d.lines.length) {
      this._dlg = null;
      $('dialogue')?.classList.add('hidden');
      $('letterbox-top')?.classList.add('hidden');
      $('letterbox-bot')?.classList.add('hidden');
      d.cb?.();
    } else this._showDlgLine();
  }
  get dialogueOpen() { return !!this._dlg; }

  // ---------------- toasts / fades ----------------
  toast(title, sub = '', cls = '', ms = 2600) {
    const root = $('toasts');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast ' + cls;
    el.innerHTML = `<b></b><span></span>`;
    el.querySelector('b').textContent = title;
    el.querySelector('span').textContent = sub;
    root.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, ms);
  }
  achievement(name) {
    const el = $('achv-pop');
    if (!el) return;
    el.querySelector('b').textContent = name;
    el.classList.remove('hidden');
    el.classList.remove('anim');
    void el.offsetWidth;
    el.classList.add('anim');
    setTimeout(() => el.classList.add('hidden'), 4200);
    this.game.audio?.sfx?.('achievement');
  }
  fade(on, cb) {
    const el = $('fade');
    if (!el) { cb?.(); return; }
    el.classList.toggle('on', on);
    setTimeout(() => cb?.(), on ? 620 : 620);
  }

  // ---------------- inventory ----------------
  toggleInventory(open) {
    const scr = $('screen-inventory');
    if (!scr) return;
    if (open) {
      this._invTab('equip');
      this.showScreen('inventory');
    } else if (this.currentScreen === 'inventory') this.showScreen(null);
  }
  _invTab(tab) {
    for (const t of ['equip', 'weapons', 'skills', 'quests']) {
      $('panel-' + t)?.classList.toggle('hidden', t !== tab);
      $('tab-' + t)?.classList.toggle('sel', t === tab);
    }
    const p = this.game.player;
    if (!p) return;
    if (tab === 'equip') this._renderEquip(p);
    if (tab === 'weapons') this._renderWeapons(p);
    if (tab === 'skills') this._renderSkills(p);
    if (tab === 'quests') this._renderQuests(p);
  }
  _renderEquip(p) {
    const el = $('panel-equip');
    if (!el) return;
    let html = '<h3>Equipment</h3><div class="inv-grid">';
    for (const slot of ['weapon', 'helm', 'body', 'cloak', 'charm1', 'charm2']) {
      const id = p.equipment[slot];
      const item = slot === 'weapon' ? WEAPONS[id] : ARMOR[id];
      html += `<div class="inv-slot"><em>${slot}</em><b>${item ? item.name : '—'}</b><span>${item ? (item.desc || item.dmg ? (item.dmg ? 'DMG ' + item.dmg : '') : '') : ''}</span></div>`;
    }
    html += '</div><h3>Owned</h3><div class="inv-list">';
    for (const [id, n] of Object.entries(p.ownedGear)) {
      const g = ARMOR[id];
      html += `<button class="inv-item" data-gear="${id}"><b>${g.name}</b><span>${g.slot} · def ${g.def}</span></button>`;
    }
    for (const [id, n] of Object.entries(p.ownedItems)) {
      html += `<button class="inv-item" data-item="${id}"><b>${id.replace('_', ' ')}</b><span>×${n}</span></button>`;
    }
    html += '</div>';
    el.innerHTML = html;
    el.querySelectorAll('[data-gear]').forEach(b => b.addEventListener('click', () => { p.equipGear(b.dataset.gear); this.game.audio.sfx('pickup'); this._invTab('equip'); this.game.ui.updateHud(p); }));
    el.querySelectorAll('[data-item]').forEach(b => b.addEventListener('click', () => { this.game.useItem(b.dataset.item); this._invTab('equip'); }));
  }
  _renderWeapons(p) {
    const el = $('panel-weapons');
    if (!el) return;
    let html = '<h3>Armory</h3><div class="inv-list">';
    for (const [id, w] of Object.entries(WEAPONS)) {
      const owned = p.ownedWeapons[id] !== undefined;
      const up = p.ownedWeapons[id] || 0;
      html += `<button class="inv-item ${owned ? '' : 'locked'} ${p.equipment.weapon === id ? 'sel' : ''}" data-w="${id}" ${owned ? '' : 'disabled'}>
        <b>${owned ? w.name : '???'}</b><span>DMG ${w.dmg} · SPD ×${w.speed}${owned && up ? ' · +' + up : ''}${w.fx ? ' · ' + w.fx : ''}</span></button>`;
    }
    html += '</div>';
    el.innerHTML = html;
    el.querySelectorAll('[data-w]').forEach(b => b.addEventListener('click', () => {
      if (p.equipWeapon(b.dataset.w)) { this.game.audio.sfx('pickup'); this._invTab('weapons'); }
    }));
  }
  _renderSkills(p) {
    const el = $('panel-skills');
    if (!el) return;
    const branches = ['Blade', 'Shadow', 'Spirit'];
    let html = `<h3>Skill tree — ${p.skillPoints} points</h3>`;
    for (const br of branches) {
      html += `<h4>${br}</h4><div class="inv-list row">`;
      for (const [id, s] of Object.entries(SKILLS)) {
        if (s.branch !== br) continue;
        const owned = p.ownedSkills.has(id);
        const avail = !owned && p.skillPoints >= s.cost && (!s.req || p.ownedSkills.has(s.req));
        html += `<button class="inv-item ${owned ? 'owned' : avail ? '' : 'locked'}" data-sk="${id}" ${owned || !avail ? 'disabled' : ''}>
          <b>${s.name}</b><span>${s.desc} (${s.cost} SP)</span></button>`;
      }
      html += '</div>';
    }
    el.innerHTML = html;
    el.querySelectorAll('[data-sk]').forEach(b => b.addEventListener('click', () => {
      if (p.learnSkill(b.dataset.sk)) { this.game.audio.sfx('levelup'); this.game.onSkillLearned?.(b.dataset.sk); this._invTab('skills'); this.game.ui.updateHud(p); }
    }));
  }
  _renderQuests(p) {
    const el = $('panel-quests');
    const qs = this.game.quests;
    if (!el) return;
    let html = '<h3>Main story</h3><div class="inv-list">';
    QUESTS.main.forEach((ch, ci) => {
      const done = ci < qs.chapter;
      const cur = ci === qs.chapter;
      html += `<div class="inv-item ${done ? 'owned' : cur ? 'sel' : 'locked'}"><b>${ch.chapter}</b><span>${done ? 'complete' : cur ? ch.steps[qs.step]?.text || '' : 'locked'}</span></div>`;
    });
    html += '</div><h3>Side quests</h3><div class="inv-list">';
    for (const s of QUESTS.side) {
      const st = qs.side[s.id] || {};
      html += `<div class="inv-item ${st.done ? 'owned' : st.active ? 'sel' : 'locked'}"><b>${s.name}</b><span>${st.done ? 'complete' : st.active ? s.desc : 'undiscovered'}</span></div>`;
    }
    html += '</div>';
    el.innerHTML = html;
  }

  // ---------------- shop / forge ----------------
  shop(stock, onBuy) {
    this._modal('Merchant', () => {
      let html = '<div class="inv-list">';
      for (const it of stock) {
        html += `<button class="inv-item" data-buy="${it.id}"><b>${it.name}</b><span>${it.desc || ''} · ${it.price}g</span></button>`;
      }
      html += '</div>';
      return html;
    }, body => {
      body.querySelectorAll('[data-buy]').forEach(b => b.addEventListener('click', () => {
        const it = stock.find(s => s.id === b.dataset.buy);
        if (onBuy(it)) { this.game.audio.sfx('gold'); this.toast('Bought', it.name, 'loot', 1500); }
        else this.toast('Not enough coin', it.name, 'warn', 1500);
      }));
    });
  }
  forge(upgrades, onUpgrade) {
    this._modal('Smithy', () => {
      let html = '<div class="inv-list">';
      for (const u of upgrades) {
        html += `<button class="inv-item" data-up="${u.id}"><b>${u.name} +${u.level}</b><span>${u.cost}g ${u.ore ? '+ ' + u.ore + ' ore' : ''} → DMG +12%</span></button>`;
      }
      html += '</div>';
      return html;
    }, body => {
      body.querySelectorAll('[data-up]').forEach(b => b.addEventListener('click', () => {
        const u = upgrades.find(x => x.id === b.dataset.up);
        if (onUpgrade(u)) { this.game.audio.sfx('chestOpen'); this.toast('Forged', u.name + ' +' + (u.level + 1), 'loot', 1800); this.forge(upgrades, onUpgrade); }
        else this.toast('Cannot afford', '', 'warn', 1500);
      }));
    });
  }
  _modal(title, bodyFn, afterFn) {
    let m = $('modal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'modal';
      m.innerHTML = '<div class="modal-box"><header><b id="modal-title"></b><button id="modal-close">×</button></header><div id="modal-body"></div></div>';
      document.body.appendChild(m);
      m.querySelector('#modal-close').addEventListener('click', () => { m.classList.add('hidden'); this.game.audio.sfx('uiBack'); });
    }
    m.classList.remove('hidden');
    $('modal-title').textContent = title;
    const body = $('modal-body');
    body.innerHTML = bodyFn();
    afterFn?.(body);
  }
  closeModal() { $('modal')?.classList.add('hidden'); }

  // ---------------- end screens ----------------
  gameOver(stats, onRetry, onMenu) {
    $('go-stats').innerHTML = stats;
    $('btn-go').onclick = onRetry;
    $('btn-go-menu').onclick = onMenu;
    this.showScreen('gameover');
  }
  victory(stats) {
    $('vic-stats').innerHTML = stats;
    this.showScreen('victory');
  }
  _syncSettings() {
    const s = this.game.settings;
    const setR = (id, v) => { const el = $(id); if (el) { el.value = Math.round(v * 100); $(id + '-val').textContent = Math.round(v * 100) + '%'; } };
    setR('set-master', s.master); setR('set-music', s.music); setR('set-sfx', s.sfx); setR('set-shake', s.shake);
    if ($('set-quality')) $('set-quality').value = s.quality;
    if ($('set-difficulty')) $('set-difficulty').value = s.difficulty;
    if ($('set-damage')) $('set-damage').value = s.showDamage ? 'on' : 'off';
  }
}