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
      panner.panningModel = 'HRTF';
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
    const L = ctx.listener;
    const p = cam.position;
    const f = cam.getWorldDirection(cam.userData.tmp || (cam.userData.tmp = cam.position.clone()));
    if (L.positionX) {
      L.positionX.setTargetAtTime(p.x, t, 0.02); L.positionY.setTargetAtTime(p.y, t, 0.02); L.positionZ.setTargetAtTime(p.z, t, 0.02);
      L.forwardX.setTargetAtTime(f.x, t, 0.02); L.forwardY.setTargetAtTime(f.y, t, 0.02); L.forwardZ.setTargetAtTime(f.z, t, 0.02);
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(f.x, f.y, f.z, 0, 1, 0);
    }
    const mute = paused ? 0 : 1;
    for (const e of this.cars) {
      const c = e.car, pt = c.powertrain;
      const rpm = pt.rpm;
      e.loadBlend = moveTowards(e.loadBlend, c.throttle > 0.15 && !pt.shifting ? 1 : 0, dt * 8);
      let doppler = 1;
      if (e.panner) {
        const pos = c.rootPos;
        e.panner.positionX.setTargetAtTime(pos.x, t, 0.02);
        e.panner.positionY.setTargetAtTime(pos.y + 0.6, t, 0.02);
        e.panner.positionZ.setTargetAtTime(pos.z, t, 0.02);
        // 都卜勒：沿視線方向的相對速度
        const dx = pos.x - p.x, dy = pos.y - p.y, dz = pos.z - p.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        const vr = (c.body.v.x * dx + c.body.v.y * dy + c.body.v.z * dz) / d;
        doppler = clamp(343 / (343 + vr), 0.7, 1.4);
      }
      for (let i = 0; i < 3; i++) {
        const w = weight(rpm, i) * mute;
        const pitch = clamp((rpm / CLIP_RPM[i]) * doppler, 0.4, 2.4);
        if (e.on[i]) {
          e.on[i].src.playbackRate.setTargetAtTime(pitch, t, 0.015);
          e.on[i].g.gain.setTargetAtTime(w * (e.off[i] ? 0.15 + 0.75 * e.loadBlend : 0.9), t, 0.02);
        }
        if (e.off[i]) {
          e.off[i].src.playbackRate.setTargetAtTime(pitch, t, 0.015);
          e.off[i].g.gain.setTargetAtTime(w * (0.55 - 0.5 * e.loadBlend), t, 0.02);
        }
      }
      // 胎噪：四輪最大的合成滑移（只在柏油、路緣石上）
      let slip = 0;
      for (const w of c.wheels) if (w.grounded && (!w.surface || ['asphalt', 'kerb', 'apron'].includes(w.surface.kind))) slip = Math.max(slip, w.tire.combinedSlip);
      const sp = c.speedKmh;
      const sq = invLerp(0.95, 1.8, slip) * invLerp(10, 40, sp);
      e.squeal.g.gain.setTargetAtTime(sq * 0.5 * mute, t, 0.05);
      e.squeal.src.playbackRate.setTargetAtTime(0.9 + clamp01(slip - 1) * 0.25, t, 0.05);
      if (e.wind) {
        e.wind.g.gain.setTargetAtTime(invLerp(60, 330, sp) * 0.45 * mute, t, 0.05);
        e.wind.src.playbackRate.setTargetAtTime(0.8 + sp / 600, t, 0.05);
      }
      if (pt.lastShiftTime > e.lastShift) {
        e.lastShift = pt.lastShiftTime;
        if (!paused && (pt.lastShiftDirection > 0 || e.isPlayer))
          this.playOnce(this.b.shift, pt.lastShiftDirection > 0 ? 0.6 : 0.35, e.panner || this.master);
      }
    }
    // 碰撞聲：用換檔聲降頻當作撞擊聲
    for (const ev of impacts) {
      if (ev.strength < 0.4 || paused) continue;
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
