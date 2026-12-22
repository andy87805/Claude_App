// 幽靈車（計時賽）：錄下一圈、存進瀏覽器、照時間重播。只有邏輯，畫面在 ghostview.js。
// 圈資料 lap = { time, team, n, data }：data 每筆 7 個數（車的位置 xyz、方向四元數 xyzw），第 k 筆在 k / 20 秒；
// 最後一筆在終點之後一點點（照最後的速度外推），所以整圈都能內插。
// 另外可能帶著 trace（分段時間，race.js 用，不存檔）。
import { V3, Quat } from './math.js';
import { TRACE_STEP, closeTrace } from './race.js';

const HZ = 20, W = 7, MAX_TIME = 240;
const samplesFor = (time) => Math.floor(time * HZ) + 2;

/** 四元數內插（兩筆只差 0.05 秒，線性內插再正規化就夠準） */
function mix(a, i, b, j, f, out, o) {
  for (let k = 0; k < 3; k++) out[o + k] = a[i + k] + (b[j + k] - a[i + k]) * f;
  let dot = 0, len = 0;
  for (let k = 3; k < W; k++) dot += a[i + k] * b[j + k];
  const s = dot < 0 ? -1 : 1;
  for (let k = 3; k < W; k++) { out[o + k] = a[i + k] + (b[j + k] * s - a[i + k]) * f; len += out[o + k] ** 2; }
  len = Math.sqrt(len) || 1;
  for (let k = 3; k < W; k++) out[o + k] /= len;
}

export class GhostRecorder {
  constructor() {
    this.buf = new Float32Array((samplesFor(MAX_TIME) + 1) * W);
    this.prev = new Float64Array(W);
    this.cur = new Float64Array(W);
    this.n = -1; // −1：沒有在錄
  }

  begin(now) { this.start = now; this.n = 0; this.t = -1; }

  /** 每個物理步呼叫；兩步之間內插出剛好在 k / 20 秒的那一筆 */
  sample(now, pos, q) {
    if (this.n < 0) return;
    const t = now - this.start;
    if (t > MAX_TIME) { this.n = -1; return; }
    if (t <= this.t) return;
    const { prev, cur } = this;
    prev.set(cur); const pt = this.t;
    cur[0] = pos.x; cur[1] = pos.y; cur[2] = pos.z; cur[3] = q.x; cur[4] = q.y; cur[5] = q.z; cur[6] = q.w;
    this.pt = pt; this.t = t;
    while (this.n / HZ <= t) {
      const f = pt < 0 ? 1 : (this.n / HZ - pt) / (t - pt);
      mix(pt < 0 ? cur : prev, 0, cur, 0, f, this.buf, this.n * W);
      this.n++;
    }
  }

  /** 跑完一圈：回傳圈資料；太久或沒在錄時回 null */
  end(now, time, team) {
    const k = samplesFor(time) - 1; // 最後一筆在終點之後
    if (this.n < 2 || now - this.start > MAX_TIME || this.n < k) { this.n = -1; return null; }
    if (this.n === k) mix(this.prev, 0, this.cur, 0, (k / HZ - this.pt) / (this.t - this.pt), this.buf, k * W);
    this.n = -1;
    return { time, team, n: k + 1, data: this.buf.slice(0, (k + 1) * W) };
  }
}

const out = new Float64Array(W);
/** 第 t 秒的位置與方向，寫進 o.p、o.q；不在這一圈的時間內回 false */
export function poseAt(lap, t, o) {
  if (!(t >= 0 && t <= lap.time)) return false;
  const u = t * HZ, k = Math.min(Math.floor(u), lap.n - 2);
  mix(lap.data, k * W, lap.data, (k + 1) * W, u - k, out, 0);
  o.p.set(out[0], out[1], out[2]);
  o.q.x = out[3]; o.q.y = out[4]; o.q.z = out[5]; o.q.w = out[6];
  return true;
}

/** 這一圈第一次到達每 10 公尺的秒數（格式同 race.js 的 lapTrace） */
export function ghostTrace(lap, track) {
  const tr = new Float32Array(Math.ceil(track.length / TRACE_STEP) + 1), hint = { v: -1 }, o = { p: new V3(), q: new Quat() };
  for (let t = 0; t < lap.time; t += 1 / 240) {
    poseAt(lap, t, o);
    const pr = track.project(o.p, hint), s = track.distanceFromStart(pr.index, pr.frac);
    if (s > track.length * 0.75 && t < lap.time * 0.25) continue; // 起跑瞬間可能還投影在線的前面
    const b = Math.min(Math.floor(s / TRACE_STEP), tr.length - 1);
    if (tr[b] <= 0) tr[b] = t;
  }
  closeTrace(tr, lap.time);
  return tr;
}

