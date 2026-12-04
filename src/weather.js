// ============================================================
// weather.js — day/night cycle, dynamic weather (clear/cloudy/
// rain/storm/snow/fog), rain streaks, snowfall, drifting sakura
// petals, fireflies, fog veils, wind, lightning — all drawn in
// 2D on top of the canvas renderer. Drives the lighting rig's
// ambient darkness + tint. No 3D.
// ============================================================
import { clamp, lerp, rand, damp, smoothstep, TAU, clamp01 } from './util.js';
import { mixHex } from './vec.js';

export class Weather {
  constructor(gfx) {
    this.gfx = gfx;
    this.timeOfDay = .32;       // 0..1 (0 = midnight)
    this.dayLength = 1400;      // seconds per full day
    this.timePaused = false;
    this.quality = 'high';
    this.wind = { x: .6, z: .3 };
    this.windStrength = .5;
    this._windA = 0;
    this.weather = 'clear';
    this.weatherTimer = rand(60, 150);
    this.interior = false;
    this.lightningT = rand(4, 12);
    this.flash = 0;
    this.onThunder = null;
    this.onWeatherChange = null;
    this.fogAmount = 0;         // eased 0..1 (fog weather)
    this._fog = 0;
    // eased render state
    this._amb = { r: 10, g: 14, b: 38, a: 0 };
    this._dayF = 1; this._nightF = 0; this._duskF = 0;
    // particle buffers (screen-space, in CSS px)
    this.rain = []; this.snow = []; this.petals = []; this.flies = [];
    this.stars = [];
    for (let i = 0; i < 140; i++) this.stars.push({ x: Math.random(), y: Math.random() * .8, s: rand(.6, 1.8), ph: rand(0, TAU) });
    this._petalCv = null;
    this._fogCv = null;
    this._initBuffers();
  }

  _initBuffers() {
    const q = this.quality;
    const rn = q === 'low' ? 90 : q === 'medium' ? 170 : 260;
    for (let i = 0; i < rn; i++) this.rain.push({ x: Math.random(), y: Math.random(), v: rand(1.1, 1.6), len: rand(10, 22) });
    const sn = q === 'low' ? 60 : q === 'medium' ? 120 : 190;
    for (let i = 0; i < sn; i++) this.snow.push({ x: Math.random(), y: Math.random(), ph: rand(0, TAU), s: rand(1, 2.6), v: rand(.35, .8) });
    const pn = q === 'low' ? 30 : 80;
    for (let i = 0; i < pn; i++) this.petals.push({ x: Math.random(), y: Math.random(), ph: rand(0, TAU), sp: rand(.5, 1.4), rot: rand(0, TAU), spin: rand(-2, 2) });
    const fn = q === 'low' ? 14 : 34;
    for (let i = 0; i < fn; i++) this.flies.push({ x: Math.random(), y: Math.random(), ph: rand(0, TAU), b: rand(.2, 1), sp: rand(.3, .9) });
  }

  setQuality(q) {
    this.quality = q;
    this.rain.length = 0; this.snow.length = 0; this.petals.length = 0; this.flies.length = 0;
    this._initBuffers();
  }

  setWeather(kind, immediate = false) {
    if (this.weather === kind && !immediate) return;
    this.weather = kind;
    if (immediate) this.weatherTimer = rand(70, 200);
    this.onWeatherChange?.(kind);
  }

  _pickWeather(region) {
    const r = Math.random();
    if (!region) return 'clear';
    switch (region.id) {
      case 'snow': return r < .45 ? 'snow' : r < .65 ? 'cloudy' : r < .8 ? 'clear' : 'storm';
      case 'castle': return r < .3 ? 'fog' : r < .5 ? 'storm' : r < .75 ? 'cloudy' : 'clear';
      case 'shrine': return r < .25 ? 'fog' : r < .45 ? 'rain' : r < .7 ? 'cloudy' : 'clear';
      case 'cave': return r < .3 ? 'rain' : r < .6 ? 'cloudy' : 'clear';
      default: return r < .12 ? 'rain' : r < .3 ? 'storm' : r < .55 ? 'cloudy' : 'clear';
    }
  }

