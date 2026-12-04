// ============================================================
// input.js — keyboard / mouse aim (2D) / gamepad
// ============================================================
import { clamp } from './util.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = {};          // code -> bool (held)
    this.pressed = {};       // code -> bool (edge, cleared each frame)
    this.mouse = { dx: 0, dy: 0, buttons: [false, false, false], pressed: [false, false, false] };
    this.locked = false;
    // cursor position in CSS pixels — the 2D game aims with a visible cursor
    this.cx = window.innerWidth / 2; this.cy = window.innerHeight / 2;
    this.enabled = true;     // gameplay input gate (menus pause it)
    this.pointerFallback = false; // true when pointer lock unavailable -> drag/arrow camera
    this.sensitivity = 1.0;
    this.invertY = false;
    this._dragging = false;
    this._rmbDownAt = 0; this._rmbMoved = 0;
    this.gamepadIndex = null;
    this.touchLook = null;

    window.addEventListener('keydown', e => this._onKey(e, true));
    window.addEventListener('keyup', e => this._onKey(e, false));
    window.addEventListener('blur', () => { this.keys = {}; this.mouse.buttons = [0,0,0].map(()=>false); });
    canvas.addEventListener('mousedown', e => this._onMouse(e, true));
    window.addEventListener('mouseup', e => this._onMouse(e, false));
    window.addEventListener('mousemove', e => this._onMouseMove(e));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
    });
    window.addEventListener('gamepadconnected', e => { this.gamepadIndex = e.gamepad.index; });
    window.addEventListener('gamepaddisconnected', () => { this.gamepadIndex = null; });
    // touch fallback: left half virtual stick, right half look
    canvas.addEventListener('touchstart', e => this._onTouch(e, true), { passive: false });
    canvas.addEventListener('touchmove', e => this._onTouch(e, false), { passive: false });
    canvas.addEventListener('touchend', e => this._onTouch(e, false), { passive: false });
  }

  _onKey(e, down) {
    const c = e.code;
    if (down && !this.keys[c]) this.pressed[c] = true;
    this.keys[c] = down;
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)) e.preventDefault();
  }

  _onMouse(e, down) {
    if (down) {
      if (!this.mouse.pressed[e.button]) this.mouse.pressed[e.button] = true;
      this.mouse.buttons[e.button] = true;
      if (e.button === 2) { this._rmbDownAt = performance.now(); this._rmbMoved = 0; }
    } else {
      this.mouse.buttons[e.button] = false;
      if (e.button === 2) this._rmbRelease = true; // consumed by game logic
    }
  }

  _onMouseMove(e) {
    this.cx = e.clientX; this.cy = e.clientY;
    if (this.locked) {
      this.mouse.dx += e.movementX || 0;
      this.mouse.dy += e.movementY || 0;
    } else if (this.mouse.buttons[2] || this.mouse.buttons[1]) {
      this.mouse.dx += e.movementX || 0;
      this.mouse.dy += e.movementY || 0;
      this._rmbMoved += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
    }
  }

  // 2D game: the cursor stays visible for aiming — no pointer lock needed
  requestLock() { this.locked = false; }
  exitLock() { this.locked = false; }

  // world-space point under the cursor (device px → world)
  mouseWorld(gfx) {
    if (!gfx) return null;
    return gfx.screenToWorld(this.cx * gfx.dpr, this.cy * gfx.dpr, { x: 0, y: 0 });
  }

  isDown(code) { return !!this.keys[code]; }
  wasPressed(code) { return !!this.pressed[code]; }
  mouseDown(b) { return this.enabled && this.mouse.buttons[b]; }
  mousePressed(b) { return !!this.mouse.pressed[b]; }

  // heavy-attack vs camera-drag disambiguation when not locked
  rmbTapHeavy() {
    if (!this._rmbRelease) return false;
    const dt = performance.now() - this._rmbDownAt;
    const tap = dt < 260 && this._rmbMoved < 14;
    this._rmbRelease = false;
    return tap;
  }

  look() {
    let dx = this.mouse.dx * 0.0022 * this.sensitivity;
    let dy = this.mouse.dy * 0.0022 * this.sensitivity * (this.invertY ? -1 : 1);
    // arrow-key camera fallback (always available)
    if (this.keys['ArrowLeft']) dx -= 2.6 * 0.016;
    if (this.keys['ArrowRight']) dx += 2.6 * 0.016;
    if (this.keys['ArrowUp']) dy -= 2.0 * 0.016 * (this.invertY ? -1 : 1);
    if (this.keys['ArrowDown']) dy += 2.0 * 0.016 * (this.invertY ? -1 : 1);
    this.mouse.dx = 0; this.mouse.dy = 0;
    return { dx, dy };
  }

  pollGamepad() {
    const gp = navigator.getGamepads ? navigator.getGamepads()[this.gamepadIndex] : null;
    if (!gp) return null;
    const dz = v => Math.abs(v) < 0.22 ? 0 : v;
    return {
      moveX: dz(gp.axes[0] || 0), moveY: dz(gp.axes[1] || 0),
      lookX: dz(gp.axes[2] || 0), lookY: dz(gp.axes[3] || 0),
      jump: gp.buttons[0]?.pressed, attack: gp.buttons[2]?.pressed, heavy: gp.buttons[1]?.pressed,
      dodge: gp.buttons[3]?.pressed || gp.buttons[5]?.pressed, block: gp.buttons[4]?.pressed || gp.buttons[6]?.pressed,
      sprint: gp.buttons[10]?.pressed, interact: gp.buttons[0]?.pressed, special: gp.buttons[7]?.pressed,
      start: gp.buttons[9]?.pressed, map: gp.buttons[8]?.pressed,
    };
  }

  endFrame() {
    this.pressed = {};
    this.mouse.pressed = [false, false, false];
    this._rmbRelease = false;
  }
}