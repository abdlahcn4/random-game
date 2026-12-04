// Universal browser stubs for headless smoke testing
const noop = () => {};

function makeCtx2d() {
  const grad = { addColorStop: noop };
  const store = {};
  return new Proxy(store, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') return () => grad;
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4), width: w || 1, height: h || 1 });
      if (k === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      if (k in t) return t[k];
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; }
  });
}

export function makeEl(tag = 'div') {
  const store = { tagName: (tag || 'div').toUpperCase(), children: [], value: '', checked: false, disabled: false };
  const handler = {
    get(t, k) {
      if (typeof k === 'symbol') return t[k];
      if (k === 'style') return (t.style ||= new Proxy({}, { get: (s, kk) => (typeof kk === 'symbol' ? undefined : ''), set: () => true }));
      if (k === 'classList') return (t.classList ||= { add: noop, remove: noop, toggle: noop, contains: () => false });
      if (k === 'dataset') return (t.dataset ||= {});
      if (k === 'children') return t.children;
      if (k === 'parentElement' || k === 'parentNode') return t.parentElement ||= makeEl('div');
      if (k === 'getContext') return (type) => (type === '2d' ? makeCtx2d() : null);
      if (k === 'querySelectorAll') return () => [];
      if (k === 'querySelector') return () => makeEl();
      if (k === 'getBoundingClientRect') return () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 });
      if (k === 'addEventListener' || k === 'removeEventListener' || k === 'appendChild' || k === 'remove' || k === 'setAttribute' || k === 'getAttribute' || k === 'focus' || k === 'click' || k === 'blur' || k === 'insertBefore' || k === 'append' || k === 'prepend' || k === 'removeChild' || k === 'scrollIntoView' || k === 'setPointerCapture' || k === 'releasePointerCapture') return t['_' + String(k)] ||= noop;
      if (k === 'width' || k === 'height') return t[k] ?? 256;
      if (k in t) return t[k];
      return undefined;
    },
    set(t, k, v) { t[k] = v; return true; },
    has() { return true; }
  };
  return new Proxy(store, handler);
}

const els = new Map();
export function installGlobals() {
  const document = {
    getElementById: (id) => { if (!els.has(id)) els.set(id, makeEl('div')); return els.get(id); },
    createElement: (tag) => makeEl(tag),
    createElementNS: (ns, tag) => makeEl(tag),
    querySelector: () => makeEl(),
    querySelectorAll: () => [],
    addEventListener: noop, removeEventListener: noop,
    body: makeEl('body'), documentElement: makeEl('html'),
    pointerLockElement: null, fullscreenElement: null, hidden: false,
    exitPointerLock: noop
  };
  const win = {
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    addEventListener: noop, removeEventListener: noop,
    requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 16),
    cancelAnimationFrame: clearTimeout,
    matchMedia: () => ({ matches: false, addEventListener: noop, addListener: noop }),
    location: { href: 'http://localhost/', protocol: 'http:' },
    navigator: { userAgent: 'node', maxTouchPoints: 0, getGamepads: () => [] },
    localStorage: (() => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), clear: () => m.clear() }; })(),
    performance: { now: () => Date.now() },
    AudioContext: undefined, webkitAudioContext: undefined,
    setTimeout, clearTimeout, setInterval, clearInterval,
    console
  };
  globalThis.document = document;
  globalThis.window = win;
  Object.defineProperty(globalThis, 'navigator', { value: win.navigator, configurable: true, writable: true });
  globalThis.localStorage = win.localStorage;
  globalThis.requestAnimationFrame = win.requestAnimationFrame;
  globalThis.cancelAnimationFrame = win.cancelAnimationFrame;
  globalThis.matchMedia = win.matchMedia;
  globalThis.HTMLElement = class {};
  globalThis.Image = class { set src(v) { this._src = v; } };
  return { document, win };
}

// a stub object where listed methods are no-ops and other reads are undefined/false
export function methodStub(names, props = {}) {
  const o = { ...props };
  for (const n of names) o[n] = noop;
  return o;
}
export { noop };
