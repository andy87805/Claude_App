// 比賽流程：生成車輛、起跑燈號、圈數/分段計時、名次、DRS 判定、結果（Unity 版 RaceManager.cs 的移植）。
// 這裡只有邏輯，不碰畫面；物理以固定 240 Hz 步進。
import { V3 } from './math.js';
import { Car } from './physics/car.js';
import { Collisions } from './physics/collisions.js';
import { AIDriver } from './ai.js';
import { vehicleSpec } from './physics/spec.js';
import { GhostRecorder, ghostTrace } from './ghost.js';

const byProgress = (a, b) => b.progress - a.progress;
const PR = { index: 0, frac: 0, lateral: 0 };
export const DT = 1 / 240;
export const TRACE_STEP = 10; // 分段時間每 10 公尺一格：trace[b] = 第一次到達 b × 10 公尺的秒數

/** 補上最後一格（終點）的時間 */
export function closeTrace(trace, time) { if (trace) trace[trace.length - 1] = time; }

// pattern：0 直條、1 斜切、2 雙色側箱、3 鼻錐漸層、4 中線箭頭；顏色是 sRGB 0–1。贊助商、代碼都是虛構的。
export const TEAMS = [
  { name: 'Apex Blue', primary: [0.02, 0.06, 0.2], accent: [1, 0.32, 0.02], third: [0.92, 0.92, 0.94], pattern: 4, sponsor: 'NOVAQ', number: 7, code: 'APX' },
  { name: 'Volt Orange', primary: [0.95, 0.35, 0.02], accent: [0.05, 0.05, 0.06], third: [0.1, 0.45, 0.9], pattern: 0, sponsor: 'KESTREL', number: 23, code: 'VLT' },
  { name: 'Crimson', primary: [0.55, 0.02, 0.03], accent: [0.95, 0.85, 0.2], third: [0.95, 0.95, 0.95], pattern: 1, sponsor: 'LUMORA', number: 12, code: 'CRM' },
  { name: 'Silverline', primary: [0.62, 0.64, 0.67], accent: [0, 0.75, 0.7], third: [0.05, 0.06, 0.08], pattern: 2, sponsor: 'ORBITEX', number: 5, code: 'SLV' },
  { name: 'Verde', primary: [0.02, 0.3, 0.12], accent: [0.9, 0.9, 0.9], third: [0.95, 0.75, 0.1], pattern: 3, sponsor: 'ZEPHRA', number: 36, code: 'VRD' },
  { name: 'Nightfall', primary: [0.03, 0.03, 0.035], accent: [0.9, 0.05, 0.4], third: [0.95, 0.95, 0.95], pattern: 1, sponsor: 'HALVARD', number: 9, code: 'NGT' },
  { name: 'Aurora', primary: [0.25, 0.08, 0.45], accent: [0.2, 0.9, 0.6], third: [0.95, 0.95, 0.95], pattern: 0, sponsor: 'CORVANE', number: 48, code: 'AUR' },
  { name: 'Solar', primary: [0.95, 0.78, 0.05], accent: [0.1, 0.1, 0.4], third: [0.05, 0.05, 0.05], pattern: 2, sponsor: 'QUILLON', number: 19, code: 'SOL' },
  { name: 'Glacier', primary: [0.55, 0.8, 0.95], accent: [0.05, 0.15, 0.4], third: [0.95, 0.95, 1], pattern: 4, sponsor: 'BRISALT', number: 57, code: 'GLC' },
  { name: 'Ember', primary: [0.85, 0.85, 0.85], accent: [0.8, 0.05, 0.05], third: [0.08, 0.08, 0.1], pattern: 3, sponsor: 'TESSARO', number: 29, code: 'EMB' },
];
TEAMS.forEach((t, i) => { t.index = i; }); // 貼花圖集依隊伍編號排列
const DRIVER_NAMES = ['你', '森 健', 'L. Varga', 'S. Okafor', 'T. Lindqvist', 'R. Alvarez', '陳 杰', 'M. Rossi', 'A. Novak', 'D. Haddad'];

