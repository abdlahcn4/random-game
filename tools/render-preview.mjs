// ============================================================
// render-preview.mjs — headless PNG renderer for visual QA.
// Usage: node tools/render-preview.mjs [region] [outfile]
// ============================================================
import { installGlobals } from './smoke/stubs.mjs';
import { writeFileSync } from 'node:fs';

const region = process.argv[2] || 'village';
const out = process.argv[3] || '/tmp/claws-shots/preview.png';

const { gameCanvas } = installGlobals();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { Game } = await import('../src/game.js');

const game = new Game(gameCanvas);
await game.init();
game.startNewGame({ name: 'Preview', origin: 'swordsmith' });
let guard = 0;
while (game.ui._dlg && guard++ < 30) game.ui._dlgNext();
if (region !== 'village') {
  game.gotoRegion(region);
  await sleep(1500);
}
const p = game.player;
p.pos.set(game.world.level.spawn.x + 6, game.world.level.spawn.y + 1);
game.gfx.cam.snapTo(p.pos.x, p.pos.y + 2.4);
for (let i = 0; i < 90; i++) game.frame(1 / 60);
game.frame(1 / 60);
writeFileSync(out, gameCanvas.encodeSync('png'));
console.log('wrote ' + out + ' (' + region + ')');