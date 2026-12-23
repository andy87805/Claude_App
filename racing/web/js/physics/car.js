// 方程式賽車的完整物理（Unity 版 CarController.cs 的移植）：
// 射線懸吊 + 防傾桿、Pacejka 輪胎（子步隱式積分）、限滑差速器、引擎/ERS、
// 碳纖維煞車溫度、下壓力與地面效應、DRS、尾流。
//
// 為了方便對照 Unity 版，車身「區域座標」用 Unity 的慣例：x 右、y 上、z 前。
// 轉到世界座標時用車身的 right / up / fwd 三個軸向量。
import { V3, Quat, clamp, clamp01, lerp, invLerp, moveTowards, smoothStep } from '../math.js';
import { RigidBody } from './body.js';
import { TireModel } from './tire.js';
import { Powertrain } from './powertrain.js';
import { vehicleSpec, staticAxleLoad } from './spec.js';

// 每步都要用的暫存向量（用完就丟的中間值），避免一秒產生幾十 MB 的垃圾
const _a = new V3(), _b = new V3(), _c = new V3();
const AXIS_R = new V3(1, 0, 0), AXIS_U = new V3(0, 1, 0), AXIS_F = new V3(0, 0, -1);

const WHEEL_NAMES = ['FL', 'FR', 'RL', 'RR'];

export const emptyInput = () => ({ throttle: 0, brake: 0, steer: 0, shiftUp: false, shiftDown: false, drs: false });

export class Car {
  /**
   * hubs：四個輪轂的區域座標（Unity 慣例），順序 FL, FR, RL, RR
   * world：{ ground, cars }（cars 用在尾流）
   */
  constructor(world, hubs, spec = vehicleSpec()) {
    this.world = world;
    this.spec = spec;
    this.mountHeight = 0.10;
    this.substeps = 4;
    this.tractionControl = true;
    this.abs = true;
    this.autoGearbox = true;
    this.steeringAssist = true;
    this.driver = null;
    this.driverName = 'Driver';
    this.isPlayer = false;
    this.inputLocked = false;
    this.drsAvailable = false;
    this.time = 0;

    const s = spec;
    this.staticCompFront = staticAxleLoad(s, true) / s.springFront;
    this.staticCompRear = staticAxleLoad(s, false) / s.springRear;
    this.wheels = hubs.map((h, i) => {
      const front = i < 2;
      const comp = front ? this.staticCompFront : this.staticCompRear;
      return {
        name: WHEEL_NAMES[i], front, left: i % 2 === 0, hub: h,
        tire: new TireModel(s.tire, 88),
        compression: comp, lastCompression: comp, load: 0, omega: 0, spinAngle: 0, steerAngle: 0,
        vx: 0, vy: 0, brakeTemp: 300, absFactor: 1, driveTorque: 0, fx: 0, fy: 0,
        grounded: false, hitDist: 0, normal: new V3(0, 1, 0), surface: null,
        fwd: new V3(), right: new V3(), contact: new V3(), rumblePhase: Math.random() * 6,
      };
    });
    const zf = hubs[0].z, zr = hubs[2].z;
    this.com = new V3(0, s.centerOfMassHeight, lerp(zr, zf, s.weightFront));
    this.frontAxle = new V3(0, hubs[0].y, zf);
    this.rearAxle = new V3(0, hubs[2].y, zr);
    this.lastRearSlip = 0;
    this.body = new RigidBody(s.mass, { x: s.inertia.pitch, y: s.inertia.yaw, z: s.inertia.roll });
    this.powertrain = new Powertrain(s);
    this.lastInput = emptyInput();
    this.forwardSpeed = 0;
    this.drsOpen = false;
    this.drsLerp = 0;
    this.downforce = 0;
    this.slipstream = 0;
    this.tcCut = 0;
    this.dragCut = 0;
    this.tcActivity = 0;
    this.absActivity = 0;
    this.lateralG = 0;
    this.longitudinalG = 0;
    this.steerInput = 0;
    this.lastVelocity = new V3();
    this.right = new V3(); this.up = new V3(); this.fwd = new V3(); this.rootPos = new V3(); // 這四個每步就地更新，要留著舊值請 clone()
    this.updateBasis();
    // 畫面內插用
    this.prevPos = new V3();
    this.prevQ = new Quat();
  }