export class Race {
  /**
   * settings：{ timeTrial, laps, aiCount, aiSkill, tc, abs, autoGears, steerAssist, playerTeam }
   * hubs：車輪輪轂位置（Unity 慣例），hull：{ length, width }
   */
  constructor(track, ground, settings, hubs, hull, playerDriver) {
    this.track = track;
    this.ground = ground;
    this.settings = settings;
    this.mode = settings.timeTrial ? 'timetrial' : 'race';
    this.laps = settings.laps;
    this.phase = 'menu';
    this.time = 0;
    this.acc = 0;
    this.cars = [];
    this.states = [];
    this.lightsOn = 0;
    this.marks = [];
    this.liveDelta = 0;
    this.hasDelta = false;
    this.recorder = this.mode === 'timetrial' ? new GhostRecorder() : null;
    this.onGhostLap = null; // (lap, time)：計時賽每跑完一圈，在 onLap 之前呼叫；lap 可能是 null（那圈太久）
    this._ghost = null;
    this.collisions = new Collisions(track, ground);
    const spec = vehicleSpec();
    if (!track.lineSpeed) track.computeRacingLine(spec);

    const world = { ground, cars: this.cars };
    const count = this.mode === 'timetrial' ? 1 : Math.max(1, Math.min(settings.aiCount + 1, track.grid.length));
    const playerSlot = this.mode === 'timetrial' ? 0 : Math.min(count - 1, Math.floor(count / 2) + 1);
    let ai = 1;
    for (let slot = 0; slot < count; slot++) {
      const isPlayer = slot === playerSlot;
      const team = isPlayer ? settings.playerTeam : (settings.playerTeam + ai) % TEAMS.length;
      const car = new Car(world, hubs, vehicleSpec());
      car.team = team;
      this.collisions.setHull(car, hull.length, hull.width);
      const g = track.grid[slot];
      car.resetTo(g.pos.add(new V3(0, 0.03, 0)), g.fwd);
      if (isPlayer) {
        car.isPlayer = true;
        car.driverName = DRIVER_NAMES[0];
        car.tractionControl = settings.tc;
        car.abs = settings.abs;
        car.autoGearbox = settings.autoGears;
        car.steeringAssist = settings.steerAssist;
        car.driver = playerDriver;
        this.player = car;
      } else {
        const skill = Math.min(1.02, Math.max(0.85, settings.aiSkill + (Math.random() * 0.04 - 0.025)));
        car.driver = new AIDriver(this, car, skill, 0.3 + Math.random() * 0.5);
        car.driverName = DRIVER_NAMES[ai % DRIVER_NAMES.length];
        ai++;
      }
      car.inputLocked = true;
      this.cars.push(car);
      const st = {
        car, hint: { v: -1 }, index: 0, lap: 0, s: 0, lastS: 0, progress: 0,
        lapStart: 0, lastLap: 0, bestLap: Infinity, totalTime: 0, sector: 0, sectorStart: 0,
        lastSectors: [0, 0, 0], bestSectors: [Infinity, Infinity, Infinity], finished: false, position: slot + 1,
        lateral: 0, lapTrace: null, bestTrace: null, lapsDone: [], reversed: false,
      };
      const pr = track.project(car.rootPos, st.hint);
      st.index = pr.index;
      st.lateral = pr.lateral;
      st.s = st.lastS = track.distanceFromStart(pr.index, pr.frac);
      this.states.push(st);
      if (isPlayer) this.playerState = st;
    }
  }

  /** 計時賽要比較的那一圈（ghost.js 的圈資料）；設定後 liveDelta 改跟它比 */
  get ghost() { return this._ghost; }
  set ghost(lap) {
    this._ghost = lap;
    if (lap && !lap.trace) lap.trace = ghostTrace(lap, this.track);
    this.ghostTimes = lap ? lap.trace : null;
  }

