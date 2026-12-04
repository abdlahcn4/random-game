// ============================================================
// props.js — side-view scenery bakery: houses, torii, bamboo,
// temple halls, ice, castle walls, chests, coins, hazards…
// Each prop paints into an art-px canvas (16 art-px = 1 world unit).
// ============================================================
import { css, shadeHex } from './vec.js';
import { TAU } from './util.js';
import { ART_PER_UNIT } from './sprites.js';

function P(ctx, x, y, w, h, c) { ctx.fillStyle = css(c); ctx.fillRect(x | 0, y | 0, Math.max(1, w | 0), Math.max(1, h | 0)); }
function ell(ctx, cx, cy, rx, ry, c) {
  ctx.fillStyle = css(c);
  for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
    const t = 1 - (y * y) / (ry * ry);
    if (t <= 0) continue;
    const w = Math.ceil(rx * Math.sqrt(t));
    ctx.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2, 1);
  }
}
function line(ctx, x0, y0, x1, y1, c, w = 1) {
  const dx = x1 - x0, dy = y1 - y0;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  ctx.fillStyle = css(c);
  for (let i = 0; i <= n; i++) ctx.fillRect((x0 + dx * i / n) | 0, (y0 + dy * i / n) | 0, w, w);
}

const _cache = new Map();