  // main update: advances cycle + weather, computes ambient darkness
  update(dt, ctx) {
    const t = this.timePaused ? 0 : dt;
    if (!this.timePaused) this.timeOfDay = (this.timeOfDay + t / this.dayLength) % 1;
    const tod = this.timeOfDay;
    const sunAngle = (tod - .25) * TAU;
    const sunY = Math.sin(sunAngle);
    const dayF = clamp(smoothstep(-.12, .22, sunY), 0, 1);
    const duskF = clamp(1 - Math.abs(sunY) / .3, 0, 1) * clamp(sunY + .3, 0, 1);
    const nightF = 1 - dayF;
    this._dayF = dayF; this._nightF = nightF; this._duskF = duskF;

    // weather cycle
    if (!this.interior) {
      this.weatherTimer -= t;
      if (this.weatherTimer <= 0) {
        this.weather = this._pickWeather(ctx.region);
        this.weatherTimer = rand(70, 200);
        this.onWeatherChange?.(this.weather);
      }
    }
    const w = this.weather;
    const raining = (w === 'rain' || w === 'storm') && !this.interior;
    const snowing = (w === 'snow' || (w === 'storm' && ctx.region?.id === 'snow')) && !this.interior;

    // wind
    this.windStrength = .4 + Math.sin((ctx.time || 0) * .13) * .3 + (w === 'storm' ? .9 : 0);
    this._windA += dt * .01;
    this.wind.x = Math.cos(this._windA) * this.windStrength;
    this.wind.z = Math.sin(this._windA * .7) * this.windStrength * .6;

    // fog easing
    this._fog = damp(this._fog, w === 'fog' && !this.interior ? 1 : 0, 1.2, dt);

    // ---- ambient darkness for the lighting rig ----
    let ambA = lerp(.74, 0, clamp01(dayF)) * (1 - (raining ? .12 : 0));
    let ambR = 10, ambG = 14, ambB = 38;
    // dusk warm shade
    ambR = lerp(ambR, 58, duskF * .7); ambG = lerp(ambG, 30, duskF * .7); ambB = lerp(ambB, 48, duskF * .7);
    // snow glare: slightly brighter but cooler
    if (snowing) { ambR = lerp(ambR, 24, .4); ambG = lerp(ambG, 30, .4); ambB = lerp(ambB, 52, .4); }
    if (this.interior) {
      ambA = this._interiorDark(ctx);
      const dk = ctx.region?.dungeon === 'cave' || ctx.region?.id === 'cave';
      ambR = dk ? 26 : 12; ambG = dk ? 14 : 16; ambB = dk ? 10 : 26;
    }
    this._amb = { r: ambR, g: ambG, b: ambB, a: clamp(ambA, 0, .92) };

    // ---- lightning ----
    if (w === 'storm' && !this.interior) {
      this.lightningT -= t;
      if (this.lightningT <= 0) {
        this.flash = 1;
        this.lightningT = rand(6, 18);
        const delay = rand(400, 1800);
        setTimeout(() => this.onThunder?.(), delay);
      }
    }
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 4.5);

    // ---- move particles (screen space) ----
    const W = window.innerWidth, H = window.innerHeight;
    const windX = this.wind.x * 26, windZ = this.wind.z * 26;
    if (raining) this._updateRain(dt, W, H, windX);
    if (snowing) this._updateSnow(dt, W, H, windX, ctx.time || 0);
    const petalRegion = ctx.region && (ctx.region.id === 'sakura' || ctx.region.id === 'village') && !this.interior;
    this._petalsOn = petalRegion;
    if (petalRegion) this._updatePetals(dt, W, H, windX, ctx.time || 0);
    const flyRegion = ctx.region && ['bamboo', 'forest', 'sakura', 'village', 'wilds'].includes(ctx.region.id);
    this._fliesOn = flyRegion && nightF > .45 && !this.interior && !raining && !snowing;
    if (this._fliesOn) this._updateFlies(dt, W, H, ctx.time || 0);