  /** 玩家這一圈跑了幾秒；還沒過起跑線（或倒車退回線後）是 −1 */
  get ghostTime() {
    const p = this.playerState;
    return p && p.lap >= 1 && !p.reversed ? this.time - p.lapStart : -1;
  }

  stateOf(car) { return this.states.find((s) => s.car === car); }
  get raceTime() { return this.phase === 'racing' || this.phase === 'finished' ? this.time - this.raceStart : 0; }

  beginCountdown() {
    this.phase = 'countdown';
    this.countdownStart = this.time;
    this.lightsOutAt = 5.6 + 0.4 + Math.random() * 2.2;
  }

  /** 每個畫面呼叫一次；回傳這次跑了幾個物理步 */
  update(frameDt) {
    this.acc += Math.min(frameDt, 0.1);
    let steps = 0;
    while (this.acc >= DT) {
      this.acc -= DT;
      this.fixedStep();
      steps++;
    }
    return steps;
  }

  /** 畫面內插比例 */
  get alpha() { return this.acc / DT; }

  fixedStep() {
    this.time += DT;
    if (this.phase === 'countdown') {
      const t = this.time - this.countdownStart;
      if (t >= this.lightsOutAt) {
        this.lightsOn = 0;
        this.phase = 'racing';
        this.raceStart = this.time;
        for (const st of this.states) {
          st.car.inputLocked = false;
          st.lapStart = st.sectorStart = this.raceStart;
        }
      } else this.lightsOn = Math.max(0, Math.min(5, Math.floor(t - 0.6) + 1));
    }
    for (const car of this.cars) car.step(DT);
    this.collisions.step(this.cars);
    for (const car of this.cars) if (car.needsReset) { car.needsReset = false; this.resetCarToTrack(car); }
    if (this.phase === 'racing' || this.phase === 'finished') this.timing();
  }

  timing() {
    const tr = this.track, L = tr.length, now = this.time;
    const s1 = tr.distanceFromStart(tr.sectors[1], 0), s2 = tr.distanceFromStart(tr.sectors[2], 0);
    for (const st of this.states) {
      const pr = tr.project(st.car.rootPos, st.hint, PR);
      st.index = pr.index;
      st.lateral = pr.lateral;
      st.lastS = st.s;
      st.s = tr.distanceFromStart(pr.index, pr.frac);
      const crossed = st.lastS > L * 0.75 && st.s < L * 0.25;
      const backwards = st.lastS < L * 0.25 && st.s > L * 0.75;
      // 倒車退回線後：這圈作廢，下次過線只重新開始，不算跑完一圈
      if (backwards) { st.lap--; st.reversed = true; st.lapTrace = null; }
      if (crossed && !st.finished) this.onLineCrossed(st, now);
      if (st.lap >= 1 && !st.reversed) {
        if (st.sector === 0 && st.s >= s1 && st.lastS < s1) this.endSector(st, 0, now);
        else if (st.sector === 1 && st.s >= s2 && st.lastS < s2) this.endSector(st, 1, now);
      }
      if (st.lapTrace && st.lap >= 1) {
        const b = Math.min(Math.floor(st.s / TRACE_STEP), st.lapTrace.length - 1);
        if (st.lapTrace[b] <= 0) st.lapTrace[b] = now - st.lapStart;
      }
      st.progress = st.lap >= 1 ? (st.lap - 1) * L + st.s : st.s - L;
      st.real = st.progress;
      if (st.real >= 0) {
        // 記錄「領先者」最早到達每 25 m 的時間，用來算與領先者的差距
        const k = Math.floor(st.real / 25);
        while (this.marks.length <= k) this.marks.push(now);
      }
      if (st.finished) st.progress = 1e7 - st.totalTime;
      const zone = tr.inDrsZone(st.index);
      st.car.drsAvailable = zone && (this.mode === 'timetrial' || (st.lap >= 2 && this.gapAhead(st) < 1));
    }
    const S = this.states;
    for (let i = 1; i < S.length; i++) if (S[i].progress > S[i - 1].progress) { S.sort(byProgress); break; } // 名次有變才排序
    for (let i = 0; i < S.length; i++) S[i].position = i + 1;

    const p = this.playerState, t = this.ghostTime;
    if (this.recorder && t >= 0) this.recorder.sample(now, p.car.rootPos, p.car.body.q);
    this.hasDelta = false;
    const ref = this.ghostTimes || (p && p.bestTrace);
    if (ref && t >= 0) {
      // 兩個 10 公尺刻度之間取內插，差距才不會忽大忽小
      const u = p.s / TRACE_STEP, b = Math.min(Math.floor(u), ref.length - 2), a = b ? ref[b] : 0, c = ref[b + 1];
      if (c > 0 && (a > 0 || !b)) { this.liveDelta = t - a - (c - a) * (u - b); this.hasDelta = true; }
    }
  }

