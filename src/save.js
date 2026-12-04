// ============================================================
// save.js — localStorage persistence (saves + settings)
// ============================================================
const KEY = 'claws_save_';
const META = 'claws_meta';
const SETTINGS_KEY = 'claws_settings';

export const DEFAULT_SETTINGS = {
  master: 0.8, music: 0.65, sfx: 0.85,
  sensitivity: 1.0, invertY: false,
  quality: 'high',        // low | medium | high
  difficulty: 'normal',   // story | normal | nightmare
  showDamage: true, showFps: false, shake: 1.0,
  subtitles: true,
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { }
}

export function hasAnySave() {
  try { return !!localStorage.getItem(META); } catch { return false; }
}
export function saveGame(slot, data) {
  try {
    data.savedAt = Date.now();
    localStorage.setItem(KEY + slot, JSON.stringify(data));
    let meta = getMeta();
    meta[slot] = { name: data.player?.name || 'Ronin', level: data.player?.level || 1, savedAt: data.savedAt, playtime: data.playtime || 0, chapter: data.chapter || 1 };
    localStorage.setItem(META, JSON.stringify(meta));
    return true;
  } catch (e) { console.warn('save failed', e); return false; }
}
export function loadGame(slot) {
  try {
    const raw = localStorage.getItem(KEY + slot);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
export function deleteSave(slot) {
  try {
    localStorage.removeItem(KEY + slot);
    const meta = getMeta(); delete meta[slot];
    localStorage.setItem(META, JSON.stringify(meta));
  } catch { }
}
export function getMeta() {
  try { return JSON.parse(localStorage.getItem(META) || '{}'); } catch { return {}; }
}
export function latestSlot() {
  const meta = getMeta();
  let best = null, t = 0;
  for (const k in meta) if (meta[k].savedAt > t) { t = meta[k].savedAt; best = k; }
  return best;
}