// ============================================================
// main.js — entry point for SHADOWS OF THE FORGOTTEN EMPIRE
// Boots the Game, restores saved settings, and surfaces any
// fatal startup error on the loading screen instead of dying
// silently in the console.
// ============================================================
import { DEFAULT_SETTINGS, loadSettings } from './save.js';
import { Game } from './game.js';

function fatal(err) {
  console.error('[SOTE] fatal boot error:', err);
  const screen = document.getElementById('screen-loading');
  const fill = document.getElementById('loading-fill');
  const tip = document.getElementById('loading-tip');
  if (screen) screen.classList.remove('hidden');
  if (fill) { fill.style.width = '100%'; fill.style.background = '#8e2a2a'; }
  if (tip) tip.textContent = 'The spirits refused to answer — ' +
    (err && err.message ? err.message : String(err)) +
    '. Try reloading the page, or open the game in a modern browser with WebGL enabled.';
}

async function boot() {
  // show the loading veil immediately so the player sees progress, not a blank page
  document.getElementById('screen-loading').classList.remove('hidden');

  try {
    const canvas = document.getElementById('game-canvas');
    if (!canvas) throw new Error('the game canvas is missing from the page');

    // fail fast with a readable message when WebGL is unavailable
    const probe = document.createElement('canvas');
    if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) {
      throw new Error('WebGL is not available in this browser');
    }

    const game = new Game(canvas);
    // saved settings win over defaults; unknown keys are ignored by applySettings
    game.settings = Object.assign({}, DEFAULT_SETTINGS, loadSettings());
    window.game = game; // debug handle

    await game.init();          // builds renderer, world, weather, UI; ends on the menu
    game.applySettings(game.settings);

    // browsers keep AudioContext suspended until a user gesture — unlock on the
    // first press anywhere (menu buttons live outside the canvas)
    const unlock = () => { game.audio.init(); game.audio.resume(); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    window.addEventListener('touchstart', unlock, { passive: true });

    game.ui.setLoading(false);
    game.ui.showScreen('menu');
    console.log(
      '%c影 SHADOWS OF THE FORGOTTEN EMPIRE %c— the empire remembers.',
      'color:#d4af37;font-weight:bold;font-size:14px',
      'color:#8a8f98;font-style:italic'
    );
  } catch (err) {
    fatal(err);
  }
}

// last-resort net: surface even async errors that escape boot()
window.addEventListener('error', e => { if (!window.game || !window.game.renderer) fatal(e.error || e.message); });

boot();