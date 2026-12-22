// 操控測試：用「鍵盤玩家」機器人（只會按/放方向鍵、油門、煞車）在賽道上開，數打滑與失控次數。
//   node racing/web/test/handling-test.mjs [圈數] [--track=spielberg] [--legacy] [--seeds=8]
// 每種強度用好幾組亂數（按鍵時機差幾毫秒）各跑一趟：只跑一種條件時，結果全看運氣，會漏掉偶發的失控。
// 撞上護牆後的打轉與重置另外計算：那是撞車，不是打滑。
// 機器人看的是 AI 的目標線與速度曲線，但輸入只有 0/1，跟真人用鍵盤一樣會「點」方向鍵。
import { V3, clamp, invLerp, lerp, moveTowards } from '../js/math.js';
import { Race, formatTime } from '../js/race.js';
import { AIDriver } from '../js/ai.js';
import { KeyboardSmoother } from '../js/driverinput.js';
import { trackGround, loadTrack, trackArg, HUBS } from './util.mjs';

const { id: TRACK, rest: args } = trackArg();
const LAPS = +(args.find((a) => /^\d+$/.test(a)) ?? 3);
const SEEDS = +(args.find((a) => a.startsWith('--seeds='))?.slice(8) ?? 8);
const LEGACY = args.includes('--legacy');
const ANALOG = args.includes('--analog'); // 對照：AI 的類比輸入

class LegacySmoother { // 修改前的平滑參數（對照用）
  constructor() { this.steer = 0; this.throttle = 0; this.brake = 0; }
  update(a, c, dt) {
    const speedFactor = lerp(1, 0.55, invLerp(20, 80, c.forwardSpeed));
    const returning = Math.abs(a.steer) < 0.01 || Math.sign(a.steer) !== Math.sign(this.steer);
    this.steer = moveTowards(this.steer, a.steer, (returning ? 4.5 : 2.6 * speedFactor) * dt);
    this.throttle = moveTowards(this.throttle, a.throttle, 7 * dt);
    this.brake = moveTowards(this.brake, a.brake, 10.5 * dt);
    return this;
  }
}

class KeyboardBot {
  constructor(race, car, push, react, rnd) {
    this.react = react;
    this.rnd = rnd;
    this.ai = new AIDriver(race, car, push, 0);
    this.car = car;
    car.steeringAssist = true; // AIDriver 會關掉，玩家預設是開的
    this.smooth = LEGACY ? new LegacySmoother() : new KeyboardSmoother();
    this.reaction = 0;
    this.keys = { steer: 0, throttle: 0, brake: 0 };
  }
  getInput(c, dt) {
    const want = this.ai.getInput(c, dt);
    if (ANALOG) { c.steeringAssist = false; return want; }
    // 人的反應：隔一小段時間才重新決定一次按鍵（平均 react 秒，每次不太一樣）
    this.reaction -= dt;
    if (this.reaction <= 0) {
      this.reaction = this.react * (0.75 + 0.5 * this.rnd());
      const eff = c.steerInput ?? 0; // 目前實際的轉向比例（輔助縮放之後）
      const err = want.steer - eff;
      this.keys.steer = err > 0.03 ? 1 : err < -0.03 ? -1 : 0;
      if (Math.abs(want.steer) < 0.02 && Math.abs(eff) < 0.05) this.keys.steer = 0;
      this.keys.throttle = want.throttle > 0.5 ? 1 : 0;
      this.keys.brake = want.brake > 0.15 ? 1 : 0;
    }
    c.digitalInput = true;
    const s = this.smooth.update(this.keys, c, dt);
    return { steer: s.steer, throttle: s.throttle, brake: s.brake, shiftUp: false, shiftDown: false, drs: c.drsAvailable };
  }
}

// 固定亂數種子，結果才能互相比較
const random = (n) => { let x = n >>> 0; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); };