  // ------------------------------------------------------------ 座標
  updateBasis() {
    const q = this.body.q;
    q.rotateTo(AXIS_R, this.right);
    q.rotateTo(AXIS_U, this.up);
    q.rotateTo(AXIS_F, this.fwd);
    this.rootPos.setSub(this.body.pos, this.localDir(this.com, this.rootPos));
  }
  /** out 可以省略（會產生新的向量）；每步都呼叫的地方請傳暫存向量進來 */
  localDir(u, out = new V3()) { const { x, y, z } = u; return out.setMul(this.right, x).iaddS(this.up, y).iaddS(this.fwd, z); }
  toWorld(u, out = new V3()) {
    this.localDir(u, out); const r = this.rootPos;
    out.x = r.x + out.x; out.y = r.y + out.y; out.z = r.z + out.z; return out;
  }
  toLocal(p, out = new V3()) {
    const d = out.setSub(p, this.rootPos);
    return out.set(d.dot(this.right), d.dot(this.up), d.dot(this.fwd));
  }
  get position() { return this.rootPos; }
  get speed() { return this.body.v.len(); }
  get speedKmh() { return this.body.v.len() * 3.6; }
  get throttle() { return this.lastInput.throttle; }
  get brakeInput() { return this.lastInput.brake; }
  get ersFraction() { return this.powertrain.ersEnergy / this.spec.ersCapacity; }

  /** 把車放到指定位置（root 原點在地面、前後軸中間），fwd 是車頭方向 */
  resetTo(pos, fwd) {
    const f = new V3(fwd.x, 0, fwd.z).norm();
    this.body.q = Quat.lookFwd(f);
    this.body.v.set(0, 0, 0);
    this.body.w.set(0, 0, 0);
    this.updateBasis();
    this.body.pos = pos.add(this.localDir(this.com));
    this.updateBasis();
    this.lastVelocity.set(0, 0, 0);
    for (const w of this.wheels) { w.omega = 0; w.tire.slipAngleLag = 0; }
    this.lastRearSlip = 0;
    this.powertrain.gear = 1;
    this.drsOpen = false;
    this.prevPos.copy(this.body.pos);
    this.prevQ.copy(this.body.q);
  }

  restLength(w) { return this.mountHeight + (w.front ? this.staticCompFront : this.staticCompRear); }