// ------------------------------------------------------------ 存檔格式：版本號 1 個字 + base64
// 標頭：時間 f64、車隊 u16、筆數 u16、xyz 的最小值與刻度 f32 × 6；之後每筆 7 個 int16（位置精度約 2 公分）
const VERSION = '1', HEAD = 36, Q = 32767;

export function encodeGhost(lap) {
  const { n, data } = lap, dv = new DataView(new ArrayBuffer(HEAD + n * W * 2));
  dv.setFloat64(0, lap.time, true); dv.setUint16(8, lap.team, true); dv.setUint16(10, n, true);
  for (let a = 0; a < 3; a++) {
    let lo = Infinity, hi = -Infinity;
    for (let i = a; i < n * W; i += W) { lo = Math.min(lo, data[i]); hi = Math.max(hi, data[i]); }
    dv.setFloat32(12 + a * 4, lo, true); dv.setFloat32(24 + a * 4, Math.max(hi - lo, 0.01) / 65534, true);
    const base = dv.getFloat32(12 + a * 4, true), step = dv.getFloat32(24 + a * 4, true);
    for (let k = 0; k < n; k++) dv.setInt16(HEAD + (k * W + a) * 2, Math.max(-Q, Math.min(Q, Math.round((data[k * W + a] - base) / step) - Q)), true);
  }
  for (let k = 0; k < n; k++) for (let a = 3; a < W; a++) dv.setInt16(HEAD + (k * W + a) * 2, Math.round(Math.max(-1, Math.min(1, data[k * W + a])) * Q), true);
  const bytes = new Uint8Array(dv.buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return VERSION + btoa(s);
}

/** 解回圈資料；壞掉、被截斷、版本不同都回 null */
export function decodeGhost(str) {
  if (typeof str !== 'string' || str[0] !== VERSION) return null;
  let bin;
  try { bin = atob(str.slice(1)); } catch { return null; }
  if (bin.length < HEAD) return null;
  const dv = new DataView(Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer);
  const time = dv.getFloat64(0, true), team = dv.getUint16(8, true), n = dv.getUint16(10, true);
  if (!(time > 0 && time <= MAX_TIME) || n !== samplesFor(time) || bin.length !== HEAD + n * W * 2) return null;
  const data = new Float32Array(n * W);
  for (let a = 0; a < W; a++) {
    const base = a < 3 ? dv.getFloat32(12 + a * 4, true) : 0, step = a < 3 ? dv.getFloat32(24 + a * 4, true) : 1 / Q;
    if (!Number.isFinite(base) || !Number.isFinite(step)) return null;
    for (let k = 0; k < n; k++) data[k * W + a] = base + (dv.getInt16(HEAD + (k * W + a) * 2, true) + (a < 3 ? Q : 0)) * step;
  }
  return { time, team, n, data };
}

const MIN_LAP = 40; // 兩條賽道全程極速也跑不到 40 秒；更短的是舊版倒車過線留下的假紀錄

/** 每條賽道各存一份個人最快圈與幽靈車。storage 可以是 null 或不能用：這次開啟期間仍記在記憶體裡 */
export class GhostStore {
  constructor(storage, trackId) {
    this.storage = storage;
    this.bestKey = `apex-formula-best-${trackId}`;
    this.ghostKey = `apex-formula-ghost-${trackId}`;
    // 第一條賽道以前存在沒有賽道名稱的鍵裡
    this.best = +(this.read(this.bestKey) ?? (trackId === 'apex' ? this.read('apex-formula-best') : 0));
    if (!(this.best >= MIN_LAP && Number.isFinite(this.best))) this.best = 0;
    this.ghost = decodeGhost(this.read(this.ghostKey));
  }

  read(key) { try { return this.storage.getItem(key); } catch { return null; } }
  write(key, value) { try { this.storage.setItem(key, value); } catch { /* 無痕模式、空間滿、不能用 */ } }

  /** 交出一圈：回傳 { record：破個人紀錄, ghost：換成新的幽靈車 }。lap 可以是 null（只記時間） */
  submit(lap, time) {
    const record = !this.best || time < this.best, ghost = !!lap && (!this.ghost || time < this.ghost.time);
    if (record) { this.best = time; this.write(this.bestKey, String(time)); }
    if (ghost) { this.ghost = lap; this.write(this.ghostKey, encodeGhost(lap)); }
    return { record, ghost };
  }
}

/** 離玩家（或鏡頭）d 公尺時的不透明度：2 公尺內完全看不見，6 公尺外 0.4 */
export function ghostOpacity(d) {
  const k = Math.min(1, Math.max(0, (d - 2) / 4));
  return 0.4 * k * k * (3 - 2 * k);
}
