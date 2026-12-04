// ============================================================
// audio.js — fully procedural WebAudio: generative Japanese-style
// music (koto plucks, taiko, shakuhachi flute), SFX bank, ambience.
// No audio files — everything is synthesized.
// ============================================================
import { clamp, rand, choice, TAU } from './util.js';

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.vol = { master: .8, music: .65, sfx: .85 };
    this.track = null; this.trackName = '';
    this.ambient = { kind: 'none', nodes: [] };
    this.listener = { x: 0, y: 0, z: 0, fx: 0, fz: 1 };
    this._sched = null; this._nextNote = 0; this._step = 0;
    this._intensity = 0; // 0 explore .. 1 combat
    this.musicFade = null;
  }

  // ---------- lifecycle ----------
  init() {
    if (this.ready) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = this.vol.master;
      this.comp = c.createDynamicsCompressor();
      this.comp.threshold.value = -14; this.comp.ratio.value = 6;
      this.master.connect(this.comp); this.comp.connect(c.destination);

      this.musicBus = c.createGain(); this.musicBus.gain.value = this.vol.music * .5;
      this.sfxBus = c.createGain(); this.sfxBus.gain.value = this.vol.sfx;
      // reverb send
      this.reverb = c.createConvolver(); this.reverb.buffer = this._makeImpulse(2.6, 2.2);
      this.revGain = c.createGain(); this.revGain.gain.value = .3;
      this.reverb.connect(this.revGain); this.revGain.connect(this.master);
      this.musicBus.connect(this.master); this.musicBus.connect(this.reverb);
      this.sfxBus.connect(this.master); this.sfxBus.connect(this.reverb);
      this.ambBus = c.createGain(); this.ambBus.gain.value = .9; this.ambBus.connect(this.master);

      this.noiseBuf = this._makeNoise(2);
      this.ready = true;
      this._startScheduler();
    } catch (e) { console.warn('audio unavailable', e); }
  }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  setVolumes(v) {
    Object.assign(this.vol, v);
    if (!this.ready) return;
    this.master.gain.value = this.vol.master;
    this.musicBus.gain.value = this.vol.music * .5;
    this.sfxBus.gain.value = this.vol.sfx;
  }

  _makeNoise(sec) {
    const c = this.ctx, b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  _makeImpulse(sec, decay) {
    const c = this.ctx, len = c.sampleRate * sec;
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  // ---------- SFX primitives ----------
  _t() { return this.ctx.currentTime; }
  _osc(type, freq, t0, dur, gainV, dest, detune = 0) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t0); o.detune.value = detune;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(gainV, .0002), t0 + .008);
    g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + dur + .05);
    return { o, g };
  }
  _noise(t0, dur, gainV, dest, filter = { type: 'lowpass', f: 2000, q: 1 }, sweepTo = null) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    s.playbackRate.value = rand(.9, 1.1);
    const f = c.createBiquadFilter(); f.type = filter.type; f.frequency.setValueAtTime(filter.f, t0); f.Q.value = filter.q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(sweepTo, 30), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gainV, t0);
    g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t0, rand(0, 1.5)); s.stop(t0 + dur + .05);
    return { s, g, f };
  }

  // ---------- positional helper ----------
  setListener(x, y, z, fx, fz) {
    this.listener.x = x; this.listener.y = y; this.listener.z = z;
    if (fx !== undefined) { this.listener.fx = fx; this.listener.fz = fz; }
  }
  _spatial(pos) {
    if (!pos) return { gain: 1, pan: 0 };
    const dx = pos.x - this.listener.x, dy = pos.y - this.listener.y, dz = pos.z - this.listener.z;
    const d = Math.hypot(dx, dy, dz);
    const gain = clamp(1 - d / 70, 0, 1);
    // stereo pan from right vector
    const rx = this.listener.fz, rz = -this.listener.fx;
    const dot = d > .01 ? (dx * rx + dz * rz) / d : 0;
    return { gain: gain * gain, pan: clamp(dot, -1, 1) * .8 };
  }
  _dest(pos) {
    const c = this.ctx;
    const sp = this._spatial(pos);
    if (!pos || sp.gain <= .01) return null;
    const g = c.createGain(); g.gain.value = sp.gain;
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    if (p) { p.pan.value = sp.pan; g.connect(p); p.connect(this.sfxBus); }
    else g.connect(this.sfxBus);
    g.connect(this.reverb);
    return g;
  }

  // ---------- SFX bank ----------
  sfx(name, opts = {}) {
    if (!this.ready) return;
    try { this._sfx(name, opts); } catch (e) { /* never break the game */ }
  }
  playAt(name, pos, opts = {}) { this.sfx(name, { ...opts, pos }); }

  _sfx(name, o) {
    const c = this.ctx, t0 = this._t() + (o.delay || 0);
    const rate = o.rate || 1, vol = o.vol ?? 1;
    let dest = this.sfxBus;
    if (o.pos) { dest = this._dest(o.pos); if (!dest) return; }
    const D = (node) => node.connect(dest);
    switch (name) {
      case 'swing': D(this._noise(t0, .18, .22 * vol, this.sfxBus, { type: 'bandpass', f: 900 * rate, q: 1.4 }, 300)); if (o.pos) this._noise(t0, .18, .22 * vol, dest, { type: 'bandpass', f: 900 * rate, q: 1.4 }, 300); break;
      case 'swingHeavy': if (o.pos) { this._noise(t0, .3, .3 * vol, dest, { type: 'bandpass', f: 600 * rate, q: 1.2 }, 180); } else this._noise(t0, .3, .3 * vol, this.sfxBus, { type: 'bandpass', f: 600 * rate, q: 1.2 }, 180); break;
      case 'hit': // blade meets flesh/armor
        if (!o.pos) { this._osc('square', 180 * rate, t0, .09, .1 * vol, this.sfxBus); this._noise(t0, .07, .16 * vol, this.sfxBus, { type: 'lowpass', f: 2500 }); }
        else { this._osc('square', 180 * rate, t0, .09, .12 * vol, dest); this._noise(t0, .07, .2 * vol, dest, { type: 'lowpass', f: 2500 }); }
        break;
      case 'clash': { // metal on metal
        const f = 2400 * rate;
        for (const [fr, g] of [[f, .1], [f * 1.51, .07], [f * 2.3, .05], [f * .74, .06]]) {
          const args = o.pos ? [ 'triangle', fr, t0, .3, g * vol, dest ] : ['triangle', fr, t0, .3, g * vol, this.sfxBus];
          D(this._osc(...args));
        }
        if (o.pos) D(this._noise(t0, .05, .2 * vol, dest, { type: 'highpass', f: 4000 }));
        else this._noise(t0, .05, .22 * vol, this.sfxBus, { type: 'highpass', f: 4000 });
        break;
      }
      case 'parry': { // bright ring + shockwave
        const f = 3200;
        if (o.pos) { D(this._osc('sine', f, t0, .5, .16 * vol, dest)); D(this._osc('sine', f * 2.02, t0, .3, .08 * vol, dest)); D(this._noise(t0, .08, .25 * vol, dest, { type: 'highpass', f: 3000 })); }
        else { this._osc('sine', f, t0, .5, .18 * vol, this.sfxBus); this._osc('sine', f * 2.02, t0, .3, .09 * vol, this.sfxBus); this._noise(t0, .08, .25 * vol, this.sfxBus, { type: 'highpass', f: 3000 }); }
        break;
      }
      case 'blockHit': if (o.pos) D(this._noise(t0, .12, .3 * vol, dest, { type: 'lowpass', f: 900 })); else this._noise(t0, .12, .3 * vol, this.sfxBus, { type: 'lowpass', f: 900 }); break;
      case 'hurt': if (o.pos) { D(this._osc('sine', 220 * rate, t0, .2, .2 * vol, dest, -30)); D(this._osc('sine', 165 * rate, t0 + .02, .25, .15 * vol, dest, -30)); } else { this._osc('sawtooth', 160, t0, .12, .06 * vol, this.sfxBus); } break;
      case 'death': if (o.pos) { D(this._osc('sawtooth', 130 * rate, t0, .7, .16 * vol, dest, -60)); D(this._noise(t0, .5, .12 * vol, dest, { type: 'lowpass', f: 700, }, 120)); } else this._osc('sawtooth', 130, t0, .6, .08 * vol, this.sfxBus, -60); break;
      case 'bossRoar': {
        if (!o.pos) break;
        D(this._osc('sawtooth', 70, t0, 1.4, .4 * vol, dest, -20));
        D(this._osc('sawtooth', 52, t0 + .05, 1.5, .35 * vol, dest));
        D(this._noise(t0, 1.3, .3 * vol, dest, { type: 'lowpass', f: 500, q: 2 }, 150));
        D(this._osc('square', 110, t0 + .1, 1.1, .12 * vol, dest, -40));
        break;
      }
      case 'stagger': if (o.pos) D(this._noise(t0, .25, .2 * vol, dest, { type: 'lowpass', f: 1200 }, 300)); break;
      case 'finisher':
        this._osc('sine', 60, t0, 1.2, .5 * vol, this.sfxBus, -20);
        this._noise(t0, .4, .3 * vol, this.sfxBus, { type: 'lowpass', f: 3000 }, 200);
        this._osc('triangle', 1800, t0 + .05, .5, .12 * vol, this.sfxBus);
        break;
      case 'jump': this._noise(t0, .12, .08 * vol, this.sfxBus, { type: 'bandpass', f: 500 }, 1200); break;
      case 'land': this._noise(t0, .14, .18 * vol, this.sfxBus, { type: 'lowpass', f: 500 }); break;
      case 'roll': this._noise(t0, .22, .12 * vol, this.sfxBus, { type: 'bandpass', f: 400, q: .7 }, 1500); break;
      // footsteps by surface
      case 'step_grass': this._noise(t0, .07, .07 * vol, this.sfxBus, { type: 'bandpass', f: rand(700, 1100) * rate, q: .8 }); break;
      case 'step_dirt': this._noise(t0, .06, .09 * vol, this.sfxBus, { type: 'lowpass', f: rand(400, 700) }); break;
      case 'step_stone': this._noise(t0, .045, .1 * vol, this.sfxBus, { type: 'bandpass', f: rand(1500, 2400) * rate, q: 2 }); break;
      case 'step_wood': this._osc('sine', rand(90, 130) * rate, t0, .07, .1 * vol, this.sfxBus); this._noise(t0, .05, .05 * vol, this.sfxBus, { type: 'lowpass', f: 800 }); break;
      case 'step_snow': this._noise(t0, .09, .08 * vol, this.sfxBus, { type: 'highpass', f: rand(900, 1600) }); break;
      case 'splash': this._noise(t0, .3, .22 * vol, this.sfxBus, { type: 'bandpass', f: 1400, q: .6 }, 400); break;
      case 'levelup': {
        const notes = [523, 659, 784, 1046, 1318];
        notes.forEach((f, i) => this._osc('triangle', f, t0 + i * .09, .8, .12 * vol, this.sfxBus));
        this._noise(t0, .5, .05 * vol, this.sfxBus, { type: 'highpass', f: 3000 });
        break;
      }
      case 'pickup': this._osc('triangle', 880 * rate, t0, .12, .1 * vol, this.sfxBus); this._osc('triangle', 1320 * rate, t0 + .07, .16, .08 * vol, this.sfxBus); break;
      case 'gold': this._osc('sine', 1568 * rate, t0, .1, .09 * vol, this.sfxBus); this._osc('sine', 2093 * rate, t0 + .06, .18, .07 * vol, this.sfxBus); break;
      case 'chestOpen': D(this._noise(t0, .35, .14 * vol, dest || this.sfxBus, { type: 'lowpass', f: 600, q: 1 }, 200)); this._osc('sine', 300, t0 + .2, .3, .1 * vol, this.sfxBus); break;
      case 'doorOpen': if (o.pos) D(this._noise(t0, .6, .2 * vol, dest, { type: 'lowpass', f: 400 }, 150)); else this._noise(t0, .6, .2 * vol, this.sfxBus, { type: 'lowpass', f: 400 }, 150); break;
      case 'gateRumble': if (o.pos) D(this._noise(t0, 1.6, .3 * vol, dest, { type: 'lowpass', f: 220, q: 1 }, 60)); else this._noise(t0, 1.6, .3 * vol, this.sfxBus, { type: 'lowpass', f: 220, q: 1 }, 60); break;
      case 'shrineBell': case 'bell': {
        const f = 440 * rate;
        D(this._osc('sine', f, t0, 3.4, .3 * vol, dest));
        D(this._osc('sine', f * 2.76, t0, 2.2, .1 * vol, dest));
        D(this._osc('sine', f * 5.4, t0, 1.1, .05 * vol, dest));
        D(this._noise(t0, .04, .12 * vol, dest, { type: 'bandpass', f: f * 3, q: 3 }));
        break;
      }
      case 'uiClick': this._osc('triangle', 660, t0, .06, .07 * vol, this.sfxBus); break;
      case 'uiHover': this._osc('sine', 990, t0, .04, .03 * vol, this.sfxBus); break;
      case 'uiBack': this._osc('triangle', 440, t0, .08, .06 * vol, this.sfxBus); this._osc('triangle', 330, t0 + .05, .1, .05 * vol, this.sfxBus); break;
      case 'questComplete': [784, 988, 1175, 1568].forEach((f, i) => this._osc('triangle', f, t0 + i * .11, .5, .1 * vol, this.sfxBus)); break;
      case 'questUpdate': this._osc('triangle', 880, t0, .1, .06 * vol, this.sfxBus); this._osc('triangle', 1174, t0 + .08, .14, .05 * vol, this.sfxBus); break;
      case 'achievement': [659, 830, 987, 1318].forEach((f, i) => { this._osc('sine', f, t0 + i * .08, .6, .1 * vol, this.sfxBus); this._osc('sine', f * 2, t0 + i * .08, .3, .04 * vol, this.sfxBus); }); break;
      case 'potion': this._noise(t0, .25, .08 * vol, this.sfxBus, { type: 'bandpass', f: 800, q: 2 }, 2000); this._osc('sine', 523, t0 + .1, .3, .08 * vol, this.sfxBus); break;
      case 'heal': this._osc('sine', 659, t0, .3, .07 * vol, this.sfxBus); this._osc('sine', 988, t0 + .12, .4, .06 * vol, this.sfxBus); break;
      case 'throwKnife': this._noise(t0, .12, .12 * vol, this.sfxBus, { type: 'bandpass', f: 2000, q: 2 }, 800); break;
      case 'iceShot': if (o.pos) { D(this._noise(t0, .25, .16 * vol, dest, { type: 'highpass', f: 2500 }, 6000)); D(this._osc('sine', 1800, t0, .2, .08 * vol, dest, 300)); } else this._noise(t0, .25, .16 * vol, this.sfxBus, { type: 'highpass', f: 2500 }, 6000); break;
      case 'spiritOrb': if (o.pos) { D(this._osc('sine', 520, t0, .5, .1 * vol, dest, 120)); D(this._osc('sine', 528, t0, .5, .1 * vol, dest, -120)); D(this._noise(t0, .4, .05 * vol, dest, { type: 'bandpass', f: 1200, q: 4 }, 400)); } else this._osc('sine', 520, t0, .5, .1 * vol, this.sfxBus, 120); break;
      case 'fireWhoosh': if (o.pos) D(this._noise(t0, .6, .3 * vol, dest, { type: 'lowpass', f: 900, q: 1 }, 2500)); else this._noise(t0, .6, .25 * vol, this.sfxBus, { type: 'lowpass', f: 900, q: 1 }, 2500); break;
      case 'thunder':
        this._noise(t0, 2.2, .5 * vol, this.sfxBus, { type: 'lowpass', f: 300, q: .5 }, 60);
        this._noise(t0 + .05, .5, .3 * vol, this.sfxBus, { type: 'lowpass', f: 2000 }, 300);
        break;
      case 'wave': this._noise(t0, .35, .2 * vol, this.sfxBus, { type: 'bandpass', f: 1200, q: 2 }, 600); this._osc('sine', 700, t0, .4, .1 * vol, this.sfxBus, 200); break;
      case 'slam': this._noise(t0, .4, .3 * vol, this.sfxBus, { type: 'lowpass', f: 300, q: 1 }, 80); this._osc('sine', 90, t0, .3, .2 * vol, this.sfxBus, -40); break;
      case 'bow': this._noise(t0, .1, .14 * vol, this.sfxBus, { type: 'bandpass', f: 1600, q: 2 }, 700); break;
      case 'shard': this._noise(t0, .2, .12 * vol, this.sfxBus, { type: 'highpass', f: 2200 }, 5000); break;
      case 'iai': this._noise(t0, .1, .3 * vol, this.sfxBus, { type: 'bandpass', f: 3000, q: 1.5 }, 500); this._osc('sine', 2400, t0, .25, .12 * vol, this.sfxBus); break;
      case 'storm': this._noise(t0, .9, .28 * vol, this.sfxBus, { type: 'bandpass', f: 700, q: .8 }, 2400); for (let i = 0; i < 5; i++) this._osc('triangle', 1200 + i * 300, t0 + i * .05, .2, .05 * vol, this.sfxBus); break;
      case 'telegraph': if (o.pos) D(this._osc('sine', 300, t0, .3, .07 * vol, dest, 200)); break;
      case 'slowmo': this._osc('sine', 400, t0, 1.2, .12 * vol, this.sfxBus, -250); this._noise(t0, 1, .06 * vol, this.sfxBus, { type: 'lowpass', f: 800 }, 150); break;
      case 'cat': this._osc('sine', 900 * rate, t0, .25, .06 * vol, this.sfxBus); this._osc('sine', 1200 * rate, t0 + .12, .2, .05 * vol, this.sfxBus); break;
      case 'bird': this._osc('sine', rand(2200, 3200) * rate, t0, .09, .04 * vol, this.sfxBus); this._osc('sine', rand(2400, 3400) * rate, t0 + .12, .08, .035 * vol, this.sfxBus); break;
      case 'windGust': this._noise(t0, 2.4, .1 * vol, this.sfxBus, { type: 'bandpass', f: 500, q: .6 }, 250); break;
      case 'torch': this._noise(t0, .4, .08 * vol, this.sfxBus, { type: 'lowpass', f: 1200 }, 500); break;
      case 'xp': this._osc('sine', 1200 * rate, t0, .07, .04 * vol, this.sfxBus); break;
      case 'hitmarker': this._osc('square', 1400 * rate, t0, .04, .05 * vol, this.sfxBus); break;
      case 'smokeBomb': this._noise(t0, .7, .25 * vol, this.sfxBus, { type: 'lowpass', f: 600 }, 2000); break;
      case 'portal': if (o.pos) { D(this._osc('sine', 220, t0, 1.2, .12 * vol, dest, 400)); D(this._osc('sine', 224, t0, 1.2, .12 * vol, dest, -400)); } else { this._osc('sine', 220, t0, 1.2, .12 * vol, this.sfxBus, 400); this._osc('sine', 224, t0, 1.2, .12 * vol, this.sfxBus, -400); } break;
      default: break;
    }
  }

  // ---------- MUSIC ----------
  // Hirajoshi-ish scale on D: D Eb G A Bb  (dark, Japanese)
  // plus Yo scale: D E G A B (brighter, village)
  music(track, fade = 1.5) {
    if (!this.ready) { this.trackName = track; return; }
    if (this.trackName === track) return;
    this.trackName = track;
    this._fadeTo = track;
    this._fadeT0 = this._t();
    this._fadeDur = fade;
    this.track = TRACKS[track] || TRACKS.explore;
    this._step = 0;
  }
  stopMusic() { this.trackName = ''; this.track = null; }
  setIntensity(v) { this._intensity = clamp(v, 0, 1); }

  _startScheduler() {
    this._nextNote = this._t() + .1;
    this._sched = setInterval(() => this._schedule(), 60);
  }

  _schedule() {
    if (!this.ready || !this.trackName) return;
    const c = this.ctx;
    const track = TRACKS[this.trackName];
    if (!track) return;
    const bpm = track.bpm * (this.trackName === 'combat' || this.trackName === 'boss' ? 1 + this._intensity * .12 : 1);
    const spb = 60 / bpm / 2; // 8th notes
    while (this._nextNote < c.currentTime + .25) {
      this._playStep(this._step, this._nextNote, track);
      this._nextNote += spb;
      this._step++;
    }
  }

  _playStep(step, t, track) {
    const bar = Math.floor(step / 8) % track.bars;
    const beat = step % 8;
    const fadeGain = this._fadeGain(t);
    if (fadeGain <= .01) return;
    const bus = this.musicBus;

    // ---- drums ----
    if (track.drums) {
      const pat = track.drums[bar % track.drums.length];
      if (pat[beat]) {
        if (pat[beat] === 'T') this._taiko(t, .5 * fadeGain * (beat % 4 === 0 ? 1 : .6));
        else if (pat[beat] === 't') this._taiko(t, .22 * fadeGain);
        else if (pat[beat] === 'b') this._block(t, .12 * fadeGain);
      }
    }
    // ---- bass drone / low pluck ----
    if (track.bass && beat === 0) {
      const scale = track.scale;
      const deg = track.bassProg[bar % track.bassProg.length];
      this._pluck(this._freq(scale, deg - 12), t, 2.2, .16 * fadeGain, 'sine', bus);
    }
    // ---- koto arpeggio ----
    if (track.arp && track.arp.length) {
      const n = track.arp[step % track.arp.length];
      if (n !== null && n !== undefined) {
        const scale = track.scale;
        const deg = scale[0] + n;
        if (this._rnd(step, 3) > (track.density ?? .25)) {
          this._pluck(this._freq(scale, deg), t, .9, .1 * fadeGain, 'triangle', bus);
        }
      }
    }
    // ---- melody phrases (every 2 bars) ----
    if (track.melody && beat === 0 && bar % 2 === 0) {
      const phrase = track.melody[(bar / 2) % track.melody.length];
      if (phrase) phrase.forEach(([deg, dur, oct], i) => {
        const tt = t + i * (60 / track.bpm) * dur;
        const scale = track.scale;
        if (track.melInstrument === 'flute') this._flute(this._freq(scale, deg + (oct || 0) * 12), tt, dur * (60 / track.bpm) * .9, .12 * fadeGain, bus);
        else this._pluck(this._freq(scale, deg + (oct || 0) * 12), tt, dur * .8, .12 * fadeGain, 'triangle', bus);
      });
    }
    // ---- pads ----
    if (track.pad && beat === 0 && bar % 2 === 0) {
      const chord = track.pad[(bar / 2) % track.pad.length];
      const scale = track.scale;
      chord.forEach((deg, i) => this._pad(this._freq(scale, deg) * (i === 0 ? 1 : 1), t, (60 / track.bpm) * 7, .05 * fadeGain, bus));
    }
    // ---- occasional bell ----
    if (track.bells && beat === 4 && bar % 4 === 3) {
      const scale = track.scale;
      this._bellSfx(this._freq(scale, scale.length * 2), t, .08 * fadeGain, bus);
    }
  }

  _fadeGain(t) {
    if (this._fadeT0 === undefined) return 1;
    const k = clamp((t - this._fadeT0) / this._fadeDur, 0, 1);
    return k;
  }

  // scales as semitone offsets from root
  _freq(scale, deg) {
    const root = this.track.root || 62; // D4 midi-ish
    const oct = Math.floor(deg / scale.length);
    const d = ((deg % scale.length) + scale.length) % scale.length;
    const midi = root + scale[d] + oct * 12;
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
  _rnd(step, skip) { return ((step * 2654435761) % 1000) / 1000; }

  _pluck(freq, t, dur, gain, type, dest) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type || 'triangle';
    o.frequency.setValueAtTime(freq * 1.01, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + .04);
    const f = c.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(freq * 6, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(freq * 1.5, 100), t + dur * .7);
    const g = c.createGain();
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(gain, .0002), t + .012);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + .05);
  }
  _taiko(t, gain) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(48, t + .18);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + .35);
    o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + .4);
    this._noise(t, .06, gain * .5, this.musicBus, { type: 'lowpass', f: 800 });
  }
  _block(t, gain) {
    this._noise(t, .05, gain, this.musicBus, { type: 'bandpass', f: 1800, q: 4 });
  }
  _flute(freq, t, dur, gain, dest) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
    const lfo = c.createOscillator(); lfo.frequency.value = 5.2;
    const lg = c.createGain(); lg.gain.value = freq * .012;
    lfo.connect(lg); lg.connect(o.frequency);
    const g = c.createGain();
    g.gain.setValueAtTime(.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + dur * .25);
    g.gain.setValueAtTime(gain, t + dur * .6);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    // breath
    const n = c.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = freq * 2; nf.Q.value = 6;
    const ng = c.createGain(); ng.gain.value = gain * .25;
    n.connect(nf); nf.connect(ng); ng.connect(dest);
    o.connect(g); g.connect(dest);
    o.start(t); lfo.start(t); n.start(t);
    o.stop(t + dur + .1); lfo.stop(t + dur + .1); n.stop(t + dur + .1);
  }
  _pad(freq, t, dur, gain, dest) {
    const c = this.ctx;
    for (const det of [-6, 6]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = det;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
      const g = c.createGain();
      g.gain.setValueAtTime(.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + dur * .3);
      g.gain.linearRampToValueAtTime(.0001, t + dur);
      o.connect(f); f.connect(g); g.connect(dest);
      o.start(t); o.stop(t + dur + .1);
    }
  }
  _bellSfx(freq, t, gain, dest) {
    const c = this.ctx;
    for (const [m, g] of [[1, 1], [2.76, .4], [5.4, .18]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = freq * m;
      const gg = c.createGain();
      gg.gain.setValueAtTime(gain * g, t);
      gg.gain.exponentialRampToValueAtTime(.0001, t + 3);
      o.connect(gg); gg.connect(dest); o.start(t); o.stop(t + 3.1);
    }
  }

  // ---------- AMBIENCE ----------
  setAmbient(kind) {
    if (!this.ready) return;
    if (this.ambient.kind === kind) return;
    this._stopAmbient();
    this.ambient.kind = kind;
    const c = this.ctx, t = this._t();
    const add = n => this.ambient.nodes.push(n);
    if (kind === 'cave') {
      const n = this._loopNoise({ type: 'lowpass', f: 220, q: .5 }, .05); add(n);
      // drips
      const iv = setInterval(() => { if (this.ambient.kind === 'cave') this._osc('sine', rand(900, 1600), this._t(), .12, .03, this.ambBus, 300); }, rand(2000, 5000));
      add({ stop: () => clearInterval(iv) });
    } else if (kind === 'castle') {
      const n = this._loopNoise({ type: 'lowpass', f: 160, q: .7 }, .06); add(n);
      this._pad(55, t, 8, .04, this.ambBus);
    } else if (kind === 'village') {
      const n = this._loopNoise({ type: 'bandpass', f: 600, q: .4 }, .022); add(n);
      const iv = setInterval(() => { if (this.ambient.kind === 'village' && Math.random() < .5) this.sfx('bird', { rate: rand(.8, 1.3) }); }, 3500);
      add({ stop: () => clearInterval(iv) });
    } else if (kind === 'forest' || kind === 'bamboo') {
      const w = this._loopNoise({ type: 'bandpass', f: 480, q: .5 }, .04); add(w);
      const lfo = c.createOscillator(); lfo.frequency.value = .13;
      const lg = c.createGain(); lg.gain.value = .025;
      lfo.connect(lg); lg.connect(w.g.gain); lfo.start();
      add(lfo);
      const iv = setInterval(() => { if ((this.ambient.kind === 'forest' || this.ambient.kind === 'bamboo') && Math.random() < .6) this.sfx('bird', { rate: rand(.7, 1.4) }); }, 2800);
      add({ stop: () => clearInterval(iv) });
    } else if (kind === 'snow') {
      const w = this._loopNoise({ type: 'lowpass', f: 420, q: .3 }, .05); add(w);
      const iv = setInterval(() => { if (this.ambient.kind === 'snow' && Math.random() < .4) this.sfx('windGust', { vol: .6 }); }, 6000);
      add({ stop: () => clearInterval(iv) });
    } else if (kind === 'shrine') {
      const w = this._loopNoise({ type: 'bandpass', f: 700, q: .6 }, .02); add(w);
    } else if (kind === 'field') {
      const w = this._loopNoise({ type: 'bandpass', f: 550, q: .4 }, .025); add(w);
    }
  }
  _loopNoise(filter, gain) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = filter.type; f.frequency.value = filter.f; f.Q.value = filter.q || 1;
    const g = c.createGain(); g.gain.value = 0;
    g.gain.linearRampToValueAtTime(gain, this._t() + 2);
    s.connect(f); f.connect(g); g.connect(this.ambBus);
    s.start();
    return { stop: () => { try { g.gain.linearRampToValueAtTime(0, this._t() + 1); s.stop(this._t() + 1.2); } catch { } } };
  }
  _stopAmbient() {
    for (const n of this.ambient.nodes) { try { n.stop(); } catch { } }
    this.ambient.nodes = [];
  }
  setRain(intensity) {
    if (!this.ready) return;
    if (intensity > 0 && !this._rain) {
      this._rain = this._loopNoise({ type: 'lowpass', f: 1600, q: .3 }, 0);
      this.ambient.nodes.push(this._rain);
    }
    if (this._rain) {
      try { this._rain.g.gain.linearRampToValueAtTime(intensity * .09, this._t() + 1.5); } catch { }
    }
  }
}