  // ------------------------------------------------------------ 每個物理步
  step(dt) {
    const s = this.spec, pt = this.powertrain;
    this.time += dt;
    this.prevPos.copy(this.body.pos);
    this.prevQ.copy(this.body.q);
    this.updateBasis();

    const input = this.driver && !this.inputLocked ? this.driver.getInput(this, dt) : emptyInput();
    if (this.inputLocked) input.brake = 1;

    const vel = this.body.v;
    this.forwardSpeed = vel.dot(this.fwd);
    const localVelZ = this.forwardSpeed;
    const speed = vel.len();

    // ---- 換檔
    if (input.shiftUp) pt.shiftUp(this.time);
    if (input.shiftDown) pt.shiftDown(this.time);
    const rearOmega = (this.wheels[2].omega + this.wheels[3].omega) * 0.5;
    if (this.autoGearbox && !this.inputLocked) pt.autoShift(rearOmega, input.throttle, input.brake, this.forwardSpeed, this.time);

    let throttle = input.throttle, brake = input.brake;
    if (pt.gear < 0) { throttle = input.brake; brake = input.throttle; }
    if (throttle < 0.02 && brake < 0.02 && speed < 0.4) brake = 0.3;
    const li = this.lastInput; li.throttle = throttle; li.brake = brake; li.steer = input.steer; li.drs = input.drs;

    // ---- 轉向
    let steer = input.steer;
    let steerAngle;
    const vr = this.body.pointVelocity(this.toWorld(this.rearAxle, _a), _a);
    const rear = Math.atan2(vr.dot(this.right), Math.max(vr.dot(this.fwd), 1)) * 180 / Math.PI;
    const rate = clamp((rear - this.lastRearSlip) / dt, -120, 120);
    this.lastRearSlip = rear;
    if (this.steeringAssist) {
      // 轉向輔助：前輪的滑移角不超過抓地力峰值，按到底就是「最大抓地力」的轉向量；
      // 車尾滑出時，可用範圍會跟著速度方向移動，放開方向鍵就等於自動反打。
      steer *= lerp(1, 0.6, invLerp(15, 85, speed));
      steerAngle = steer * s.maxSteerAngle;
      if (this.forwardSpeed > 5) {
        const vf = this.body.pointVelocity(this.toWorld(this.frontAxle, _b), _b);
        const travel = Math.atan2(vf.dot(this.right), Math.max(vf.dot(this.fwd), 1)) * 180 / Math.PI;
        const win = s.tire.peakSlipAngle * 180 / Math.PI * 1.15 * lerp(1.6, 1, invLerp(5, 20, this.forwardSpeed));
        // 後輪滑移角（下一瞬間的）接近峰值時，前輪往「加劇甩尾」那一側的可用範圍跟著縮小，再滑就變成反打。
        // 不這樣做的話，按住方向鍵等於一直用前輪的最大抓地力把車推進打轉。
        const peak = s.tire.peakSlipAngle * 180 / Math.PI, soon = rear + rate * 0.08;
        const keep = (r) => lerp(1, -0.6, invLerp(peak * 0.9, peak * 2.1, r));
        steerAngle = clamp(steerAngle, travel - win * keep(soon), travel + win * keep(-soon));
      }
      steerAngle = clamp(steerAngle, -s.maxSteerAngle, s.maxSteerAngle);
      steer = steerAngle / s.maxSteerAngle;
    } else steerAngle = steer * s.maxSteerAngle;
    this.steerInput = steer;
    const ack = (s.ackermann * Math.abs(steerAngle)) / s.maxSteerAngle;
    this.wheels[0].steerAngle = steerAngle * (steerAngle > 0 ? 1 - ack * 0.3 : 1 + ack * 0.3);
    this.wheels[1].steerAngle = steerAngle * (steerAngle > 0 ? 1 + ack * 0.3 : 1 - ack * 0.3);
    this.wheels[2].steerAngle = this.wheels[3].steerAngle = 0;

    // ---- DRS
    if (!this.drsAvailable || brake > 0.05) this.drsOpen = false;
    else if (input.drs) this.drsOpen = true;

    // ---- 懸吊
    const up = this.up;
    for (const w of this.wheels) this.suspension(w, up, dt);
    this.antiRoll(this.wheels[0], this.wheels[1], s.antiRollFront);
    this.antiRoll(this.wheels[2], this.wheels[3], s.antiRollRear);
    for (const w of this.wheels) {
      if (!w.grounded) continue;
      const mount = this.toWorld(_a.set(w.hub.x, w.hub.y + this.mountHeight, w.hub.z), _a);
      this.body.addForceAtPosition(_b.setMul(up, w.load), mount);
    }

    // ---- 驅動與煞車
    const tcThrottle = throttle * (1 - this.tcCut);
    let axleTorque = pt.step(tcThrottle, brake, rearOmega, !this.inputLocked, dt);
    if (axleTorque < 0) axleTorque *= 1 - this.dragCut; // 引擎煞車與回充也會讓後輪鎖死，跟著 ABS 一起放鬆
    const brakeTotal = s.maxBrakeTorque * brake;
    const reflected = pt.reflectedInertiaPerWheel();
    const sub = dt / this.substeps;

    for (const w of this.wheels) {
      w.fx = w.fy = 0;
      if (!w.grounded) continue;
      const a = w.steerAngle * Math.PI / 180;
      const dir = w.fwd.setMul(this.fwd, Math.cos(a)).iaddS(this.right, Math.sin(a));
      const n = w.normal;
      dir.iaddS(n, -dir.dot(n)).inorm();
      w.right.setCross(n, w.fwd).imul(-1); // 右手座標：n × fwd 指向左邊，所以取負
      const v = this.body.pointVelocity(w.contact, _a);
      w.vx = v.dot(w.fwd);
      w.vy = v.dot(w.right);
    }

    const R = s.wheelRadius;
    const rl = this.wheels[2], rr = this.wheels[3];
    for (let k = 0; k < this.substeps; k++) {
      // 限滑差速器
      const dOmega = rl.omega - rr.omega;
      const lockCap = s.diffPreload + Math.abs(axleTorque) * (axleTorque >= 0 ? s.diffPowerLock : s.diffCoastLock);
      const lockT = clamp(dOmega * 400, -lockCap, lockCap);
      rl.driveTorque = axleTorque * 0.5 - lockT;
      rr.driveTorque = axleTorque * 0.5 + lockT;
      this.wheels[0].driveTorque = this.wheels[1].driveTorque = 0;

      for (const w of this.wheels) {
        const inertia = (w.front ? s.wheelInertiaFront : s.wheelInertiaRear) + (w.front ? 0 : reflected);
        const bias = w.front ? s.brakeBias : 1 - s.brakeBias;
        const brakeT = brakeTotal * bias * 0.5 * this.brakeEfficiency(w) * w.absFactor + (w.escTorque || 0);
        let fx = 0, fy = 0, kT = 0;
        if (w.grounded) {
          const surf = w.surface;
          const grip = surf ? surf.grip : 1;
          let load = w.load;
          if (surf && surf.rumble > 0) load *= 1 + surf.rumble * Math.sin(w.rumblePhase);
          w.tire.compute(w.vx, w.vy, w.omega * R, load, grip, sub);
          fx = w.tire.fx; fy = w.tire.fy;
          kT = w.tire.longitudinalStiffness(w.vx, load, R) * R;
          if (surf && surf.rollingDrag > 0 && Math.abs(w.vx) > 0.1) fx -= Math.sign(w.vx) * surf.rollingDrag * w.load;
          if (Math.abs(w.vx) > 0.1) fx -= Math.sign(w.vx) * s.rollingResistance * w.load;
        }
        // 隱式積分：把輪胎力對轉速的斜率放進分母
        const denom = inertia + sub * kT;
        let omega = w.omega + (sub * (w.driveTorque - fx * R)) / denom;
        const brakeDelta = (brakeT * sub) / denom;
        if (Math.abs(omega) <= brakeDelta) omega = 0;
        else omega -= Math.sign(omega) * brakeDelta;
        w.omega = omega;
        w.fx += fx / this.substeps;
        w.fy += fy / this.substeps;
        w.brakeTemp += brakeT * Math.abs(omega) * sub * 0.00025;
      }
    }

    // ---- 套用輪胎力、溫度
    for (const w of this.wheels) {
      w.spinAngle += w.omega * dt;
      const cool = (w.brakeTemp - 30) * (0.01 + 0.0012 * speed);
      w.brakeTemp = clamp(w.brakeTemp - cool * dt, 30, 1200);
      if (!w.grounded) { w.tire.updateThermal(0, 0, 0, 0, 0, 0, speed, dt); continue; }
      const F = _a.setMul(w.fwd, w.fx).iaddS(w.right, w.fy);
      this.body.addForceAtPosition(F, w.contact);
      w.tire.updateThermal(w.fx, w.fy, w.vx, w.vy, w.omega * R, w.load, speed, dt);
      w.rumblePhase += Math.abs(w.vx) * dt * 2.2;
    }

    this.assists(dt);
    this.aerodynamics(localVelZ, dt);

    this.body.integrate(dt);
    this.updateBasis();

    const acc = _a.setSub(this.body.v, this.lastVelocity).imul(1 / dt);
    this.lastVelocity.copy(this.body.v);
    this.lateralG = lerp(this.lateralG, acc.dot(this.right) / 9.81, 0.1);
    this.longitudinalG = lerp(this.longitudinalG, acc.dot(this.fwd) / 9.81, 0.1);
  }

