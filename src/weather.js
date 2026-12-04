// ============================================================
// weather.js — day/night cycle, dynamic weather (clear/cloudy/
// rain/storm/snow/fog), rain streaks, snowfall, drifting leaves
// and petals, fireflies, fog veils, lightning. All painted in
// screen space over the 2D scene. Drives ambient darkness.
// ============================================================
import { clamp, clamp01, lerp, rand, damp, smoothstep, TAU } from './util.js';
import { css, mixHex } from './vec.js';

const REGION_WEATHER = {
  village: ['clear', 'cloudy', 'rain', 'fog'],
  bamboo: ['fog', 'cloudy', 'clear', 'rain'],
  temple: ['clear', 'cloudy', 'storm'],
  snow: ['snow', 'snow', 'cloudy', 'storm'],
  castle: ['cloudy', 'storm', 'rain', 'fog'],
  shadow: ['fog', 'cloudy', 'storm'],
};

export class Weather {
  constructor(gfx) {
    this.gfx = gfx;
    this.timeOfDay = .3;
    this.dayLength = 720;
    this.timePaused = false;
    this.quality = 'high';
    this.wind = { x: .6, z: .3 };
    this.windStrength = .5;
    this._windA = 0;
    this.weather = 'clear';
    this.regionId = 'village';
    this.weatherTimer = rand(50, 120);
    this.interior = false;
    this.lightningT = rand(5, 14);
    this.flash = 0;
    this.onThunder = null;
    this.fogAmount = 0;
    this._fog = 0;
    this._amb = { r: 10, g: 14, b: 38, a: 0 };
    this._dayF = 1; this._nightF = 0; this._duskF = 0;
    this.rain = []; this.snow = []; this.leaves = []; this.flies = [];
    this.stars = [];
    for (let i = 0; i < 130; i++) this.stars.push({ x: Math.random(), y: Math.random() * .7, s: rand(.6, 1.8), ph: rand(0, TAU) });
    this._initBuffers();
  }

  _initBuffers() {
    const n = this.quality === 'low' ? 90 : this.quality === 'medium' ? 170 : 260;
    this.rain = []; this.snow = []; this.leaves = [];
    for (let i = 0; i < n; i++) this.rain.push({ x: Math.random(), y: Math.random(), s: rand(.7, 1.4), l: rand(.5, 1.2) });
    for (let i = 0; i < n * .7; i++) this.snow.push({ x: Math.random(), y: Math.random(), s: rand(.5, 1.5), ph: rand(0, TAU) });
    for (let i = 0; i < 40; i++) this.leaves.push({ x: Math.random(), y: Math.random(), s: rand(.6, 1.3), ph: rand(0, TAU), spin: rand(0, TAU) });
    this.flies = [];
    for (let i = 0; i < 26; i++) this.flies.push({ x: Math.random(), y: Math.random(), ph: rand(0, TAU), sp: rand(.3, .9) });
  }

  setQuality(q) { this.quality = q; this._initBuffers(); }

  setWeather(kind, immediate = false) {
    this.weather = kind;
    this.weatherTimer = rand(60, 160);
    if (immediate) this._fog = kind === 'fog' ? 1 : 0;
    this.onWeatherChange?.(kind);
  }

  update(dt, ctx = {}) {
    const t = this.timePaused ? 0 : dt;
    if (!this.timePaused) this.timeOfDay = (this.timeOfDay + t / this.dayLength) % 1;
    const tod = this.timeOfDay;
    const sunAngle = (tod - .25) * TAU;
    const sunY = Math.sin(sunAngle);
    const dayF = clamp01(smoothstep(-.12, .22, sunY));
    const duskF = clamp01(1 - Math.abs(sunY) / .3) * clamp01(sunY + .3);
    const nightF = 1 - dayF;
    this._dayF = dayF; this._nightF = nightF; this._duskF = duskF;

    if (ctx.regionId) this.regionId = ctx.regionId;
    // weather cycle biased by region
    if (!this.interior) {
      this.weatherTimer -= t;
      if (this.weatherTimer <= 0) {
        const pool = REGION_WEATHER[this.regionId] || ['clear'];
        const pick = pool[(Math.random() * pool.length) | 0];
        if (pick !== this.weather) this.setWeather(pick);
      }
    }
    const w = this.weather;
    const raining = (w === 'rain' || w === 'storm') && !this.interior;
    const snowing = w === 'snow' && !this.interior;

    this.windStrength = .4 + Math.sin((ctx.time || 0) * .13) * .3 + (w === 'storm' ? .9 : 0);
    this._windA += dt * .01;
    this.wind.x = Math.cos(this._windA) * this.windStrength;
    this.wind.z = Math.sin(this._windA * .7) * this.windStrength * .6;

    this._fog = damp(this._fog, w === 'fog' && !this.interior ? 1 : 0, 1.2, dt);
    this.fogAmount = this._fog;

    // ambient darkness
    let ambA = lerp(.78, 0, dayF) * (1 - (raining ? .12 : 0));
    let ambR = 10, ambG = 14, ambB = 38;
    ambR = lerp(ambR, 58, duskF * .7); ambG = lerp(ambG, 30, duskF * .7); ambB = lerp(ambB, 48, duskF * .7);
    if (this.regionId === 'shadow') { ambA = Math.max(ambA, .82); ambR = 14; ambG = 8; ambB = 22; }
    if (this.regionId === 'castle' && dayF > .5) { ambR = lerp(ambR, 30, .4); ambG = lerp(ambG, 26, .4); ambB = lerp(ambB, 36, .4); }
    if (snowing) { ambR = lerp(ambR, 24, .4); ambG = lerp(ambG, 30, .4); ambB = lerp(ambB, 52, .4); }
    this._amb = { r: ambR, g: ambG, b: ambB, a: clamp(ambA, 0, .92) };

    // lightning
    if (w === 'storm' && !this.interior) {
      this.lightningT -= t;
      if (this.lightningT <= 0) {
        this.flash = 1;
        this.lightningT = rand(6, 16);
        const delay = rand(400, 1600);
        setTimeout(() => this.onThunder?.(), delay);
      }
    }
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 4.5);