    // ---- push state into gfx ----
    this.gfx.setAmbient(this._amb.r, this._amb.g, this._amb.b, this._amb.a);
    // tint: rain/cold/fog moods
    let tint = null, ta = 0;
    if (raining) { tint = '#2a3a52'; ta = w === 'storm' ? .3 : .2; }
    else if (snowing) { tint = '#9db4cc'; ta = .16; }
    else if (duskF > .1) { tint = '#c86a3a'; ta = duskF * .14; }
    else if (nightF > .5 && !this.interior) { tint = '#20284a'; ta = .12; }
    if (this.interior) {
      const dk = ctx.region?.dungeon === 'cave' || ctx.region?.id === 'cave';
      tint = dk ? '#3a1c08' : '#101830'; ta = .22;
    }
    this.gfx.tint = tint ? { color: tint, alpha: ta } : null;

    // remember state for the draw pass (layers are registered by game._render)
    this._raining = raining; this._snowing = snowing;
    this._W = W; this._H = H;
  }

  // registered once per frame by the game render pass
  draw(gfx) {
    gfx.overlay((c, g) => this._drawOverlay(c, g, this._raining, this._snowing, this._W || window.innerWidth, this._H || window.innerHeight));
  }

  _interiorDark(ctx) {
    const dk = ctx.region?.dungeon === 'cave' || ctx.region?.id === 'cave';
    return dk ? .58 : .66;
  }

  _updateRain(dt, W, H, windX) {
    for (const d of this.rain) {
      d.y += d.v * dt * 1.6;
      d.x += (windX / W) * dt * 2.4;
      if (d.y > 1.05) { d.y = -.05; d.x = Math.random(); }
      if (d.x > 1.05) d.x -= 1.1;
      if (d.x < -.05) d.x += 1.1;
    }
  }
  _updateSnow(dt, W, H, windX, time) {
    for (const s of this.snow) {
      s.y += s.v * dt * .22;
      s.x += (Math.sin(time * s.ph) * .4 + windX / W * .8) * dt;
      if (s.y > 1.05) { s.y = -.03; s.x = Math.random(); }
      if (s.x > 1.05) s.x -= 1.1; else if (s.x < -.05) s.x += 1.1;
    }
  }
  _updatePetals(dt, W, H, windX, time) {
    for (const p of this.petals) {
      p.y += (.05 + p.sp * .04) * dt;
      p.x += (Math.sin(time * 1.1 + p.ph) * .02 + windX / W * .5) * dt * 3;
      p.rot += p.spin * dt;
      if (p.y > 1.05) { p.y = -.05; p.x = Math.random(); }
      if (p.x > 1.05) p.x -= 1.1; else if (p.x < -.05) p.x += 1.1;
    }
  }
  _updateFlies(dt, W, H, time) {
    for (const f of this.flies) {
      f.x += Math.sin(time * f.sp + f.ph) * dt * .04;
      f.y += Math.cos(time * f.sp * 1.3 + f.ph) * dt * .03;
      f.b = .4 + .6 * (0.5 + 0.5 * Math.sin(time * (1.5 + f.sp) + f.ph * 3));
      if (f.x > 1.05) f.x -= 1.1; else if (f.x < -.05) f.x += 1.1;
      if (f.y > 1.05) f.y -= 1.1; else if (f.y < -.05) f.y += 1.1;
    }
  }

  _petalSprite() {
    if (this._petalCv) return this._petalCv;
    const c = document.createElement('canvas'); c.width = c.height = 10;
    const x = c.getContext('2d');
    x.fillStyle = '#f2b0c2';
    x.beginPath(); x.ellipse(5, 5, 4.2, 2.4, .5, 0, 7); x.fill();
    x.fillStyle = 'rgba(255,255,255,.45)';
    x.beginPath(); x.ellipse(3.6, 4, 1.6, .9, .5, 0, 7); x.fill();
    this._petalCv = c;
    return c;
  }
  _fogSprite() {
    if (this._fogCv) return this._fogCv;
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(128, 64, 8, 128, 64, 120);
    g.addColorStop(0, 'rgba(200,210,225,.55)');
    g.addColorStop(.6, 'rgba(200,210,225,.22)');
    g.addColorStop(1, 'rgba(200,210,225,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 128);
    this._fogCv = c;
    return c;
  }

  _drawOverlay(c, g, raining, snowing, W, H) {
    const dpr = g.dpr;
    c.save();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const time = g.time;
    // ----- stars (night, above everything as distant points) -----
    if (this._nightF > .35 && !this.interior && this.weather !== 'cloudy' && this.weather !== 'storm' && this.weather !== 'fog') {
      c.globalAlpha = (this._nightF - .35) * 1.2;
      for (const s of this.stars) {
        const tw = .5 + .5 * Math.sin(time * 2 + s.ph);
        c.fillStyle = `rgba(235,240,255,${.35 + tw * .5})`;
        c.fillRect(s.x * W, s.y * H, s.s, s.s);
      }
      c.globalAlpha = 1;
    }
    // ----- fog veils -----
    if (this._fog > .02) {
      const spr = this._fogSprite();
      for (let i = 0; i < 7; i++) {
        const fx = ((time * (6 + i * 2) + i * 337) % (W + 500)) - 250;
        const fy = H * (.15 + (i * .13 + .1 * Math.sin(time * .2 + i)));
        const fw = 380 + i * 90, fh = 130 + i * 26;
        c.globalAlpha = this._fog * (.1 + .05 * Math.sin(time * .3 + i * 2));
        c.drawImage(spr, fx, fy, fw, fh);
      }
      c.globalAlpha = 1;
      // constant gentle mist at night
      if (this._nightF > .4 && !this.interior) {
        c.globalAlpha = (this._nightF - .4) * .16;
        for (let i = 0; i < 4; i++) {
          const fx = ((time * (3 + i) + i * 411) % (W + 600)) - 300;
          c.drawImage(spr, fx, H * (.55 + i * .1), 560, 160);
        }
        c.globalAlpha = 1;
      }
    }
    // ----- rain -----
    if (raining) {
      const storm = this.weather === 'storm';
      c.strokeStyle = storm ? 'rgba(190,210,235,.5)' : 'rgba(157,184,204,.42)';
      c.lineWidth = 1.1;
      c.beginPath();
      for (const d of this.rain) {
        const x = d.x * W, y = d.y * H;
        const slant = this.wind.x * 3.2;
        c.moveTo(x, y);
        c.lineTo(x - slant * d.len * .12, y + d.len * d.v);
      }
      c.stroke();
      // ground splash flecks
      if (storm || Math.random() < .4) {
        c.fillStyle = 'rgba(190,215,235,.25)';
        for (let i = 0; i < 8; i++) {
          const sx = Math.random() * W, sy = Math.random() * H;
          c.fillRect(sx, sy, 2, 1);
        }
      }
    }
    // ----- snow -----
    if (snowing) {
      c.fillStyle = 'rgba(240,246,255,.85)';
      for (const s of this.snow) {
        c.globalAlpha = .5 + .4 * Math.sin(s.ph + time);
        c.beginPath(); c.arc(s.x * W, s.y * H, s.s, 0, 7); c.fill();
      }
      c.globalAlpha = 1;
    }
    // ----- petals -----
    if (this._petalsOn) {
      const spr = this._petalSprite();
      for (const p of this.petals) {
        c.save();
        c.translate(p.x * W, p.y * H);
        c.rotate(p.rot);
        c.globalAlpha = .8;
        c.drawImage(spr, -5, -5, 10, 10);
        c.restore();
      }
      c.globalAlpha = 1;
    }
    // ----- fireflies -----
    if (this._fliesOn) {
      c.globalCompositeOperation = 'lighter';
      for (const f of this.flies) {
        const a = f.b * .8;
        c.fillStyle = `rgba(190,255,120,${a})`;
        c.beginPath(); c.arc(f.x * W, f.y * H, 1.6, 0, 7); c.fill();
        c.fillStyle = `rgba(190,255,120,${a * .25})`;
        c.beginPath(); c.arc(f.x * W, f.y * H, 4.4, 0, 7); c.fill();
      }
      c.globalCompositeOperation = 'source-over';
    }
    c.restore();
  }

  get isNight() { return this.timeOfDay < .22 || this.timeOfDay > .8; }
  get nightFactor() { return this._nightF; }
}