// ---------------- TRACKS ----------------
const HIRAJO = [0, 1, 5, 7, 8];      // D Eb G A Bb  — dark
const YO = [0, 2, 5, 7, 9];          // D E G A B    — bright
const IN = [0, 1, 5, 7, 10];         // D Eb G A C   — mystic
const PENT_MIN = [0, 3, 5, 7, 10];

export const TRACKS = {
  menu: {
    bpm: 52, root: 50, scale: HIRAJO, bars: 8,
    drums: [['t', 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 'T', 0, 0, 0]],
    bassProg: [0, 0, 3, 2],
    melodyInstrument: 'flute',
    melody: [
      [[7, 2], [9, 1], [10, 3], [7, 2], [5, 2]],
      [[4, 3], [5, 3], [7, 4]],
      [[10, 2], [12, 2], [10, 2], [9, 2], [7, 4]],
      [[5, 2], [4, 2], [2, 4], [0, 4]],
    ],
    pad: [[0, 2, 4], [0, 2, 4], [-2, 2, 4], [1, 3, 5]],
    bells: true, density: .3,
  },
  village: {
    bpm: 66, root: 57, scale: YO, bars: 8,
    drums: [[0, 0, 'b', 0, 0, 0, 'b', 0], [0, 0, 'b', 0, 0, 0, 0, 0]],
    arp: [0, null, 2, null, 4, null, 2, null, 0, null, 3, null, 4, null, null, null],
    bassProg: [0, 3, 4, 2],
    melodyInstrument: 'pluck',
    melody: [[[7, 2], [9, 2], [10, 4]], [[9, 2], [7, 2], [4, 4]], [[6, 3], [7, 3], [9, 2], [7, 2]], [[4, 4], [2, 2], [0, 6]]],
    pad: [[0, 2, 4], [3, 5, 0], [4, 6, 0], [2, 4, 6]],
    density: .2,
  },
  explore: {
    bpm: 60, root: 50, scale: HIRAJO, bars: 8,
    drums: [[0, 0, 0, 0, 'b', 0, 0, 0], [0, 0, 0, 0, 'b', 0, 0, 0]],
    arp: [0, null, null, 2, null, 3, null, null, 0, null, 2, null, 4, null, null, null],
    bassProg: [0, 0, 2, 3, 0, 0, 4, 3],
    pad: [[0, 2, 4], [0, 2, 4], [1, 3, 5], [0, 2, 4], [-1, 2, 4], [0, 2, 4], [3, 5, 0], [2, 4, 6]],
    melodyInstrument: 'flute',
    melody: [[[7, 4], [5, 2], [4, 6]], [[2, 4], [4, 4], [5, 6]], [[10, 3], [9, 3], [7, 6], [5, 2]], [[4, 6], [2, 2], [0, 8]]],
    density: .35,
  },
  combat: {
    bpm: 108, root: 50, scale: HIRAJO, bars: 8,
    drums: [['T', 0, 't', 0, 'T', 0, 't', 't'], ['T', 0, 't', 't', 'T', 0, 't', 0], ['T', 0, 't', 0, 'T', 0, 'T', 't'], ['T', 0, 't', 0, 'T', 't', 't', 'T']],
    arp: [0, 0, 2, 0, 3, 0, 4, 3, 0, 0, 2, 0, 5, 4, 3, 2],
    bassProg: [0, 0, 3, 3, 4, 4, 2, 2],
    density: .15,
  },
  boss: {
    bpm: 92, root: 45, scale: HIRAJO, bars: 8,
    drums: [['T', 0, 0, 'T', 0, 0, 't', 0], ['T', 'T', 0, 'T', 0, 't', 'T', 0], ['T', 0, 'T', 0, 'T', 0, 'T', 'T'], ['T', 0, 0, 0, 'T', 0, 't', 't']],
    arp: [0, null, 0, 2, null, 0, 3, null, 0, null, 0, 2, null, 4, 3, 2],
    bassProg: [0, 0, -1, -1, 3, 3, 2, 2],
    pad: [[0, 2], [0, 2], [0, 3], [0, 3], [-1, 2], [-1, 2], [1, 3], [1, 3]],
    melodyInstrument: 'flute',
    melody: [[[7, 3], [8, 3], [7, 2], [5, 6]], [[4, 3], [5, 3], [4, 2], [2, 6]], [[10, 4], [9, 2], [8, 4], [7, 4]], [[5, 2], [4, 2], [2, 4], [0, 8]]],
    bells: true, density: .4,
  },
  bamboo: {
    bpm: 74, root: 52, scale: IN, bars: 8,
    drums: [[0, 0, 0, 0, 0, 0, 'b', 0], [0, 0, 0, 0, 0, 0, 0, 0]],
    arp: [0, null, 2, null, 3, null, 2, null, 0, null, 4, null, 3, null, null, null],
    bassProg: [0, 0, 3, 4, 0, 0, 2, 3],
    melodyInstrument: 'flute',
    melody: [
      [[5, 3], [7, 2], [8, 3], [7, 4]],
      [[10, 2], [9, 2], [7, 4], [5, 4]],
      [[4, 3], [5, 3], [7, 2], [8, 6]],
      [[7, 4], [5, 2], [2, 6], [0, 4]],
    ],
    pad: [[0, 2, 4], [-1, 2, 4], [0, 3, 5], [0, 2, 4]],
    density: .3,
  },
  temple: {
    bpm: 88, root: 48, scale: HIRAJO, bars: 8,
    drums: [['T', 0, 0, 0, 'T', 0, 0, 0], ['T', 0, 't', 0, 'T', 0, 0, 't']],
    arp: [0, 0, 3, 0, 4, 0, 3, 0, 0, 0, 5, 0, 4, 3, 0, null],
    bassProg: [0, 0, -1, -1, 3, 3, 2, 2],
    melodyInstrument: 'pluck',
    melody: [
      [[7, 2], [7, 2], [8, 4], [7, 2], [5, 2]],
      [[4, 4], [5, 2], [4, 2], [2, 6]],
      [[10, 3], [9, 3], [8, 2], [7, 2], [5, 4]],
      [[7, 6], [5, 2], [4, 4], [0, 4]],
    ],
    pad: [[0, 2], [0, 2], [3, 5], [-1, 2]],
    bells: true, density: .25,
  },
  snow: {
    bpm: 58, root: 55, scale: YO, bars: 8,
    drums: [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]],
    arp: [0, null, null, 2, null, null, 3, null, 4, null, null, 2, null, null, null, null],
    bassProg: [0, 3, 4, 2, 0, 3, 4, 2],
    melodyInstrument: 'flute',
    melody: [
      [[10, 4], [9, 4], [7, 6]],
      [[5, 4], [7, 4], [9, 6]],
      [[10, 2], [12, 2], [10, 2], [9, 2], [7, 6]],
      [[4, 6], [2, 2], [0, 8]],
    ],
    pad: [[0, 2, 4], [1, 3, 5], [0, 2, 4], [-2, 2, 4]],
    bells: true, density: .22,
  },
  castle: {
    bpm: 96, root: 46, scale: PENT_MIN, bars: 8,
    drums: [['T', 0, 't', 0, 'T', 0, 't', 0], ['T', 0, 't', 't', 'T', 0, 't', 0]],
    arp: [0, 0, 0, 3, 0, 0, 4, 0, 0, 0, 0, 3, 5, 4, 3, 2],
    bassProg: [0, 0, 0, 0, 3, 3, 4, 4],
    melodyInstrument: 'pluck',
    melody: [
      [[7, 1], [7, 1], [8, 2], [7, 1], [5, 1], [4, 2]],
      [[4, 2], [2, 2], [4, 4], [0, 4]],
      [[7, 2], [9, 2], [10, 2], [9, 2], [8, 4]],
      [[7, 4], [5, 4], [4, 6]],
    ],
    pad: [[0, 2], [0, 2], [3, 5], [0, 2]],
    density: .2,
  },
  shadow: {
    bpm: 80, root: 43, scale: HIRAJO, bars: 8,
    drums: [['T', 0, 0, 0, 0, 0, 0, 0], ['T', 0, 0, 'T', 0, 0, 0, 0]],
    arp: [0, null, null, null, 1, null, null, null, 0, null, null, null, 4, null, 3, null],
    bassProg: [0, 0, 1, 1, -1, -1, 0, 0],
    melodyInstrument: 'flute',
    melody: [
      [[7, 6], [8, 2], [7, 4]],
      [[10, 4], [9, 4], [8, 6]],
      [[7, 2], [6, 2], [5, 4], [4, 6]],
      [[0, 8], [1, 4], [0, 8]],
    ],
    pad: [[0, 1], [0, 1], [-1, 0], [0, 1]],
    bells: true, density: .4,
  },
  victory: {
    bpm: 76, root: 57, scale: YO, bars: 4,
    drums: [[0, 0, 0, 0, 'b', 0, 0, 0]],
    melodyInstrument: 'flute',
    melody: [[[7, 2], [9, 2], [10, 4], [12, 4]], [[11, 2], [10, 2], [9, 4], [7, 4]], [[9, 2], [7, 2], [5, 4], [4, 4]], [[2, 2], [4, 2], [5, 8]]],
    pad: [[0, 2, 4], [0, 2, 4], [3, 5, 0], [4, 6, 1]],
    bells: true, density: .2,
  },
  dark: {
    bpm: 48, root: 43, scale: IN, bars: 4,
    pad: [[0, 2], [0, 2], [1, 3], [0, 2]],
    bassProg: [0, 0, 1, 0],
    density: .5,
  },
};