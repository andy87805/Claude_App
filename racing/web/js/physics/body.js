// 剛體：質心位置、姿態、線速度、角速度；力與衝量；半隱式尤拉積分。
// 車身座標：+X 右、+Y 上、-Z 前（Three.js 慣例）。慣性張量是車身座標的對角矩陣。
import { V3, Quat } from '../math.js';

const GRAVITY = new V3(0, -9.81, 0);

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
    this.torque.iadd(p.sub(this.pos).cross(f));
  }

  pointVelocity(p) { return this.v.add(this.w.cross(p.sub(this.pos))); }

  /** 世界座標的反慣量張量乘上向量 */
  invInertiaMul(t) {
    const b = this.q.invRotate(t);
    return this.q.rotate(new V3(b.x * this.invI.x, b.y * this.invI.y, b.z * this.invI.z));
  }

  applyImpulse(j, p) {
    this.v.iaddS(j, this.invMass);
    this.w.iadd(this.invInertiaMul(p.sub(this.pos).cross(j)));
  }

  /** 沿法線 n 在 p 點施加單位衝量時，該點速度的改變量（有效質量的倒數） */
  impulseDenom(p, n) {
    const r = p.sub(this.pos);
    return this.invMass + n.dot(this.invInertiaMul(r.cross(n)).cross(r));
  }

  integrate(dt) {
    // 線運動
    this.v.iaddS(this.force, this.invMass * dt).iaddS(GRAVITY, dt);
    this.pos.iaddS(this.v, dt);
    // 轉動（在車身座標解尤拉方程，含陀螺項）
    const wb = this.q.invRotate(this.w);
    const tb = this.q.invRotate(this.torque);
    const L = new V3(wb.x * this.I.x, wb.y * this.I.y, wb.z * this.I.z);
    const g = tb.sub(wb.cross(L));
    wb.x += g.x * this.invI.x * dt;
    wb.y += g.y * this.invI.y * dt;
    wb.z += g.z * this.invI.z * dt;
    this.w = this.q.rotate(wb).mul(1 / (1 + dt * this.angularDamping));
    const wl = this.w.len();
    if (wl > this.maxAngularVelocity) this.w.imul(this.maxAngularVelocity / wl);
    // 姿態
    const dq = new Quat(this.w.x, this.w.y, this.w.z, 0).mul(this.q);
    this.q.x += 0.5 * dt * dq.x;
    this.q.y += 0.5 * dt * dq.y;
    this.q.z += 0.5 * dt * dq.z;
    this.q.w += 0.5 * dt * dq.w;
    this.q.normalize();
    this.force.set(0, 0, 0);
    this.torque.set(0, 0, 0);
  }
}