  brakeEfficiency(w) {
    const t = w.brakeTemp;
    const warm = smoothStep(0.55, 1, invLerp(80, this.spec.brakeOptimalTemp * 0.7, t));
    const fade = 1 - 0.3 * invLerp(1000, 1200, t);
    return warm * fade;
  }

  suspension(w, up, dt) {
    const s = this.spec;
    const rest = this.restLength(w);
    const mount = this.toWorld(_a.set(w.hub.x, w.hub.y + this.mountHeight, w.hub.z), _a);
    const castLen = rest + s.wheelRadius + 0.05;
    w.lastCompression = w.compression;
    const hit = this.world.ground ? this.world.ground.raycast(mount, _b.setMul(up, -1), castLen) : null;
    if (hit) {
      const x = rest - (hit.dist - s.wheelRadius);
      w.grounded = x > 0;
      w.compression = Math.max(0, x);
      w.surface = hit.surface;
      w.normal.copy(hit.normal);
      w.contact.copy(hit.point);
    } else {
      w.grounded = false;
      w.compression = 0;
      w.surface = null;
    }
    if (!w.grounded) { w.load = 0; return; }
    const k = w.front ? s.springFront : s.springRear;
    const stat = w.front ? this.staticCompFront : this.staticCompRear;
    let spring = k * w.compression;
    const over = w.compression - (stat + s.suspensionTravel);
    if (over > 0) spring += s.bumpStopStiffness * over;
    const vel = (w.compression - w.lastCompression) / dt;
    const damper = vel * (vel > 0 ? s.damperBump : s.damperRebound);
    w.load = Math.max(0, spring + damper);
  }

