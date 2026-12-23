// 剛體：質心位置、姿態、線速度、角速度；力與衝量；半隱式尤拉積分。
// 車身座標：+X 右、+Y 上、-Z 前（Three.js 慣例）。慣性張量是車身座標的對角矩陣。
import { V3, Quat } from '../math.js';

const GRAVITY = new V3(0, -9.81, 0);
const _b = new V3(), _r = new V3(), _j = new V3(), _wb = new V3(), _tb = new V3(), _L = new V3(); // 暫存，避免每步產生新物件

export class RigidBody {
  constructor(mass, inertia /* {x,y,z} 車身座標對角慣量 */) {
    this.mass = mass;
    this.invMass = 1 / mass;
    this.I = new V3(inertia.x, inertia.y, inertia.z);
    this.invI = new V3(1 / inertia.x, 1 / inertia.y, 1 / inertia.z);
    this.pos = new V3();   // 質心（世界座標）
    this.q = new Quat();
    this.v = new V3();
    this.w = new V3();     // 角速度（世界座標）
    this.force = new V3();
    this.torque = new V3();
    this.angularDamping = 0.05;
    this.maxAngularVelocity = 30;
  }

  addForce(f) { this.force.iadd(f); }

  addForceAtPosition(f, p) {
    this.force.iadd(f);
    const x = p.x - this.pos.x, y = p.y - this.pos.y, z = p.z - this.pos.z, t = this.torque;
    t.x += y * f.z - z * f.y; t.y += z * f.x - x * f.z; t.z += x * f.y - y * f.x;
  }

  pointVelocity(p, out = new V3()) {
    const x = p.x - this.pos.x, y = p.y - this.pos.y, z = p.z - this.pos.z, v = this.v, w = this.w;
    return out.set(v.x + (w.y * z - w.z * y), v.y + (w.z * x - w.x * z), v.z + (w.x * y - w.y * x));
  }

  /** 世界座標的反慣量張量乘上向量 */
  invInertiaMul(t, out = new V3()) {
    const b = this.q.invRotateTo(t, _b);
    b.x *= this.invI.x; b.y *= this.invI.y; b.z *= this.invI.z;
    return this.q.rotateTo(b, out);
  }

  applyImpulse(j, p) {
    this.v.iaddS(j, this.invMass);
    this.w.iadd(this.invInertiaMul(_j.setCross(_r.setSub(p, this.pos), j), _j));
  }

  /** 沿法線 n 在 p 點施加單位衝量時，該點速度的改變量（有效質量的倒數） */
  impulseDenom(p, n) {
    const r = _r.setSub(p, this.pos);
    return this.invMass + n.dot(_j.setCross(this.invInertiaMul(_j.setCross(r, n), _j), r));
  }

  integrate(dt) {
    // 線運動
    this.v.iaddS(this.force, this.invMass * dt).iaddS(GRAVITY, dt);
    this.pos.iaddS(this.v, dt);
    // 轉動（在車身座標解尤拉方程，含陀螺項）
    const wb = this.q.invRotateTo(this.w, _wb), tb = this.q.invRotateTo(this.torque, _tb);
    const L = _L.set(wb.x * this.I.x, wb.y * this.I.y, wb.z * this.I.z);
    const g = tb.setSub(tb, L.setCross(wb, L));
    wb.x += g.x * this.invI.x * dt;
    wb.y += g.y * this.invI.y * dt;
    wb.z += g.z * this.invI.z * dt;
    this.q.rotateTo(wb, this.w).imul(1 / (1 + dt * this.angularDamping));
    const wl = this.w.len();
    if (wl > this.maxAngularVelocity) this.w.imul(this.maxAngularVelocity / wl);
    // 姿態
    const { x: ax, y: ay, z: az } = this.w, b = this.q, bx = b.x, by = b.y, bz = b.z, bw = b.w; // (w, 0) × q
    b.x += 0.5 * dt * (0 * bx + ax * bw + ay * bz - az * by);
    b.y += 0.5 * dt * (0 * by - ax * bz + ay * bw + az * bx);
    b.z += 0.5 * dt * (0 * bz + ax * by - ay * bx + az * bw);
    b.w += 0.5 * dt * (0 * bw - ax * bx - ay * by - az * bz);
    b.normalize();
    this.force.set(0, 0, 0);
    this.torque.set(0, 0, 0);
  }
}
