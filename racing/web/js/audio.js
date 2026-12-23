// 引擎聲：依轉速在 3 個取樣之間交叉淡化並調整音高，油門開/關各一組；換檔聲、胎噪、風切。
// AI 車用 3D 定位音效（含距離衰減與都卜勒）。音檔由 racing/tools/gen_engine_audio.py 合成。
import { invLerp, clamp, clamp01, moveTowards } from './math.js';

const CLIP_RPM = [4500, 8000, 11500];

function weight(rpm, i) {
  const c = CLIP_RPM[i];
  const lo = i > 0 ? CLIP_RPM[i - 1] : 0;
  const hi = i < 2 ? CLIP_RPM[i + 1] : 99999;
  if (rpm <= c) return i === 0 ? 1 : invLerp(lo, c, rpm);
  return i === 2 ? 1 : 1 - invLerp(c, hi, rpm);
}

export class GameAudio {
  constructor(ctx, buffers) {
    this.ctx = ctx;
    this.b = buffers;
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    // 輕微壓縮，避免多台車同時很吵時爆音
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.cars = [];
    this.lastShift = new Map();
  }

  setVolume(v) { this.master.gain.value = v; }

  loop(buffer, dest) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(g).connect(dest);
    src.start(0, Math.random() * buffer.duration * 0.9);
    return { src, g };
  }

  attach(car, isPlayer) {
    const ctx = this.ctx, b = this.b;
    let out = this.master;
    let panner = null;
    if (!isPlayer) {
      panner = ctx.createPanner();
      panner.panningModel = 'equalpower'; // HRTF 很吃 CPU，9 台車同時用容易讓聲音和畫面卡頓
      panner.distanceModel = 'inverse';
      panner.refDistance = 12;
      panner.maxDistance = 800;
      panner.rolloffFactor = 1.3;
      panner.connect(this.master);
      out = panner;
    }
    const entry = {
      car, isPlayer, panner, loadBlend: 0,
      on: [0, 1, 2].map((i) => (isPlayer || i > 0 ? this.loop(b[`engine_on_${['low', 'mid', 'high'][i]}`], out) : null)),
      off: [0, 1, 2].map((i) => (isPlayer ? this.loop(b[`engine_off_${['low', 'mid', 'high'][i]}`], out) : null)),
      squeal: this.loop(b.tyre_squeal, out),
      wind: isPlayer ? this.loop(b.wind, out) : null,
      lastShift: car.powertrain.lastShiftTime,
    };
    this.cars.push(entry);
  }

  /** 雨聲：濾過的雜訊，直接算出來，不用多下載檔案 */
  addRain() {
    const ctx = this.ctx, len = ctx.sampleRate * 3, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; lp += (w - lp) * 0.35; d[i] = lp * 0.5 + (Math.random() < 0.0009 ? w * 0.5 : 0); }
      for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[len - 4000 + i] * (1 - k); } // 接縫
    }
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = (len - 4000) / ctx.sampleRate;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 500;
    const g = ctx.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(this.master); s.start();
    this.rain = g;
  }

  playOnce(buffer, gain, dest = this.master) {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    s.connect(g).connect(dest);
    s.start();
  }

  /** listener：攝影機（位置、前方、上方），paused：暫停時靜音 */
  update(dt, cam, paused, impacts) {
    const ctx = this.ctx, t = ctx.currentTime;
    // 參數每秒更新 30 次就夠了（每次更新都會在聲音執行緒排一個事件），而且只有變動夠大才送
    this.acc = (this.acc || 0) + dt;
    const doParams = this.acc >= 1 / 30 || paused !== this.wasPaused;
    this.wasPaused = paused;
    if (doParams) this.acc = 0;
    const set = (param, v, tc, eps = 0.004) => {
      if (Math.abs((param._v ?? -1e9) - v) < eps) return;
      param._v = v;
      param.setTargetAtTime(v, t, tc);
    };
    const L = ctx.listener;
    const p = cam.position;
    const f = cam.getWorldDirection(cam.userData.tmp || (cam.userData.tmp = cam.position.clone()));
    if (!doParams) { /* 這一格不更新參數 */ } else if (L.positionX) {
      set(L.positionX, p.x, 0.03, 0.05); set(L.positionY, p.y, 0.03, 0.05); set(L.positionZ, p.z, 0.03, 0.05);
      set(L.forwardX, f.x, 0.03, 0.01); set(L.forwardY, f.y, 0.03, 0.01); set(L.forwardZ, f.z, 0.03, 0.01);
      if (L.upY.value !== 1) { L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(f.x, f.y, f.z, 0, 1, 0);
    }
    const mute = paused ? 0 : 1;
    if (this.rain && doParams) set(this.rain.gain, 0.16 * mute, 0.3);
    for (const e of this.cars) {
      const c = e.car, pt = c.powertrain;
      const rpm = pt.rpm;
      e.loadBlend = moveTowards(e.loadBlend, c.throttle > 0.15 && !pt.shifting ? 1 : 0, dt * 8);
      let doppler = 1;
      if (e.panner && doParams) {
        const pos = c.rootPos;
        set(e.panner.positionX, pos.x, 0.03, 0.05);
        set(e.panner.positionY, pos.y + 0.6, 0.03, 0.05);
        set(e.panner.positionZ, pos.z, 0.03, 0.05);
        // 都卜勒：沿視線方向的相對速度
        const dx = pos.x - p.x, dy = pos.y - p.y, dz = pos.z - p.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        const vr = (c.body.v.x * dx + c.body.v.y * dy + c.body.v.z * dz) / d;
        doppler = clamp(343 / (343 + vr), 0.7, 1.4);
      }
      for (let i = 0; i < 3 && doParams; i++) {
        const w = weight(rpm, i) * mute;
        const pitch = clamp((rpm / CLIP_RPM[i]) * doppler, 0.4, 2.4);
        if (e.on[i]) {
          set(e.on[i].src.playbackRate, pitch, 0.025, 0.002);
          set(e.on[i].g.gain, w * (e.off[i] ? 0.15 + 0.75 * e.loadBlend : 0.9), 0.03);
        }
        if (e.off[i]) {
          set(e.off[i].src.playbackRate, pitch, 0.025, 0.002);
          set(e.off[i].g.gain, w * (0.55 - 0.5 * e.loadBlend), 0.03);
        }
      }
      // 胎噪：四輪最大的合成滑移（只在柏油、路緣石上）
      let slip = 0;
      if (doParams) for (const w of c.wheels) if (w.grounded && (!w.surface || (w.surface.kind !== 'grass' && w.surface.kind !== 'gravel'))) slip = Math.max(slip, w.tire.combinedSlip);
      const sp = c.speedKmh;
      const sq = invLerp(0.95, 1.8, slip) * invLerp(10, 40, sp);
      if (doParams) {
        set(e.squeal.g.gain, sq * 0.5 * mute, 0.05);
        set(e.squeal.src.playbackRate, 0.9 + clamp01(slip - 1) * 0.25, 0.05);
        if (e.wind) {
          set(e.wind.g.gain, invLerp(60, 330, sp) * 0.45 * mute, 0.05);
          set(e.wind.src.playbackRate, 0.8 + sp / 600, 0.05);
        }
      }
      if (pt.lastShiftTime > e.lastShift) {
        e.lastShift = pt.lastShiftTime;
        if (!paused && (pt.lastShiftDirection > 0 || e.isPlayer))
          this.playOnce(this.b.shift, pt.lastShiftDirection > 0 ? 0.6 : 0.35, e.panner || this.master);
      }
    }
    // 碰撞聲：用換檔聲降頻當作撞擊聲
    this.impactCool = Math.max(0, (this.impactCool || 0) - dt);
    for (const ev of impacts) {
      if (ev.strength < 0.4 || paused || this.impactCool > 0) continue;
      this.impactCool = 0.15; // 貼著牆磨的時候不要每一格都新增聲音
      const s = this.ctx.createBufferSource();
      s.buffer = this.b.shift;
      s.playbackRate.value = 0.35;
      const g = this.ctx.createGain();
      g.gain.value = Math.min(1, ev.strength * 0.3);
      s.connect(g).connect(this.master);
      s.start();
    }
  }
}
