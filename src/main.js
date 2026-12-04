// ============================================================
// main.js — boot: canvas setup + game construction.
// ============================================================
import { Game } from './game.js';

const canvas = document.getElementById('game');
const boot = document.getElementById('boot');

async function main() {
  const game = new Game(canvas);
  window.__GAME = game;
  await game.init();
  if (boot) boot.classList.add('hidden');
}

main().catch(err => {
  console.error('Boot failed:', err);
  const l = document.getElementById('boot-label');
  if (l) l.textContent = 'Boot failed — see console';
});