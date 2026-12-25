// 音效合成：純函式，回傳 Float32Array（單聲道）。全部原創，不使用任何錄音檔
const TAU = Math.PI * 2;

function noise(seed = 1) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s / 2147483647) * 2 - 1; };
}

function render(sr, seconds, fn) {
  const n = Math.floor(sr * seconds);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = fn(i / sr, i);
  // 結尾淡出，避免喀聲
  const f = Math.min(n, Math.floor(sr * 0.008));
  for (let i = 0; i < f; i++) out[n - 1 - i] *= i / f;
  return out;
}

const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));

function normalize(buf, peak) {
  let m = 0;
  for (const v of buf) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < buf.length; i++) buf[i] *= peak / m;
  return buf;
}

// 一階低通／帶通用的小濾波器
function lowpass(cut, sr) { let y = 0; const k = 1 - Math.exp(-TAU * cut / sr); return (x) => (y += (x - y) * k); }
function band(f, q, sr) {
  const w = TAU * f / sr, a = Math.sin(w) / (2 * q), b0 = a, a0 = 1 + a, a1 = -2 * Math.cos(w), a2 = 1 - a;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = (b0 * x - b0 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}

/**
 * 皮球悶響：低頻的「咚」加上手掌的「啪」（slap）。
 * 頻率分布與衰減照原作遊玩影片的聲音量測：最響的在 100～200 Hz，往上每八度約降 3～4 dB，20 毫秒內就收掉大半
 */
function thump(sr, { f0, f1, len, slap, seed }) {
  const n = noise(seed), lp = lowpass(3200, sr), hp = lowpass(500, sr), mid = band(850, 0.6, sr);
  let ph = 0;
  return normalize(render(sr, len, (t) => {
    ph += (f1 + (f0 - f1) * Math.exp(-t / 0.01)) / sr;
    const w = n(), x = lp(w);
    const body = 0.85 * env(t, 0.003, 0.017) + 0.15 * env(t, 0.001, len * 0.25);
    return Math.sin(ph * TAU) * body + ((x - hp(x)) * 0.5 + mid(w) * 1.7) * slap * env(t, 0.0005, 0.012) + Math.sin(ph * TAU * 2.7) * 0.22 * env(t, 0.001, 0.02);
  }), 0.9);
}

export const SOUNDS = {
  receive: (sr) => thump(sr, { f0: 230, f1: 118, len: 0.24, slap: 1.7, seed: 11 }),
  set: (sr) => thump(sr, { f0: 340, f1: 165, len: 0.13, slap: 0.8, seed: 23 }),
  spike: (sr) => thump(sr, { f0: 420, f1: 92, len: 0.36, slap: 2.0, seed: 37 }),
  serve: (sr) => thump(sr, { f0: 330, f1: 105, len: 0.3, slap: 1.7, seed: 41 }),
  block: (sr) => thump(sr, { f0: 290, f1: 85, len: 0.34, slap: 2.0, seed: 53 }),
  floor: (sr) => thump(sr, { f0: 170, f1: 72, len: 0.4, slap: 0.5, seed: 61 }),
  /** 完美：上行的三個鈴音 */
  perfect: (sr) => normalize(render(sr, 0.75, (t) => [[0, 1174.7], [0.055, 1568], [0.11, 2349.3]].reduce((s, [d, f]) => {
    const u = t - d;
    return u < 0 ? s : s + (Math.sin(TAU * f * u) + 0.35 * Math.sin(TAU * f * 2.76 * u) * Math.exp(-u / 0.05)) * env(u, 0.002, 0.17);
  }, 0)), 0.55),
  whistle: (sr) => {
    const n = noise(71), bp = band(2900, 9, sr);
    let ph = 0;
    return normalize(render(sr, 0.42, (t) => { // 長度與音高：量測
      const trill = 1 + 0.035 * Math.sin(TAU * 34 * t);
      ph += (2850 * trill) / sr;
      const e = Math.min(1, t / 0.015) * Math.min(1, (0.42 - t) / 0.05);
      return (Math.sin(ph * TAU) * 0.7 + Math.sin(ph * TAU * 1.012) * 0.35 + bp(n()) * 1.6) * e * (0.72 + 0.28 * Math.sin(TAU * 34 * t));
    }), 0.5);
  },
  squeak: (sr) => {
    let ph = 0;
    const n = noise(83);
    return normalize(render(sr, 0.13, (t) => {
      ph += (1250 + 900 * Math.sin(t * 22) + n() * 120) / sr;
      return (((ph % 1) * 2 - 1) * 0.5 + Math.sin(ph * TAU) * 0.6) * env(t, 0.012, 0.035);
    }), 0.32);
  },
  net: (sr) => {
    const n = noise(97), lp = lowpass(1500, sr);
    return normalize(render(sr, 0.4, (t) => lp(n()) * env(t, 0.004, 0.09) + Math.sin(TAU * 74 * t) * 0.3 * env(t, 0.004, 0.12)), 0.5);
  },
  slide: (sr) => {
    const n = noise(101), bp = band(700, 1.1, sr);
    return normalize(render(sr, 0.5, (t) => bp(n()) * env(t, 0.03, 0.16)), 0.42);
  },
  /** 觀眾歡呼：很多個不同音高的人聲（濾過的雜訊）疊起來 */
  cheer: (sr) => {
    const n = noise(113);
    const voices = Array.from({ length: 7 }, (_, i) => ({ f: band(480 + i * 210, 3.2, sr), g: 1 / (1 + i * 0.35), r: 3.1 + i * 0.7, p: i }));
    return normalize(render(sr, 2.4, (t) => {
      const x = n();
      return voices.reduce((s, v) => s + v.f(x) * v.g * (0.7 + 0.3 * Math.sin(TAU * v.r * t + v.p)), 0) * Math.min(1, t / 0.14) * Math.min(1, (2.4 - t) / 1.5);
    }), 0.6);
  },
  /** 觀眾低語，可無縫循環 */
  ambience: (sr) => {
    const len = 4, n = noise(131), a = band(320, 0.9, sr), b = band(820, 1.2, sr);
    const raw = render(sr, len + 0.5, (t) => { const x = n(); return a(x) + b(x) * 0.45 * (0.7 + 0.3 * Math.sin(TAU * 0.5 * t)); });
    const N = Math.floor(sr * len), F = Math.floor(sr * 0.5);
    const out = raw.slice(0, N);
    for (let i = 0; i < F; i++) { const u = i / F; out[i] = raw[i] * Math.sqrt(u) + raw[N + i] * Math.sqrt(1 - u); }
    return normalize(out, 0.4);
  },
  click: (sr) => normalize(render(sr, 0.06, (t) => Math.sin(TAU * (900 - 4000 * t) * t) * env(t, 0.001, 0.014)), 0.35),
};

/** 體育館殘響（立體聲脈衝響應） */
export function gymImpulse(sr, seconds = 1.5) {
  return [151, 173].map((seed) => {
    const n = noise(seed), lp = lowpass(3600, sr);
    return render(sr, seconds, (t) => lp(n()) * Math.exp(-t / 0.32) * (t < 0.012 ? 0 : 1));
  });
}

/** 比賽事件 → 要播的音效（純函式）。@returns [{name, gain, rate}] */
export function soundsFor(e) {
  switch (e.type) {
    case 'hit': {
      // 扣球、跳發的大小聲看力道，其餘看碰得正不正
      const name = e.kind === 'serve' && !e.jump ? 'receive' : e.kind;
      const k = e.kind === 'spike' || e.kind === 'serve' ? e.power ?? 0 : e.quality;
      const out = [{ name, gain: 0.55 + 0.45 * k, rate: 0.94 + 0.12 * k }];
      if ((e.power ?? 0) >= 0.75) out.push({ name: 'perfect', gain: 0.5, rate: 1 });
      return out;
    }
    case 'toss': return [{ name: 'set', gain: 0.35, rate: 0.9 }];
    case 'concussed': return [{ name: 'net', gain: 0.8, rate: 0.85 }, { name: 'floor', gain: 0.6, rate: 0.8 }];
    case 'net-touch': return [{ name: 'net', gain: 0.8, rate: 1 }];
    case 'point': return [...(e.reason === 'in' || e.reason === 'out' ? [{ name: 'floor', gain: 0.9, rate: 1 }] : []), { name: 'whistle', gain: 0.5, rate: 1, delay: 0.35 }, { name: 'cheer', gain: 0.6, rate: 1 }];
    case 'serve-ready': return [{ name: 'whistle', gain: 0.16, rate: 0.97 }];
    case 'set-end': case 'match-end': return [{ name: 'cheer', gain: 1, rate: 0.95 }];
    case 'knockdown': return [{ name: 'floor', gain: 0.5, rate: 0.85 }];
    default: return [];
  }
}