  antiRoll(l, r, k) {
    if (!l.grounded && !r.grounded) return;
    const f = (l.compression - r.compression) * k;
    if (l.grounded) l.load = Math.max(0, l.load + f);
    if (r.grounded) r.load = Math.max(0, r.load - f);
  }

  assists(dt) {
    const peak = this.spec.tire.peakSlipRatio;
    const rearSlip = Math.max(this.wheels[2].tire.slipRatio, this.wheels[3].tire.slipRatio);
    if (this.tractionControl && this.powertrain.gear > 0) {
      // 除了打滑（縱向）之外，也看後輪「總共」用掉多少抓地力：過彎時再大腳油門，就算輪子沒空轉也會甩尾
      const rl = this.wheels[2].tire, rr = this.wheels[3].tire;
      const comb = Math.max(rl.slipRatio > 0.01 ? rl.combinedSlip : 0, rr.slipRatio > 0.01 ? rr.combinedSlip : 0);
      const excess = Math.max(invLerp(peak * 1.1, peak * 2.0, rearSlip), invLerp(1.1, 1.7, comb));
      this.tcCut = moveTowards(this.tcCut, excess, dt * (excess > this.tcCut ? 25 : 6));
    } else this.tcCut = 0;
    this.tcActivity = this.tcCut;

    let absAct = 0;
    for (const w of this.wheels) {
      if (this.abs && w.grounded && Math.abs(w.vx) > 3) {
        // 真正的 ABS：滑移超過峰值就一直放鬆煞車（低抓地路面要放很多），回到峰值以下再慢慢加回去
        const slip = -w.tire.slipRatio;
        if (slip > peak * 1.25) w.absFactor = Math.max(0.08, w.absFactor - dt * 12);
        else if (slip < peak * 0.85) w.absFactor = Math.min(1, w.absFactor + dt * 6);
      } else w.absFactor = 1;
      absAct = Math.max(absAct, 1 - w.absFactor);
    }
    this.absActivity = absAct;
    const lock = this.abs ? invLerp(peak * 0.9, peak * 2, -Math.min(this.wheels[2].tire.slipRatio, this.wheels[3].tire.slipRatio)) : 0;
    this.dragCut = moveTowards(this.dragCut, lock, dt * (lock > this.dragCut ? 40 : 6));
    this.stability(dt);
  }

