// ============================================================
// input.js — keyboard/mouse/touch. Exact spec controls:
//   A/D move · SPACE jump (double) · J light · K heavy
//   SHIFT dodge · L special · E interact · Q block
//   I inventory · ESC pause · arrows also move/jump.
// ============================================================

export class Input {
  constructor(game) {
    this.game = game;
    this.keys = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.mouseDownState = [false, false, false];
    this.mousePressedState = [false, false, false];
    this.enabled = true;
    this._onDown = this._onDown.bind(this);
    this._onUp = this._onUp.bind(this);
    this._onBlur = () => { this.keys.clear(); };
  }

  init(canvas) {
    window.addEventListener('keydown', this._onDown);
    window.addEventListener('keyup', this._onUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('mouseup', e => { this.mouseDownState[e.button] = false; });
    window.addEventListener('mousedown', e => {
      if (e.target !== canvas) return;
      this.mouseDownState[e.button] = true;
      this.mousePressedState[e.button] = true;
    });
    window.addEventListener('contextmenu', e => { if (e.target === canvas) e.preventDefault(); });
    // touch: simple on-screen buttons appear on touch devices
    if ('ontouchstart' in window) this._initTouch();
  }

  _onDown(e) {
    if (e.repeat) return;
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) e.preventDefault();
    this.keys.add(code);
    this.pressed.add(code);
    if (code === 'Escape') this.game.onAction?.('pause');
    if (code === 'KeyI') this.game.onAction?.('inventory');
    if (code === 'KeyE') this.game.onAction?.('interact');
    if (code === 'Enter') this.game.onAction?.('confirm');
    this.game.audio?.resume?.();
  }
  _onUp(e) {
    this.keys.delete(e.code);
    this.released.add(e.code);
  }

  isDown(code) { return this.enabled && this.keys.has(code); }
  wasPressed(code) { return this.enabled && this.pressed.has(code); }
  wasReleased(code) { return this.released.has(code); }
  mouseDown(b) { return this.mouseDownState[b] || false; }
  mousePressed(b) { return this.mousePressedState[b] || false; }

  endFrame() {
    this.pressed.clear();
    this.released.clear();
    this.mousePressedState.fill(false);
  }

  // ---- touch controls (mobile fallback) ----
  _initTouch() {
    const pad = document.createElement('div');
    pad.id = 'touchpad';
    pad.innerHTML = `
      <div class="tp-left">
        <button data-k="KeyA">◀</button>
        <button data-k="KeyD">▶</button>
      </div>
      <div class="tp-right">
        <button data-k="KeyJ">J</button>
        <button data-k="KeyK">K</button>
        <button data-k="ShiftLeft">⇥</button>
        <button data-k="Space">▲</button>
        <button data-k="KeyL">L</button>
      </div>`;
    document.body.appendChild(pad);
    pad.querySelectorAll('button').forEach(b => {
      const k = b.dataset.k;
      b.addEventListener('touchstart', e => {
        e.preventDefault();
        this.keys.add(k); this.pressed.add(k);
        if (k === 'KeyL') this.game.onAction?.('interact');
      });
      b.addEventListener('touchend', e => { e.preventDefault(); this.keys.delete(k); });
    });
  }
}