function run(push, react, seed) {
  Math.random = random(seed * 104729 + 12345);
  const track = loadTrack(TRACK);
  const race = new Race(track, trackGround(track), { timeTrial: true, laps: LAPS, aiCount: 0, tc: true, abs: true, autoGears: true, steerAssist: true, playerTeam: 0 },
    HUBS, { length: 5.5, width: 2.0 }, null);
  const car = race.player;
  car.driver = new KeyboardBot(race, car, push, react, random(seed * 7919 + 1));
  race.beginCountdown();
  const offTimes = [];
  let crashSpins = 0, crashResets = 0, lastWall = -10;
  const orig = race.resetCarToTrack.bind(race);
  const st = race.states[0];
  let spins = 0, slides = 0, inSpin = false, inSlide = false, maxBeta = 0, off = 0, offNow = false, resets = 0;
  race.resetCarToTrack = (c) => { if (race.time - lastWall < 10) crashResets++; else resets++; if (process.env.OFFLOG) console.log(`  重置 t=${race.time.toFixed(1)} 第 ${st.index * 2} 公尺 側向 ${st.lateral.toFixed(1)}，${(race.time - lastWall).toFixed(1)} 秒前撞牆`); orig(c); };
  while (race.time < 120 * LAPS + 15 && st.lap <= LAPS) {
    race.fixedStep();
    if (race.collisions.events.some((e) => e.car === car && !e.scrape && e.strength > 1.5)) lastWall = race.time;
    const v = car.body.v, sp = v.len();
    if (race.phase !== 'racing' || sp < 12) continue;
    const beta = Math.abs(Math.atan2(v.dot(car.right), v.dot(car.fwd))) * 180 / Math.PI;
    maxBeta = Math.max(maxBeta, beta);
    if (process.env.DIAG && beta > 8 && !inSlide && slides < 8) {
      const w = car.wheels, d = (x) => (x * 180 / Math.PI).toFixed(1);
      console.log(`  slide@${race.time.toFixed(1)} v=${(sp*3.6).toFixed(0)} thr=${car.lastInput.throttle.toFixed(2)} brk=${car.lastInput.brake.toFixed(2)} steer=${car.steerInput.toFixed(2)} gear=${car.powertrain.gear} `+
        `SAf=${d(w[0].tire.slipAngle)} SAr=${d(w[2].tire.slipAngle)} SRr=${w[2].tire.slipRatio.toFixed(2)} SRf=${w[0].tire.slipRatio.toFixed(2)} sr=${w[2].tire.combinedSlip.toFixed(2)} sf=${w[0].tire.combinedSlip.toFixed(2)} surf=${w[2].surface?.kind}`);
    }
    if (beta > 25 && !inSpin) { if (race.time - lastWall < 2) crashSpins++; else spins++; inSpin = true; } else if (beta < 8) inSpin = false;
    if (beta > 8 && !inSlide) { slides++; inSlide = true; } else if (beta < 4) inSlide = false;
    if (process.env.TRACE && race.time > +process.env.TRACE - 2.5 && race.time < +process.env.TRACE + 0.3 && Math.round(race.time * 240) % 24 === 0) {
      const b = car.driver;
      console.log(`  t=${race.time.toFixed(1)} idx=${st.index} lat=${st.lateral.toFixed(1)} line=${track.lineOffset[st.index].toFixed(1)} v=${(sp*3.6).toFixed(0)} prof=${(b.ai.speedProfile[st.index]*3.6).toFixed(0)} key=${b.keys.steer}/${b.keys.throttle}/${b.keys.brake} steerIn=${car.steerInput.toFixed(2)} β=${beta.toFixed(1)} tc=${car.tcCut.toFixed(2)}`);
    }
    const o = Math.abs(st.lateral) > track.halfWidth + 0.5;
    if (o && !offNow) { off++; offTimes.push(st.index * 2); }
    offNow = o;
  }
  if (process.env.OFFLOG) console.log(`  種子 ${seed} 出界`, offTimes.join(' '));
  return { spins, crashSpins, crashResets, slides, off, resets, maxBeta, laps: st.lapsDone };
}

console.log(ANALOG ? '[AI 類比輸入]' : LEGACY ? '[修改前的鍵盤平滑]' : '[目前設定]');
let bad = 0;
for (const [push, react] of [[0.9, 0.06], [0.95, 0.06], [1.0, 0.06], [1.05, 0.06], [0.95, 0.15]]) {
  const rs = Array.from({ length: SEEDS }, (_, i) => run(push, react, i + 1));
  const sum = (k) => rs.reduce((a, r) => a + r[k], 0);
  const laps = rs.flatMap((r) => r.laps);
  bad += sum('spins') + sum('resets');
  console.log(`強度 ${push.toFixed(2)} 反應 ${react * 1000} ms × ${SEEDS} 趟：打滑失控(>25°) ${sum('spins')}  撞牆後打轉 ${sum('crashSpins')}  甩尾(>8°) ${sum('slides')}  `
    + `最大側滑 ${Math.max(...rs.map((r) => r.maxBeta)).toFixed(0)}°  出界 ${sum('off')}  重置 ${sum('resets')}${sum('crashResets') ? `（另有撞牆後 ${sum('crashResets')}）` : ''}  平均圈 ${formatTime(laps.reduce((a, b) => a + b, 0) / laps.length)}`);
}
if (!LEGACY) {
  // 門檻：開著輔助用鍵盤開，不應該打滑失控（側滑 > 25°）或需要重置
  if (bad) { console.error('\n測試失敗：鍵盤輸入仍會失控'); process.exit(1); }
  console.log('\n全部通過');
}