  /** 穩定輔助（ESC）：車尾滑出超過抓地力峰值時，煞外側前輪把車頭拉回來，並收一點油門。跟轉向輔助一起開關。 */
  stability(dt) {
    const fl = this.wheels[0], fr = this.wheels[1], rl = this.wheels[2], rr = this.wheels[3];
    fl.escTorque = fr.escTorque = 0;
    let target = 0;
    if (this.steeringAssist && this.forwardSpeed > 8 && (rl.grounded || rr.grounded)) {
      const peak = this.spec.tire.peakSlipAngle;
      const rear = (rl.tire.slipAngle + rr.tire.slipAngle) * 0.5;
      const front = (fl.tire.slipAngle + fr.tire.slipAngle) * 0.5;
      // 過度轉向：後輪滑移角比前輪大，而且超過峰值
      if (Math.abs(rear) > Math.abs(front) * 0.9) target = invLerp(peak * 1.15, peak * 2.2, Math.abs(rear));
    }
    this.escLevel = moveTowards(this.escLevel || 0, target, dt * (target > (this.escLevel || 0) ? 30 : 8));
    this.escActivity = this.escLevel;
    if (this.escLevel <= 0.001) return;
    // 哪一個前輪的煞車力矩會抵消目前的偏航方向，就煞那一個
    const yaw = this.body.w.dot(this.up);
    for (let i = 0; i < 2; i++) {
      const w = this.wheels[i];
      if (!w.grounded) continue;
      const arm = _a.setSub(w.contact, this.body.pos);
      const tq = arm.setCross(arm, _b.setMul(w.fwd, -1)).dot(this.up);
      if (tq * yaw < 0) w.escTorque = 2600 * this.escLevel;
    }
    this.tcCut = Math.max(this.tcCut, this.escLevel * 0.6);
  }

  aerodynamics(localVelZ, dt) {
    const s = this.spec;
    const v = Math.max(0, localVelZ);
    const q = 0.5 * s.airDensity * v * v;

    // 地面效應
    let avgComp = 0, grounded = 0;
    const statAvg = (this.staticCompFront + this.staticCompRear) * 0.5;
    for (const w of this.wheels) if (w.grounded) { avgComp += w.compression; grounded++; }
    avgComp = grounded > 0 ? avgComp / grounded : statAvg;
    const ride = s.rideHeightRef - (avgComp - statAvg);
    let ground = 1 + (s.groundEffectGain * (s.rideHeightRef - ride)) / s.rideHeightRef;
    if (ride < 0.008) ground *= 0.85;
    ground = clamp(ground, 0.7, 1.4);

    // 尾流
    let tow = 0;
    const cars = this.world.cars;
    for (let i = 0; cars && i < cars.length; i++) {
      const other = cars[i];
      if (other === this) continue;
      const d = _a.setSub(other.rootPos, this.rootPos);
      const ahead = d.dot(this.fwd);
      if (ahead < 2 || ahead > 70) continue;
      const lateral = Math.abs(d.dot(this.right));
      if (lateral > 3.5) continue;
      tow = Math.max(tow, (1 - ahead / 70) * (1 - lateral / 3.5));
    }
    this.slipstream = tow;

    this.drsLerp = moveTowards(this.drsLerp, this.drsOpen ? 1 : 0, dt * 4);
    const cla = s.liftCoefArea * ground * (1 - 0.22 * tow);
    const front = cla * s.aeroBalance;
    const rear = cla * (1 - s.aeroBalance) * (1 - s.drsDownforceLoss * this.drsLerp);
    this.downforce = (front + rear) * q;

    const fAxle = this.toWorld(_a.set(0, 0.3, this.wheels[0].hub.z), _a);
    const rAxle = this.toWorld(_b.set(0, 0.3, this.wheels[2].hub.z), _b);
    if (this.wheels[0].grounded || this.wheels[1].grounded) this.body.addForceAtPosition(_c.setMul(this.up, -1).imul(front * q), fAxle);
    if (this.wheels[2].grounded || this.wheels[3].grounded) this.body.addForceAtPosition(_c.setMul(this.up, -1).imul(rear * q), rAxle);

    const cda = s.dragCoefArea * (1 - s.drsDragReduction * this.drsLerp) * (1 - 0.35 * tow);
    const vel = this.body.v;
    const sp = vel.len();
    if (sp > 0.5) {
      const drag = _a.setMul(vel, -(0.5 * s.airDensity * sp * cda));
      this.body.addForceAtPosition(drag, this.toWorld(_b.set(0, 0.45, 0), _b));
    }
  }

  /** 畫面用：懸吊位移 */
  wheelOffset(w) {
    const stat = w.front ? this.staticCompFront : this.staticCompRear;
    return clamp(w.grounded ? w.compression - stat : -0.02, -0.04, 0.05);
  }
}