  onLineCrossed(st, now) {
    if (st.lap >= 1 && !st.reversed) {
      st.lastLap = now - st.lapStart;
      st.lapsDone.push(st.lastLap);
      this.endSector(st, 2, now);
      closeTrace(st.lapTrace, st.lastLap);
      if (st.lastLap < st.bestLap) { st.bestLap = st.lastLap; st.bestTrace = st.lapTrace; }
      if (st.car === this.player && this.recorder) {
        this.recorder.sample(now, st.car.rootPos, st.car.body.q);
        const lap = this.recorder.end(now, st.lastLap, st.car.team);
        if (lap) lap.trace = st.lapTrace; // 剛跑完的圈已經有分段時間，過線時不必重算（要十幾毫秒，會卡一下）
        if (this.onGhostLap) this.onGhostLap(lap, st.lastLap);
      }
      if (st.car === this.player && this.onLap) this.onLap(st);
    }
    st.reversed = false;
    if (this.recorder && st.car === this.player) this.recorder.begin(now);
    st.lap++;
    st.lapStart = now;
    st.sector = 0;
    st.sectorStart = now;
    st.lapTrace = new Float32Array(Math.ceil(this.track.length / TRACE_STEP) + 1);
    if (this.mode === 'race' && st.lap > this.laps) {
      st.finished = true;
      st.totalTime = now - this.raceStart;
      if (st.car === this.player) this.phase = 'finished';
    }
  }

  endSector(st, sector, now) {
    const t = now - st.sectorStart;
    st.lastSectors[sector] = t;
    if (t < st.bestSectors[sector]) st.bestSectors[sector] = t;
    st.sector = (sector + 1) % 3;
    st.sectorStart = now;
  }

  /** 與領先者的時間差（秒） */
  gapToLeader(st) {
    if (!(st.real >= 0)) return 0;
    const t = this.marks[Math.floor(st.real / 25)];
    return t === undefined ? 0 : this.time - t;
  }

  gapAhead(st) {
    let best = Infinity;
    for (const o of this.states) {
      if (o === st) continue;
      const d = o.progress - st.progress;
      if (d <= 0) continue;
      best = Math.min(best, d / Math.max(st.car.forwardSpeed, 10));
    }
    return best;
  }

  /** 把車放回賽車線上（玩家按 R 或 AI 卡住） */
  resetCarToTrack(car) {
    const tr = this.track;
    const pr = tr.project(car.rootPos, { v: -1 });
    const i = tr.wrap(pr.index + 3);
    const p = tr.line ? tr.line[i] : tr.center[i];
    const gy = this.ground.heightAt(p.x, p.y + 2, p.z);
    car.resetTo(new V3(p.x, (gy ?? p.y) + 0.05, p.z), tr.tangent(i));
  }
}

export function formatTime(t) {
  if (!(t > 0) || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
