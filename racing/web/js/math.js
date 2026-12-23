// 小型向量／四元數工具（物理程式用，不依賴 Three.js，方便在 Node 測試）

export class V3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new V3(this.x, this.y, this.z); }
  add(v) { return new V3(this.x + v.x, this.y + v.y, this.z + v.z); }
  sub(v) { return new V3(this.x - v.x, this.y - v.y, this.z - v.z); }
  mul(s) { return new V3(this.x * s, this.y * s, this.z * s); }
  addS(v, s) { return new V3(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s); }
  iadd(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  iaddS(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  imul(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  cross(v) {
    return new V3(this.y * v.z - this.z * v.y, this.z * v.x - this.x * v.z, this.x * v.y - this.y * v.x);
  }
  // 以下幾個把結果寫進自己（不產生新物件）：物理每秒跑 240 步，暫存向量太多會讓瀏覽器頻繁回收記憶體而卡頓
  setSub(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
  setMul(a, s) { this.x = a.x * s; this.y = a.y * s; this.z = a.z * s; return this; }
  setCross(a, b) {
    const x = a.y * b.z - a.z * b.y, y = a.z * b.x - a.x * b.z, z = a.x * b.y - a.y * b.x;
    this.x = x; this.y = y; this.z = z; return this;
  }
  inorm() { const l = this.len(); return l > 1e-9 ? this.imul(1 / l) : this.set(0, 0, 0); }
  len() { return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z); } // Math.hypot 每次呼叫都會產生垃圾
  len2() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  norm() { const l = this.len(); return l > 1e-9 ? this.mul(1 / l) : new V3(); }
  lerp(v, t) { return new V3(this.x + (v.x - this.x) * t, this.y + (v.y - this.y) * t, this.z + (v.z - this.z) * t); }
  /** 去掉沿 n（單位向量）的分量 */
  projPlane(n) { return this.addS(n, -this.dot(n)); }
}

function turn(x, y, z, w, v, out) {
  const vx = v.x, vy = v.y, vz = v.z;
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  out.x = vx + w * tx + y * tz - z * ty; out.y = vy + w * ty + z * tx - x * tz; out.z = vz + w * tz + x * ty - y * tx;
  return out;
}

export class Quat {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  clone() { return new Quat(this.x, this.y, this.z, this.w); }
  static axisAngle(axis, a) {
    const s = Math.sin(a / 2);
    return new Quat(axis.x * s, axis.y * s, axis.z * s, Math.cos(a / 2));
  }
  /** 由「前方（-Z）」與「上方（+Y）」建立旋轉，跟 Three.js 攝影機的慣例一樣 */
  static lookFwd(fwd, up = new V3(0, 1, 0)) {
    const z = fwd.mul(-1).norm();
    let x = up.cross(z);
    if (x.len2() < 1e-8) x = new V3(1, 0, 0);
    x = x.norm();
    const y = z.cross(x);
    return Quat.fromBasis(x, y, z);
  }
  static fromBasis(x, y, z) {
    const m00 = x.x, m01 = y.x, m02 = z.x, m10 = x.y, m11 = y.y, m12 = z.y, m20 = x.z, m21 = y.z, m22 = z.z;
    const tr = m00 + m11 + m22;
    let q;
    if (tr > 0) {
      const s = 0.5 / Math.sqrt(tr + 1);
      q = new Quat((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s);
    } else if (m00 > m11 && m00 > m22) {
      const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
      q = new Quat(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
    } else if (m11 > m22) {
      const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
      q = new Quat((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
    } else {
      const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
      q = new Quat((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
    }
    return q.normalize();
  }
  mul(b) {
    const a = this;
    return new Quat(
      a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
      a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
      a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
      a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    );
  }
  conj() { return new Quat(-this.x, -this.y, -this.z, this.w); }
  normalize() {
    const l = Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w) || 1;
    this.x /= l; this.y /= l; this.z /= l; this.w /= l;
    return this;
  }
  rotate(v) {
    const { x, y, z, w } = this;
    const tx = 2 * (y * v.z - z * v.y), ty = 2 * (z * v.x - x * v.z), tz = 2 * (x * v.y - y * v.x);
    return new V3(v.x + w * tx + y * tz - z * ty, v.y + w * ty + z * tx - x * tz, v.z + w * tz + x * ty - y * tx);
  }
  invRotate(v) { return this.conj().rotate(v); }
  /** rotate／invRotate 的「寫進 out」版本 */
  rotateTo(v, out) { return turn(this.x, this.y, this.z, this.w, v, out); }
  invRotateTo(v, out) { return turn(-this.x, -this.y, -this.z, this.w, v, out); }
  slerp(b, t) {
    let cos = this.x * b.x + this.y * b.y + this.z * b.z + this.w * b.w;
    let bx = b.x, by = b.y, bz = b.z, bw = b.w;
    if (cos < 0) { cos = -cos; bx = -bx; by = -by; bz = -bz; bw = -bw; }
    let k0 = 1 - t, k1 = t;
    if (cos < 0.9995) {
      const a = Math.acos(cos), s = Math.sin(a);
      k0 = Math.sin(k0 * a) / s; k1 = Math.sin(k1 * a) / s;
    }
    return new Quat(this.x * k0 + bx * k1, this.y * k0 + by * k1, this.z * k0 + bz * k1, this.w * k0 + bw * k1).normalize();
  }
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (a === b ? 0 : clamp01((v - a) / (b - a)));
export const moveTowards = (c, t, d) => (Math.abs(t - c) <= d ? t : c + Math.sign(t - c) * d);
export const smoothStep = (a, b, t) => { t = clamp01(t); t = t * t * (3 - 2 * t); return a + (b - a) * t; };
export const DEG = Math.PI / 180;

/** 一台車每秒該噴多少水（0–1）：大約 40 km/h 起霧，250 km/h 以上最濃 */
export const sprayAmount = (speed) => { const t = Math.min(1, Math.max(0, (speed - 9) / 58)); return t * t * (3 - 2 * t); };

/** 離終點線的距離（負 = 還沒到）→ 時間比例：過線前後放慢，前後各有一段漸變 */
export function finishTimeScale(d) {
  const s = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return 1 - 0.74 * s(-55, -22, d) * (1 - s(48, 75, d));
}

/** 水霧遮蔽上限：疊再多層也不會超過 cap，濃度低時幾乎不變。real/wet.js 的著色器用同一條式子 */
export const capMist = (a, cap) => cap * (1 - Math.exp(-a / cap));
/** 看得清楚的程度：自己開車時路面與前車最多被遮多少、上方的水霧最多多少；轉播可以濃一點 */
export const MIST_CAP = { drive: [0.22, 0.55], tv: [0.66, 0.86] };