    // particles (screen space, css px)
    const W = window.innerWidth, H = window.innerHeight;
    const windX = this.wind.x * 26;
    if (raining) this._updateRain(dt, W, H, windX);
    if (snowing) this._updateSnow(dt, W, H, windX);
    const leafRegion = ['village', 'bamboo', 'temple'].includes(this.regionId) && !this.interior;
    this._leavesOn = leafRegion && !raining && !snowing;
    if (this._leavesOn) this._updateLeaves(dt, W, H, windX, ctx.time || 0);
    const flyRegion = ['village', 'bamboo', 'snow'].includes(this.regionId);
    this._fliesOn = flyRegion && nightF > .45 && !this.interior && !raining && !snowing;
    if (this._fliesOn) this._updateFlies(dt, W, H, ctx.time || 0);

    // push to gfx
    this.gfx.setAmbient(this._amb.r, this._amb.g, this._amb.b, this._amb.a);
    let tint = null, ta = 0;
    if (raining) { tint = '#2a3a52'; ta = w === 'storm' ? .3 : .2; }
    else if (snowing) { tint = '#9db4cc'; ta = .16; }
    else if (duskF > .1) { tint = '#c86a3a'; ta = duskF * .14; }
    else if (nightF > .5 && !this.interior) { tint = this.regionId === 'shadow' ? '#180a1c' : '#20284a'; ta = .12; }
    if (this.regionId === 'temple' && dayF > .6) { tint = '#c85a2a'; ta = .06; }
    this.gfx.tint = tint ? { color: tint, alpha: ta } : null;
  }

  _updateRain(dt, W, H, windX) {
    for (const r of this.rain) {
      r.y += (r.s * 900 + windX * 6) * dt / H;
      r.x += windX * dt / W * 3;
      if (r.y > 1.05) { r.y = -.05; r.x = Math.random(); }
      if (r.x > 1.05) r.x -= 1.1; if (r.x < -.05) r.x += 1.1;
    }
  }
  _updateSnow(dt, W, H, windX) {
    for (const s of this.snow) {
      s.y += (s.s * 90 + 20) * dt / H;
      s.x += (windX * 8 + Math.sin(s.ph + s.y * 9) * 14) * dt / W;
      if (s.y > 1.05) { s.y = -.05; s.x = Math.random(); }
      if (s.x > 1.05) s.x -= 1.1; if (s.x < -.05) s.x += 1.1;
    }
  }
  _updateLeaves(dt, W, H, windX, time) {
    const colors = this.regionId === 'temple' ? [0xc8321e, 0xd4562a, 0x8a2a1a]
      : this.regionId === 'bamboo' ? [0x7aa04a, 0x5a8a3a, 0x9ab05a]
        : [0xe8a8c0, 0xf0bcd0, 0xd888a8];
    for (let i = 0; i < this.leaves.length; i++) {
      const l = this.leaves[i];
      l.y += (l.s * 34 + 12) * dt / H;
      l.x += (windX * 10 + Math.sin(l.ph + time * .8) * 20) * dt / W;
      l.spin += dt * 3;
      if (l.y > 1.05) { l.y = -.05; l.x = Math.random(); }
      if (l.x > 1.05) l.x -= 1.1; if (l.x < -.05) l.x += 1.1;
      l.color = colors[i % colors.length];
    }
  }
  _updateFlies(dt, W, H, time) {
    for (const f of this.flies) {
      f.x += Math.sin(time * f.sp + f.ph) * .0006;
      f.y += Math.cos(time * f.sp * .8 + f.ph) * .0005;
      if (f.x < 0) f.x += 1; if (f.x > 1) f.x -= 1;
      if (f.y < 0) f.y += 1; if (f.y > 1) f.y -= 1;
    }
  }

  // screen-space overlay registered on the gfx layer stack
  draw(gfx) {
    const W = gfx.canvas.width, H = gfx.canvas.height;
    gfx.overlay((c, g) => {
      const w = this.weather;
      // stars at night
      if (this._nightF > .4 && w !== 'rain' && w !== 'storm' && this._fog < .4) {
        c.globalAlpha = (this._nightF - .4) * 1.4;
        for (const s of this.stars) {
          const tw = .5 + .5 * Math.sin(g.time * 2 + s.ph);
          c.fillStyle = `rgba(220,230,255,${.35 + tw * .5})`;
          c.fillRect(s.x * W, s.y * H, s.s, s.s);
        }
        c.globalAlpha = 1;
      }
      // fog: soft full-screen veil + two drifting streaks
      if (this._fog > .02) {
        const fg = c.createLinearGradient(0, 0, 0, H);
        fg.addColorStop(0, 'rgba(185,195,205,0)');
        fg.addColorStop(.45, 'rgba(185,195,205,' + (this._fog * .16).toFixed(3) + ')');
        fg.addColorStop(.8, 'rgba(175,186,198,' + (this._fog * .34).toFixed(3) + ')');
        fg.addColorStop(1, 'rgba(170,180,192,' + (this._fog * .22).toFixed(3) + ')');
        c.fillStyle = fg;
        c.fillRect(0, 0, W, H);
        for (let i = 0; i < 2; i++) {
          const yy = H * (.5 + i * .22) + Math.sin(g.time * .1 + i * 2.4) * H * .05;
          const cx = ((g.time * (8 + i * 5)) % (W * 1.6)) + W * .15;
          c.save();
          c.translate(cx, yy);
          c.scale(1, .16);
          const rg = c.createRadialGradient(0, 0, 0, 0, 0, W * .5);
          rg.addColorStop(0, 'rgba(190,200,210,' + (this._fog * .16).toFixed(3) + ')');
          rg.addColorStop(.6, 'rgba(190,200,210,' + (this._fog * .08).toFixed(3) + ')');
          rg.addColorStop(1, 'rgba(190,200,210,0)');
          c.fillStyle = rg;
          c.fillRect(-W * .5, -W * .5, W, W);
          c.restore();
        }
      }
      // rain
      if ((w === 'rain' || w === 'storm') && !this.interior) {
        c.strokeStyle = 'rgba(170,190,220,.5)';
        c.lineWidth = Math.max(1, H / 900);
        c.beginPath();
        for (const r of this.rain) {
          const x = r.x * W, y = r.y * H;
          c.moveTo(x, y);
          c.lineTo(x - this.wind.x * 10 * r.l, y + r.l * H * .035);
        }
        c.stroke();
      }
      // snow
      if (w === 'snow' && !this.interior) {
        c.fillStyle = 'rgba(240,246,252,.85)';
        for (const s of this.snow) {
          c.fillRect(s.x * W, s.y * H, s.s * 1.6, s.s * 1.6);
        }
      }
      // leaves / petals
      if (this._leavesOn) {
        for (const l of this.leaves) {
          c.save();
          c.translate(l.x * W, l.y * H);
          c.rotate(l.spin);
          c.fillStyle = css(l.color || 0xe8a8c0);
          c.globalAlpha = .8;
          c.fillRect(-l.s * 2.4, -l.s * 1.2, l.s * 4.8, l.s * 2.4);
          c.restore();
        }
        c.globalAlpha = 1;
      }
      // fireflies
      if (this._fliesOn) {
        for (const f of this.flies) {
          const tw = .4 + .6 * Math.abs(Math.sin(g.time * 1.6 + f.ph));
          c.globalAlpha = tw * .9;
          c.fillStyle = 'rgba(190,255,150,.9)';
          c.beginPath();
          c.arc(f.x * W, f.y * H * .8, 1.6 + tw, 0, TAU);
          c.fill();
        }
        c.globalAlpha = 1;
      }
      // lightning flash tint
      if (this.flash > .02) {
        c.globalAlpha = this.flash * .5;
        c.fillStyle = '#dce8ff';
        c.fillRect(0, 0, W, H);
        c.globalAlpha = 1;
      }
      // subtle vignette
      const vg = c.createRadialGradient(W / 2, H / 2, H * .42, W / 2, H / 2, H * .95);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,.42)');
      c.fillStyle = vg;
      c.fillRect(0, 0, W, H);
    });
  }
}