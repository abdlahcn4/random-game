// ============================================================
// quests.js — main chapter/step progression + side quests.
// Tracks objectives, fires events, hands out rewards.
// ============================================================
import { QUESTS } from './data/defs.js';

export class Quests {
  constructor(game) {
    this.game = game;
    this.reset();
  }
  reset() {
    this.chapter = 0;
    this.step = 0;
    this.side = {};
    this.killsSince = 0;
    this.chestsOpened = new Set();
  }
  get main() { return QUESTS.main[this.chapter]; }
  get currentStep() {
    const m = this.main;
    return m ? m.steps[this.step] : null;
  }

  // ---- main flow ----
  advance() {
    const m = this.main;
    if (!m) return;
    this.step++;
    if (this.step >= m.steps.length) {
      this.chapter++;
      this.step = 0;
      const nm = QUESTS.main[this.chapter];
      if (nm) {
        this.game.ui.toast(nm.chapter, '', 'quest', 4200);
        this.game.audio?.sfx?.('questComplete');
        this.game.player.skillPoints += 1;
      }
    }
    this.game.ui.updateQuestTracker(this);
  }

  // ---- event hooks (called by game) ----
  onKill(defId, enemy) {
    const st = this.currentStep;
    if (st?.type === 'kill') {
      this.killsSince++;
      if (this.killsSince >= st.count) { this.killsSince = 0; this.advance(); }
      else this.game.ui.updateQuestTracker(this);
    }
  }
  onRegion(id) {
    const st = this.currentStep;
    if (st?.type === 'region' && st.target === id) this.advance();
  }
  onBoss(defId) {
    const st = this.currentStep;
    if (st?.type === 'boss' && st.target === defId) this.advance();
  }
  onChest(key) {
    const st = this.currentStep;
    if (st?.type === 'chest' && st.target === key) this.advance();
  }
  onInteract(id) {
    const st = this.currentStep;
    if (st?.type === 'interact' && st.target === id) { this.advance(); return; }
    // side quest interactions
    for (const s of QUESTS.side) {
      const t = this.side[s.id];
      if (!t || t.done) continue;
      const stepDef = s.steps.find(x => x.id === t.step && x.type === 'interact' && x.target === id);
      if (stepDef) {
        t.idx++;
        t.step = s.steps[t.idx]?.id;
        this.game.ui.toast(s.name, s.steps[t.idx] ? s.steps[t.idx].text : 'Complete!', 'quest');
        if (!s.steps[t.idx]) this._completeSide(s);
      }
    }
  }
  onDig(id) {
    for (const s of QUESTS.side) {
      const t = this.side[s.id];
      if (!t || t.done || s.steps[0].type !== 'dig') continue;
      if (s.steps.some(x => x.id === t.step && x.target === id)) {
        t.found = (t.found || 0) + 1;
        const total = s.steps.filter(x => x.type === 'dig').length;
        if (t.found >= total) { t.idx = s.steps.length - 1; t.step = s.steps[t.idx].id; this._completeSide(s); }
        else this.game.ui.toast('Buried fortune', `${t.found}/${total} coffins dug`, 'loot');
      }
    }
  }
  onItem(id) {
    const st = this.currentStep;
    if (st?.type === 'item' && st.target === id) this.advance();
    for (const s of QUESTS.side) {
      const t = this.side[s.id];
      if (!t || t.done) continue;
      const stepDef = s.steps.find(x => x.id === t.step && x.type === 'item' && x.target === id);
      if (stepDef) { t.idx++; t.step = s.steps[t.idx]?.id; this._completeSide(s); }
    }
  }
  onSecret(id) {
    const st = this.currentStep;
    if (st?.type === 'secret' && st.target === id) this.advance();
  }
  onStory() {
    const st = this.currentStep;
    if (st?.type === 'story') this.advance();
  }
  activateSide(id) {
    if (this.side[id]) return;
    const s = QUESTS.side.find(x => x.id === id);
    if (!s) return;
    this.side[id] = { active: true, done: false, idx: 0, step: s.steps[0].id };
    this.game.ui.toast('Side quest', s.name, 'quest');
    this.game.ui.updateQuestTracker(this);
  }
  _completeSide(s) {
    const t = this.side[s.id];
    t.done = true;
    this.game.ui.toast('Quest complete', s.name, 'quest', 3600);
    this.game.audio?.sfx?.('questComplete');
    const p = this.game.player;
    if (s.reward) {
      if (s.reward.xp) p.addXp(s.reward.xp);
      if (s.reward.gold) p.gold += s.reward.gold;
      if (s.reward.item) p.equipGear(s.reward.item);
    }
    this.game.ui.updateQuestTracker(this);
  }

  // ---- serialization ----
  serialize() {
    return { chapter: this.chapter, step: this.step, side: this.side, killsSince: this.killsSince, chests: [...this.chestsOpened] };
  }
  deserialize(d) {
    this.chapter = d.chapter || 0;
    this.step = d.step || 0;
    this.side = d.side || {};
    this.killsSince = d.killsSince || 0;
    this.chestsOpened = new Set(d.chests || []);
    this.game.ui.updateQuestTracker(this);
  }
}