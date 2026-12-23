// 碰撞：護牆（用賽道資料的護牆距離）、車身觸地／翻車、車與車。
// Unity 版用 PhysX 的網格碰撞，網頁版改用衝量法自己算。
import { V3 } from '../math.js';

// 車身外框上的檢查點（Unity 慣例：x 右、y 上、z 前）
function hullPoints(len, width) {
  const hl = len / 2, hw = width / 2;
  return [
    new V3(-hw, 0.3, hl - 0.1), new V3(hw, 0.3, hl - 0.1),       // 前翼兩端
    new V3(-hw * 0.95, 0.5, -hl + 0.3), new V3(hw * 0.95, 0.5, -hl + 0.3), // 尾翼兩端
    new V3(-hw, 0.36, 0.9), new V3(hw, 0.36, 0.9),               // 前輪外側
    new V3(-hw, 0.36, -1.8), new V3(hw, 0.36, -1.8),             // 後輪外側
    new V3(0, 0.35, hl), new V3(0, 0.5, -hl),                    // 鼻錐、車尾
  ];
}
// 觸地點：底板與車身上緣（翻車時）
const GROUND_POINTS = [
  new V3(0, 0.055, 1.6), new V3(0, 0.055, -1.2), new V3(-0.7, 0.08, 0), new V3(0.7, 0.08, 0),
  new V3(0, 1.05, 0.2), new V3(-0.6, 0.65, -1.6), new V3(0.6, 0.65, -1.6), new V3(-0.6, 0.55, 1.5), new V3(0.6, 0.55, 1.5),
];
// 車與車：沿車身的三顆球
const SPHERES = [new V3(0, 0.45, 1.75), new V3(0, 0.45, 0), new V3(0, 0.5, -1.75)];
const SPHERE_R = 0.98;
const UP = new V3(0, 1, 0);
const _v = new V3(), _t = new V3(), _j = new V3(), _p = new V3(), _n = new V3(), _pa = new V3(), _pb = new V3(), _d = new V3(), _q = new V3(); // 暫存
const PR = { index: 0, frac: 0, lateral: 0 }, HINT = { v: -1 };

/** 對單一剛體在 p 點、法線 n（指向要推出去的方向）做帶摩擦的碰撞衝量 */
function resolve(body, p, n, pen, restitution, friction, posFix = 0.8) {
  const v = body.pointVelocity(p, _v);
  const vn = v.dot(n);
  if (pen > 0) body.pos.iaddS(n, pen * posFix);
  if (vn >= 0) return 0;
  const jn = (-(1 + restitution) * vn) / body.impulseDenom(p, n);
  body.applyImpulse(_j.setMul(n, jn), p);
  // 摩擦
  const v2 = body.pointVelocity(p, _v);
  const vt = v2.setSub(v2, _t.setMul(n, v2.dot(n)));
  const vtl = vt.len();
  if (vtl > 1e-4) {
    const t = _t.setMul(vt, 1 / vtl);
    const jt = Math.min(vtl / body.impulseDenom(p, t), friction * jn);
    body.applyImpulse(_j.setMul(t, -jt), p);
  }
  return jn;
}

export class Collisions {
  constructor(track, ground) {
    this.track = track;
    this.ground = ground;
    this.events = []; // 給音效／震動：{ car, strength }
  }

  setHull(car, len = 5.5, width = 2.0) { car.hull = hullPoints(len, width); }

  step(cars) {
    this.events.length = 0;
    for (const car of cars) {
      car.updateBasis();
      this.walls(car);
      car.updateBasis();
      this.groundContacts(car);
      car.updateBasis();
    }
    for (let i = 0; i < cars.length; i++)
      for (let j = i + 1; j < cars.length; j++) this.pair(cars[i], cars[j]);
  }

  walls(car) {
    const tr = this.track;
    if (!car.hull) this.setHull(car);
    if (car._wallHint === undefined) car._wallHint = -1;
    let hit = 0;
    for (const u of car.hull) {
      const p = car.toWorld(u, _p);
      HINT.v = car._wallHint;
      const pr = tr.project(p, HINT, PR);
      car._wallHint = HINT.v;
      const i = pr.index, j = tr.wrap(i + 1), f = pr.frac;
      const bl = tr.barrierLeft[i] + (tr.barrierLeft[j] - tr.barrierLeft[i]) * f;
      const br = tr.barrierRight[i] + (tr.barrierRight[j] - tr.barrierRight[i]) * f;
      const left = tr.left[i];
      let pen = 0, n = null;
      if (pr.lateral > bl) { pen = pr.lateral - bl; n = _n.setMul(left, -1); }
      else if (pr.lateral < -br) { pen = -br - pr.lateral; n = left; }
      if (!n || pen > 4) continue; // 太深代表投影到別段賽道，忽略
      const j2 = resolve(car.body, p, n, pen, 0.15, 0.35);
      hit = Math.max(hit, j2);
    }
    if (hit > 0) this.events.push({ car, strength: hit / car.body.mass });
  }

  groundContacts(car) {
    let hit = 0;
    for (const u of GROUND_POINTS) {
      const p = car.toWorld(u, _p);
      const gy = this.ground.heightAt(p.x, p.y, p.z);
      if (gy === null || p.y >= gy) continue;
      const pen = gy - p.y;
      if (pen > 1.5) continue;
      hit = Math.max(hit, resolve(car.body, p, UP, pen, 0.05, u.y < 0.1 ? 0.25 : 0.5, 0.5));
    }
    if (hit > 0) this.events.push({ car, strength: hit / car.body.mass, scrape: true });
    // 掉出世界：回報給比賽管理重置
    if (car.body.pos.y < -60) car.needsReset = true;
  }

  pair(a, b) {
    const d0 = _d.setSub(a.rootPos, b.rootPos);
    if (d0.len2() > 49) return;
    for (const ua of SPHERES) {
      const pa = a.toWorld(ua, _pa);
      for (const ub of SPHERES) {
        const pb = b.toWorld(ub, _pb);
        const d = _d.setSub(pa, pb);
        d.y = 0;
        const dist = d.len();
        const minD = SPHERE_R * 2;
        if (dist >= minD || dist < 1e-4) continue;
        const n = d.mul(1 / dist); // b → a
        const pen = minD - dist;
        a.body.pos.iaddS(n, pen * 0.5);
        b.body.pos.iaddS(n, -pen * 0.5);
        const p = pa.add(pb).mul(0.5);
        const vrel = a.body.pointVelocity(p).sub(b.body.pointVelocity(p));
        const vn = vrel.dot(n);
        if (vn >= 0) continue;
        const denom = a.body.impulseDenom(p, n) + b.body.impulseDenom(p, n);
        const jn = (-(1 + 0.2) * vn) / denom;
        a.body.applyImpulse(n.mul(jn), p);
        b.body.applyImpulse(n.mul(-jn), p);
        const vt = vrel.sub(n.mul(vn));
        const vtl = vt.len();
        if (vtl > 1e-4) {
          const t = vt.mul(1 / vtl);
          const jt = Math.min(vtl / (a.body.impulseDenom(p, t) + b.body.impulseDenom(p, t)), 0.25 * jn);
          a.body.applyImpulse(t.mul(-jt), p);
          b.body.applyImpulse(t.mul(jt), p);
        }
        this.events.push({ car: a, strength: jn / a.body.mass });
        this.events.push({ car: b, strength: jn / b.body.mass });
      }
    }
  }
}
