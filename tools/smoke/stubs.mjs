// ============================================================
// stubs.mjs — minimal DOM/window stubs so the real game modules
// run headlessly under Node with @napi-rs/canvas for baking.
// ============================================================
import { createCanvas } from '@napi-rs/canvas';

export function makeCanvas(w = 300, h = 150) {
  const cv = createCanvas(w, h);
  cv.style = {};
  cv.addEventListener = () => {};
  cv.removeEventListener = () => {};
  cv.getBoundingClientRect = () => ({ left: 0, top: 0, width: w, height: h, right: w, bottom: h });
  return cv;
}

export class StubEl {
  constructor(id = '') {
    this.id = id;
    this.style = {};
    this.dataset = {};
    this.children = [];
    this.textContent = '';
    this._innerHTML = '';
    this.value = '';
    this.checked = false;
    this.offsetWidth = 100;
    this.classList = {
      _s: new Set(),
      add: (...c) => c.forEach(x => this.classList._s.add(x)),
      remove: (...c) => c.forEach(x => this.classList._s.delete(x)),
      toggle: (c, f) => { if (f === undefined) { this.classList._s.has(c) ? this.classList._s.delete(c) : this.classList._s.add(c); } else if (f) this.classList._s.add(c); else this.classList._s.delete(c); },
      contains: c => this.classList._s.has(c),
    };
  }
  set innerHTML(v) { this._innerHTML = v; this.children = []; }
  get innerHTML() { return this._innerHTML; }
  appendChild(c) { this.children.push(c); return c; }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); }
  remove() {}
  addEventListener() {}
  removeEventListener() {}
  querySelector() { return new StubEl(); }
  querySelectorAll() { return []; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 40 }; }
  focus() {}
  click() {}
}

export function installGlobals() {
  const els = new Map();
  const gameCanvas = makeCanvas(1280, 720);
  const createCanvasEl = makeCanvas(220, 300);
  els.set('game', gameCanvas);
  els.set('create-canvas', createCanvasEl);

  const document = {
    createElement(tag) {
      if (tag === 'canvas') return makeCanvas();
      return new StubEl();
    },
    createElementNS(ns, tag) {
      if (tag === 'canvas' || tag === 'svg') return makeCanvas();
      return new StubEl();
    },
    getElementById(id) {
      if (!els.has(id)) els.set(id, new StubEl(id));
      return els.get(id);
    },
    querySelector() { return new StubEl(); },
    querySelectorAll() { return []; },
    body: new StubEl('body'),
    documentElement: new StubEl('html'),
    addEventListener() {},
    removeEventListener() {},
  };

  const store = new Map();
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
    clear: () => store.clear(),
  };

  globalThis.document = document;
  globalThis.localStorage = localStorage;
  globalThis.window = globalThis;
  globalThis.innerWidth = 1280;
  globalThis.innerHeight = 720;
  globalThis.devicePixelRatio = 1;
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.requestAnimationFrame = () => 0;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  if (!globalThis.navigator) {
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node', maxTouchPoints: 0 }, configurable: true });
  }
  return { document, els, gameCanvas, createCanvasEl };
}

export function methodStub(obj, name) {
  if (typeof obj[name] !== 'function') obj[name] = () => {};
}