// ------------------------------------------------------------
// prop registry: name -> {aw, ah, frames, paint(ctx, f)}
// ------------------------------------------------------------
export const PROPS = {
  house: { aw: 74, ah: 62, paint(c, f) {
    const w = 74, h = 62;
    P(c, 4, 22, w - 8, h - 22, 0x8a7458);                       // walls
    for (let r = 0; r < 5; r++) P(c, 4, 24 + r * 7, w - 8, 1, 0x6e5c44);
    P(c, 0, 8, w, 16, 0x4a4a52);                                // roof
    P(c, 4, 4, w - 8, 6, 0x5a5a64);
    P(c, 0, 22, w, 3, 0x3a3a40);
    P(c, 10, 30, 12, 14, 0x3a2c1c); P(c, 11, 31, 10, 12, 0x54402a);   // door
    P(c, 34, 30, 12, 10, 0x2a2418); P(c, 35, 31, 10, 8, 0xd8b060);    // lit window
    P(c, 54, 30, 12, 10, 0x2a2418);
    P(c, 4, h - 4, w - 8, 4, 0x4a3c28);
  } },
  houseBurnt: { aw: 74, ah: 56, paint(c) {
    const w = 74, h = 56;
    P(c, 4, 24, w - 8, h - 24, 0x2e2620);
    for (let i = 0; i < 5; i++) P(c, 6 + i * 14, 10 + (i % 3) * 6, 3, 18, 0x1e1812);
    P(c, 0, 20, 26, 8, 0x241c16); P(c, 48, 16, 26, 10, 0x241c16);
    P(c, 20, 34, 14, 12, 0x120e0a);
    P(c, 44, 36, 16, 10, 0x120e0a);
    ell(c, 30, h - 2, 20, 3, 0x3a322a);
  } },
  torii: { aw: 56, ah: 52, paint(c) {
    P(c, 6, 10, 44, 5, 0xb03020); P(c, 2, 4, 52, 5, 0xc03828);       // kasagi
    P(c, 8, 15, 40, 3, 0x902818);
    P(c, 10, 10, 5, 42, 0xb03020); P(c, 41, 10, 5, 42, 0xb03020);    // pillars
    P(c, 9, 50, 7, 2, 0x3a2018); P(c, 40, 50, 7, 2, 0x3a2018);
    P(c, 26, 15, 4, 8, 0x902818);
  } },
  shrineCp: { aw: 60, ah: 66, paint(c, f) {
    // checkpoint shrine: small hall + glowing seal (pulse via f)
    P(c, 8, 26, 44, 34, 0x6e5c44);
    P(c, 4, 12, 52, 14, 0x4a4a52); P(c, 8, 8, 44, 6, 0x5a5a64);
    P(c, 20, 36, 20, 24, 0x2a2018);
    const glow = .5 + .5 * Math.sin(f * TAU / 4);
    ell(c, 30, 46, 7, 8, `rgba(120,220,240,${.25 + glow * .3})`);
    P(c, 27, 40, 6, 12, 0x88d8e8); P(c, 25, 44, 10, 4, 0x88d8e8);
    P(c, 8, 58, 44, 4, 0x4a3c28);
  }, frames: 4 },
  lanternStone: { aw: 22, ah: 40, paint(c) {
    P(c, 8, 22, 6, 16, 0x7a7a72); P(c, 4, 36, 14, 4, 0x6a6a62);
    P(c, 4, 12, 14, 10, 0x8a8a80); P(c, 6, 14, 10, 6, 0xffd88a);
    P(c, 2, 8, 18, 5, 0x7a7a72); P(c, 6, 4, 10, 4, 0x8a8a80);
  } },
  torch: { aw: 14, ah: 30, paint(c, f) {
    P(c, 6, 10, 3, 18, 0x4a3626);
    const s = (f | 0) % 2;
    ell(c, 7, 8, 4 - s, 5 + s, 0xff8833);
    ell(c, 7, 7, 2.4, 3.4, 0xffcc66);
    ell(c, 7, 6, 1.2, 2, 0xfff0c0);
  }, frames: 2 },
  campfire: { aw: 30, ah: 22, paint(c, f) {
    const s = f % 4;
    P(c, 4, 16, 22, 4, 0x4a3626); P(c, 8, 14, 14, 3, 0x3a2a1c);
    ell(c, 15, 10 - s * .5, 6 - (s % 2), 7 + s, 0xff7722);
    ell(c, 15, 9 - s * .5, 3.6, 4.6, 0xffaa44);
    ell(c, 15, 8, 1.8, 2.6, 0xffe9b0);
    P(c, 12 - s, 2, 1.4, 2, 0xffcc88); P(c, 18 + (s % 2), 3, 1.2, 1.6, 0xffbb66);
  }, frames: 4 },
  bambooCluster: { aw: 34, ah: 96, paint(c) {
    for (let i = 0; i < 4; i++) {
      const x = 4 + i * 8;
      P(c, x, 6, 3, 88, i % 2 ? 0x5a8a3a : 0x4a7a32);
      for (let s = 0; s < 6; s++) P(c, x - 1, 14 + s * 14, 5, 1.6, 0x3a6228);
      P(c, x - 4, 4 + (i % 2) * 6, 10, 3, 0x6a9a44);
      P(c, x + 2, 10 + (i % 3) * 5, 9, 2.6, 0x5a8a3a);
    }
  } },
  pine: { aw: 44, ah: 74, paint(c) {
    P(c, 19, 52, 6, 22, 0x4a3626);
    for (let r = 0; r < 4; r++) {
      const w = 20 - r * 4;
      P(c, 22 - w, 14 + r * 11, w * 2, 12, r % 2 ? 0x2a4a30 : 0x33573a);
    }
    P(c, 20, 6, 4, 10, 0x2a4a30);
  } },
  snowPine: { aw: 44, ah: 74, paint(c) {
    P(c, 19, 52, 6, 22, 0x3a2c20);
    for (let r = 0; r < 4; r++) {
      const w = 20 - r * 4;
      P(c, 22 - w, 14 + r * 11, w * 2, 12, r % 2 ? 0x2a4a3a : 0x33574a);
      P(c, 22 - w, 14 + r * 11, w * 2, 3, 0xe8f0f6);
    }
    P(c, 20, 6, 4, 10, 0x2a4a3a); P(c, 20, 6, 4, 3, 0xe8f0f6);
  } },
  sakura: { aw: 64, ah: 66, paint(c) {
    P(c, 28, 38, 7, 28, 0x4a3226);
    line(c, 30, 40, 16, 26, 0x4a3226, 3); line(c, 34, 40, 48, 24, 0x4a3226, 3);
    ell(c, 32, 22, 26, 16, 0xe8a8c0);
    ell(c, 18, 26, 12, 9, 0xf0bcd0); ell(c, 46, 24, 12, 9, 0xe098b4);
    ell(c, 32, 14, 16, 8, 0xf4c8d8);
    P(c, 24, 20, 2, 2, 0xf8dce8); P(c, 40, 28, 2, 2, 0xf8dce8);
  } },
  deadTree: { aw: 48, ah: 62, paint(c) {
    P(c, 21, 30, 6, 32, 0x2e2620);
    line(c, 23, 32, 8, 14, 0x2e2620, 3); line(c, 25, 32, 40, 12, 0x2e2620, 3);
    line(c, 8, 14, 4, 6, 0x2e2620, 2); line(c, 40, 12, 44, 4, 0x2e2620, 2);
    line(c, 24, 30, 24, 10, 0x2e2620, 2);
  } },
  iceTree: { aw: 40, ah: 60, paint(c) {
    P(c, 17, 34, 6, 26, 0x3a3226);
    line(c, 19, 36, 8, 20, 0xbfe0ee, 3); line(c, 21, 36, 32, 18, 0xbfe0ee, 3);
    ell(c, 20, 16, 14, 10, 0xd8ecf4); ell(c, 20, 12, 9, 6, 0xeaf6fa);
  } },
  rock: { aw: 30, ah: 20, paint(c) {
    ell(c, 15, 13, 13, 7, 0x6a6a64); ell(c, 12, 10, 7, 4, 0x7c7c74); P(c, 4, 17, 22, 3, 0x565650);
  } },
  snowRock: { aw: 30, ah: 20, paint(c) {
    ell(c, 15, 13, 13, 7, 0x8a9aa4); ell(c, 12, 9, 8, 4, 0xe8f0f6); P(c, 4, 17, 22, 3, 0x7a8a94);
  } },
  iceShard: { aw: 18, ah: 40, paint(c) {
    P(c, 7, 4, 4, 34, 0xa8d4e8); P(c, 4, 14, 3, 24, 0x8ec0d8); P(c, 12, 18, 3, 20, 0x8ec0d8);
    P(c, 8, 6, 2, 10, 0xd8f0f8);
  } },
  bush: { aw: 26, ah: 16, paint(c) {
    ell(c, 13, 10, 11, 6, 0x3a5a30); ell(c, 8, 8, 6, 4, 0x46683a); ell(c, 18, 8, 6, 4, 0x33512a);
    P(c, 10, 6, 1.6, 1.6, 0xc85a7a); P(c, 16, 8, 1.6, 1.6, 0xc85a7a);
  } },
  snowBush: { aw: 26, ah: 16, paint(c) {
    ell(c, 13, 10, 11, 6, 0x4a6a5a); ell(c, 10, 7, 7, 3.4, 0xe8f0f6); ell(c, 18, 8, 5, 3, 0xdce8f0);
  } },
  grassTuft: { aw: 14, ah: 10, paint(c) {
    line(c, 3, 9, 2, 2, 0x5a7a40, 1.4); line(c, 6, 9, 6, 1, 0x6a8a4a, 1.4); line(c, 9, 9, 11, 3, 0x5a7a40, 1.4);
  } },
  reeds: { aw: 16, ah: 22, paint(c) {
    line(c, 4, 21, 3, 4, 0x6a7a4a, 1.4); line(c, 8, 21, 9, 2, 0x7a8a54, 1.4); line(c, 12, 21, 13, 6, 0x6a7a4a, 1.4);
    P(c, 8, 1, 2, 4, 0x8a6a3a);
  } },
  fence: { aw: 40, ah: 20, paint(c) {
    P(c, 2, 4, 3, 16, 0x5a4632); P(c, 18, 4, 3, 16, 0x5a4632); P(c, 34, 4, 3, 16, 0x5a4632);
    P(c, 0, 7, 40, 3, 0x6a543c); P(c, 0, 13, 40, 3, 0x6a543c);
  } },
  crate: { aw: 22, ah: 20, paint(c) {
    P(c, 1, 2, 20, 18, 0x6a5236); P(c, 1, 2, 20, 2, 0x7a6242);
    line(c, 2, 3, 20, 19, 0x54402a, 2); line(c, 20, 3, 2, 19, 0x54402a, 2);
    P(c, 1, 18, 20, 2, 0x4a3826);
  } },
  barrel: { aw: 18, ah: 22, paint(c) {
    P(c, 2, 2, 14, 20, 0x6a4e30); P(c, 4, 1, 10, 22, 0x7a5c3a);
    P(c, 2, 6, 14, 2, 0x3a2c1c); P(c, 2, 15, 14, 2, 0x3a2c1c);
  } },
  chestClosed: { aw: 26, ah: 20, paint(c) {
    P(c, 2, 8, 22, 12, 0x6a4e30); P(c, 2, 4, 22, 6, 0x7a5c3a);
    P(c, 2, 8, 22, 2, 0x4a3826); P(c, 11, 8, 4, 6, 0xd4a94e); P(c, 12, 10, 2, 2, 0x8a6a2a);
    P(c, 2, 18, 22, 2, 0x4a3826);
  } },
  chestOpen: { aw: 26, ah: 24, paint(c) {
    P(c, 2, 10, 22, 14, 0x6a4e30); P(c, 2, 2, 22, 5, 0x54402a);
    P(c, 4, 8, 18, 4, 0xffd88a); P(c, 6, 6, 14, 3, 0xffe9b0);
    P(c, 2, 22, 22, 2, 0x4a3826);
  } },
  forge: { aw: 52, ah: 46, paint(c, f) {
    P(c, 6, 18, 40, 28, 0x5a5048); P(c, 6, 18, 40, 3, 0x6a6058);
    P(c, 34, 2, 10, 18, 0x4a4038); P(c, 33, 0, 12, 4, 0x5a5048);
    const s = (f | 0) % 4;
    P(c, 14, 26, 18, 12, 0x2a1408);
    ell(c, 23, 32, 8 - (s % 2), 5 + (s % 2), 0xff6622);
    ell(c, 23, 31, 4.6, 3, 0xffaa44); ell(c, 23, 30, 2.2, 1.6, 0xffe9b0);
    P(c, 12, 40, 22, 3, 0x3a322a);
    P(c, 40, 24, 8, 3, 0x6a6a64);
  }, frames: 4 },
  stall: { aw: 56, ah: 44, paint(c) {
    P(c, 4, 18, 48, 20, 0x6a5236);
    P(c, 0, 8, 56, 10, 0xb03020); for (let i = 0; i < 7; i++) P(c, 2 + i * 8, 8, 4, 10, 0xe8e0d0);
    P(c, 2, 4, 52, 5, 0x8a2018);
    P(c, 8, 24, 10, 8, 0x8a6a3a); P(c, 22, 24, 10, 8, 0x6a8a4a); P(c, 36, 24, 10, 8, 0xc85a4a);
    P(c, 4, 36, 48, 4, 0x4a3826);
  } },
  templeGate: { aw: 96, ah: 92, paint(c) {
    P(c, 8, 16, 80, 8, 0x8a1a1a); P(c, 2, 6, 92, 9, 0xa02020);
    P(c, 4, 0, 88, 6, 0x2a2020);
    P(c, 14, 16, 8, 76, 0x8a1a1a); P(c, 74, 16, 8, 76, 0x8a1a1a);
    P(c, 12, 90, 12, 2, 0x3a1410); P(c, 72, 90, 12, 2, 0x3a1410);
    P(c, 44, 24, 8, 12, 0xa02020);
    P(c, 20, 34, 56, 4, 0x8a1a1a);
  } },
  templeHall: { aw: 110, ah: 84, paint(c) {
    P(c, 6, 30, 98, 54, 0x7a2018);
    for (let r = 0; r < 5; r++) P(c, 6, 34 + r * 10, 98, 1.4, 0x5e1812);
    P(c, 0, 12, 110, 18, 0x2a2020); P(c, 8, 4, 94, 10, 0x3a2c2c);
    P(c, 0, 28, 110, 4, 0x1e1616);
    P(c, 24, 44, 18, 40, 0x2a1410); P(c, 68, 44, 18, 40, 0x2a1410);
    P(c, 26, 46, 14, 36, 0x4a2418); P(c, 70, 46, 14, 36, 0x4a2418);
    P(c, 50, 40, 10, 14, 0xd4a94e); P(c, 52, 42, 6, 10, 0x8a1a1a);
    P(c, 6, 80, 98, 4, 0x3a2420);
  } },
  pillar: { aw: 20, ah: 70, paint(c) {
    P(c, 4, 6, 12, 62, 0x8a1a1a); P(c, 2, 2, 16, 6, 0x6a1410); P(c, 2, 64, 16, 6, 0x6a1410);
    P(c, 6, 10, 3, 54, 0xa02828);
  } },
  statueFox: { aw: 26, ah: 40, paint(c) {
    P(c, 6, 26, 14, 14, 0x7a7a72); P(c, 4, 38, 18, 2, 0x6a6a62);
    ell(c, 13, 22, 7, 6, 0x8a8a80);
    P(c, 9, 10, 4, 8, 0x8a8a80); P(c, 15, 10, 4, 8, 0x8a8a80);
    P(c, 10, 6, 3, 6, 0xc8321e); P(c, 15, 6, 3, 6, 0xc8321e);
    P(c, 10, 18, 2, 2, 0x565650);
  } },
  banner: { aw: 16, ah: 54, paint(c, f) {
    P(c, 6, 2, 3, 52, 0x4a3626);
    const s = Math.sin((f || 0) * TAU / 4) * 1.5;
    P(c, 9, 6, 6, 34, 0x8a1a1a); P(c, 9 + s, 6, 2, 34, 0xa02828);
    P(c, 10, 12, 4, 4, 0xe8e0d0);
  }, frames: 4 },
  nobori: { aw: 14, ah: 46, paint(c, f) {
    P(c, 2, 2, 2.6, 44, 0x5a4632);
    const s = Math.sin((f || 0) * TAU / 4);
    P(c, 4, 4, 8, 26, 0x2a2a34); P(c, 4 + s * .6, 4, 3, 26, 0x3a3a4a);
    P(c, 6, 10, 4, 4, 0xc8321e);
  }, frames: 4 },
  castleWall: { aw: 64, ah: 74, paint(c) {
    for (let r = 0; r < 11; r++) for (let i = 0; i < 4; i++) {
      P(c, i * 16 + (r % 2) * 8, r * 6.4 + 10, 15, 6, (r + i) % 3 ? 0x565650 : 0x4a4a44);
    }
    for (let i = 0; i < 4; i++) P(c, i * 16 + 2, 4, 10, 8, 0x62625c);
    P(c, 0, 70, 64, 4, 0x3e3e38);
  } },
  castleGate: { aw: 72, ah: 88, paint(c) {
    for (let r = 0; r < 12; r++) for (let i = 0; i < 4; i++) P(c, i * 18 + (r % 2) * 9, r * 6.6 + 8, 17, 6, (r + i) % 3 ? 0x565650 : 0x4a4a44);
    P(c, 18, 34, 36, 54, 0x2e2620);
    for (let i = 0; i < 5; i++) P(c, 20 + i * 7, 36, 5, 52, 0x4a3626);
    P(c, 18, 34, 36, 4, 0x3a322a);
    for (let i = 0; i < 4; i++) P(c, i * 18 + 4, 2, 10, 8, 0x62625c);
    P(c, 8, 26, 10, 12, 0x2a2418); P(c, 54, 26, 10, 12, 0x2a2418);
  } },
  tower: { aw: 52, ah: 108, paint(c) {
    for (let r = 0; r < 13; r++) for (let i = 0; i < 3; i++) P(c, i * 17 + (r % 2) * 8 + 2, r * 7 + 16, 16, 6.4, (r + i) % 3 ? 0x565650 : 0x4a4a44);
    P(c, 0, 8, 52, 10, 0x2a2a30); P(c, 4, 2, 44, 8, 0x34343a);
    P(c, 8, 20, 8, 12, 0x1e1a14); P(c, 34, 20, 8, 12, 0x1e1a14);
    P(c, 20, 44, 10, 14, 0x1e1a14);
    P(c, 0, 104, 52, 4, 0x3e3e38);
  } },
  keep: { aw: 130, ah: 150, paint(c) {
    for (let t = 0; t < 3; t++) {
      const w = 110 - t * 26, x = (130 - w) / 2, y = 96 - t * 34;
      P(c, x, y, w, 36, t % 2 ? 0x4a4a44 : 0x565650);
      P(c, x - 6, y - 8, w + 12, 10, 0x2a2a30);
      for (let i = 0; i < 3; i++) P(c, x + 12 + i * (w - 30) / 2, y + 8, 10, 14, 0xd8a040);
    }
    P(c, 40, 0, 50, 12, 0x2a2a30); P(c, 46, -0 + 4, 38, 8, 0x34343a);
    P(c, 50, 96, 30, 54, 0x2e2620);
    for (let i = 0; i < 4; i++) P(c, 52 + i * 7, 98, 5, 52, 0x4a3626);
  } },
  monolith: { aw: 24, ah: 52, paint(c) {
    P(c, 4, 4, 16, 46, 0x2a2430); P(c, 6, 2, 12, 6, 0x342c3c);
    P(c, 8, 14, 8, 2, 0x6a4aaa); P(c, 8, 22, 8, 2, 0x6a4aaa); P(c, 10, 30, 4, 8, 0x6a4aaa);
    P(c, 2, 48, 20, 4, 0x201a26);
  } },
  shadowCrystal: { aw: 20, ah: 36, paint(c, f) {
    const s = .6 + .4 * Math.sin((f || 0) * TAU / 4);
    P(c, 7, 6, 6, 28, 0x3a1420); P(c, 4, 14, 4, 20, 0x2e1018); P(c, 12, 18, 4, 16, 0x2e1018);
    ell(c, 10, 8, 4 * s, 6 * s, `rgba(200,50,30,${.4 + s * .4})`);
  }, frames: 4 },
  boneTree: { aw: 44, ah: 58, paint(c) {
    P(c, 19, 28, 6, 30, 0xd8d2c2);
    line(c, 21, 30, 8, 12, 0xd8d2c2, 2.4); line(c, 23, 30, 36, 10, 0xd8d2c2, 2.4);
    line(c, 8, 12, 4, 4, 0xc8c2b2, 1.6); line(c, 36, 10, 40, 2, 0xc8c2b2, 1.6);
  } },
  gravestone: { aw: 18, ah: 24, paint(c) {
    ell(c, 9, 8, 6, 5, 0x7a7a72); P(c, 3, 8, 12, 14, 0x7a7a72); P(c, 2, 20, 14, 3, 0x62625c);
    P(c, 6, 10, 6, 2, 0x5a5a54); P(c, 6, 14, 6, 2, 0x5a5a54);
  } },
  spikes: { aw: 32, ah: 14, paint(c) {
    for (let i = 0; i < 5; i++) { P(c, 1 + i * 6, 6, 4, 8, 0x6a6a64); P(c, 2 + i * 6, 2, 2, 6, 0x8a8a84); }
    P(c, 0, 12, 32, 2, 0x4a4a44);
  } },
  portal: { aw: 40, ah: 56, paint(c, f) {
    const s = f % 4;
    ell(c, 20, 28, 14, 24, 0x1a2430);
    ell(c, 20, 28, 11 - (s % 2), 21, 0x2a4a6a);
    ell(c, 20, 28, 7, 15, 0x4a8ab0);
    ell(c, 20, 28, 3.6, 9, 0x88d8e8);
    P(c, 18, 4 + s, 4, 3, 0x88d8e8); P(c, 14, 48 - s, 3, 2, 0x66b8d0);
  }, frames: 4 },
  trapCage: { aw: 30, ah: 34, paint(c) {
    P(c, 2, 4, 26, 28, 0x1e1a14);
    for (let i = 0; i < 5; i++) P(c, 4 + i * 5, 4, 2, 28, 0x5a4632);
    P(c, 2, 2, 26, 4, 0x4a3826); P(c, 2, 30, 26, 4, 0x4a3826);
    P(c, 12, 0, 6, 4, 0x6a543c);
  } },
  cat: { aw: 18, ah: 16, frames: 2, paint(c, f) {
    const t = f % 2;
    // sitting silhouette, tail flick
    ell(c, 8, 11, 5, 4, 0x1e1a16);
    ell(c, 11, 6.5, 3.2, 3, 0x24201a);
    P(c, 9, 3, 2, 3, 0x1e1a16); P(c, 12.4, 3, 2, 3, 0x1e1a16);   // ears
    P(c, 10, 6, 1.2, 1.2, 0xd8c860); P(c, 12.4, 6, 1.2, 1.2, 0xd8c860);  // eyes
    if (t) { line(c, 4, 11, 1, 6, 0x1e1a16, 1.6); line(c, 1, 6, 3, 4, 0x1e1a16, 1.4); }
    else { line(c, 4, 11, 1.5, 8, 0x1e1a16, 1.6); }
    P(c, 5, 14, 8, 1.6, 0x16130f);
  } },
  dirtMound: { aw: 22, ah: 12, paint(c, f) {
    ell(c, 11, 9, 9, 4.5, 0x4a3a28);
    ell(c, 11, 7.5, 6.5, 3.2, 0x5a4832);
    P(c, 7, 5.5, 2, 1.4, 0x6a563c); P(c, 13, 6.5, 1.6, 1.2, 0x3a2c1e);
    line(c, 16, 4, 19, 1, 0x8a7a5a, 1.2);   // little shovel
    P(c, 18, .5, 2.6, 2.2, 0x9aa0a8);
  } },
  bladePickup: { aw: 16, ah: 30, frames: 2, paint(c, f) {
    const bob = f % 2;
    // sword planted point-down, glowing
    P(c, 7, 4 + bob * 0, 2, 18, 0xd8dce2);
    P(c, 6.2, 4, 3.6, 2, 0xd4a94e);          // guard
    P(c, 6.8, 0, 2.4, 4.4, 0x2a1c14);        // hilt
    P(c, 6.2, 21, 3.6, 2.4, 0xaab4c0);       // tip shine
    line(c, 8, 6, 8, 20, 0xffffff, .6);
  } },
  coin: { aw: 12, ah: 12, paint(c, f) {
    const w = [10, 6, 2.4, 6][f % 4];
    ell(c, 6, 6, w / 2, 5, 0xd4a94e);
    ell(c, 6, 6, w / 2 - 1.4, 3.4, 0xf0cc70);
    if (w > 4) P(c, 5, 4, 2, 4, 0xb08830);
  }, frames: 4 },
  gem: { aw: 12, ah: 12, paint(c, f) {
    const s = f % 4;
    P(c, 3, 3, 6, 6, 0x66d9e8); P(c, 4, 2, 4, 8, 0x88e8f4); P(c, 2, 4, 8, 4, 0x88e8f4);
    P(c, 4, 3, 2, 2, 0xd8f8ff);
    if (s === 0) P(c, 9, 1, 2, 2, 0xffffff);
  }, frames: 4 },
  signPost: { aw: 20, ah: 26, paint(c) {
    P(c, 8, 8, 3, 18, 0x5a4632); P(c, 2, 2, 16, 10, 0x6a543c);
    P(c, 4, 5, 12, 1.6, 0x4a3826); P(c, 4, 8, 9, 1.6, 0x4a3826);
  } },
  well: { aw: 34, ah: 30, paint(c) {
    ell(c, 17, 16, 14, 7, 0x6a6a64); ell(c, 17, 15, 10, 5, 0x1e2a34);
    P(c, 4, 16, 26, 12, 0x7a7a72); P(c, 4, 16, 26, 2, 0x8a8a82);
    P(c, 6, 2, 3, 16, 0x5a4632); P(c, 25, 2, 3, 16, 0x5a4632); P(c, 4, 0, 26, 4, 0x4a3826);
  } },
  cart: { aw: 40, ah: 26, paint(c) {
    P(c, 4, 8, 30, 10, 0x6a5236); P(c, 4, 8, 30, 2, 0x7a6242);
    ell(c, 12, 20, 5, 5, 0x4a3826); ell(c, 28, 20, 5, 5, 0x4a3826);
    ell(c, 12, 20, 2, 2, 0x2e2418); ell(c, 28, 20, 2, 2, 0x2e2418);
    P(c, 32, 10, 8, 2.4, 0x5a4632);
  } },
  bridge: { aw: 64, ah: 18, paint(c) {
    for (let i = 0; i < 8; i++) P(c, 2 + i * 8, 6, 7, 6, 0x6a543c);
    P(c, 0, 4, 64, 3, 0x5a4632);
    P(c, 2, 0, 3, 8, 0x4a3826); P(c, 59, 0, 3, 8, 0x4a3826);
  } },
};

export function bakeProp(name) {
  const hit = _cache.get(name);
  if (hit) return hit;
  const def = PROPS[name];
  if (!def) return null;
  const frames = def.frames || 1;
  const cv = document.createElement('canvas');
  cv.width = def.aw * frames; cv.height = def.ah;
  const ctx = cv.getContext('2d');
  for (let f = 0; f < frames; f++) {
    ctx.save();
    ctx.translate(f * def.aw, 0);
    def.paint(ctx, f);
    ctx.restore();
  }
  const entry = { cv, aw: def.aw, ah: def.ah, frames };
  _cache.set(name, entry);
  return entry;
}
export function getProp(name) { return bakeProp(name); }
export function propWorldSize(name) {
  const p = bakeProp(name);
  return p ? { w: p.aw / ART_PER_UNIT, h: p.ah / ART_PER_UNIT } : { w: 1, h: 1 };
}