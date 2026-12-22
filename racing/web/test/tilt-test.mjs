// 傾斜手機轉向：角度換算、靈敏度、感應器權限與斷線的各種情況（用假的瀏覽器與時鐘）。
//   node racing/web/test/tilt-test.mjs
import { tiltAngle, tiltSteer, TiltSensor } from '../js/tilt.js';

let fails = 0;
const check = (ok, msg) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
const near = (a, b, msg) => check(Math.abs(a - b) < 0.01, `${msg}（${a.toFixed(2)}）`);

console.log('角度');
near(tiltAngle(90, 0, 0), 0, '直拿、立著：直走');
near(tiltAngle(0, 30, 0), 30, '直拿、右側往下 30 度：右轉');
near(tiltAngle(0, -90, 90), 0, '橫拿（頂端朝左）：直走');
near(tiltAngle(30, -90, 90), 30, '橫拿（頂端朝左）右轉 30 度');
near(tiltAngle(0, 90, 270), 0, '橫拿（頂端朝右）：直走');
near(tiltAngle(-30, 90, 270), 30, '橫拿（頂端朝右）右轉 30 度');
near(tiltAngle(-30, 90, -90), 30, '舊版 iOS 的 -90 等於 270');
near(tiltAngle(0, 0, 90), 0, '平放在桌上：直走');
check(tiltSteer(0) === 0 && tiltSteer(1) === 0 && tiltSteer(-1.4) === 0, '1.5 度內不轉');
check(tiltSteer(30) === 1 && tiltSteer(-30) === -1 && tiltSteer(80) === 1 && tiltSteer(15, 2) === 1, '30 度打滿；靈敏度 2 時 15 度');
check(tiltSteer(45, 0.5) < 1 && tiltSteer(45, 0.5) > 0.7 && tiltSteer(60, 0.5) === 1, '靈敏度 0.5 時 60 度才打滿');
check(tiltSteer(15) > 0.4 && tiltSteer(15) < 0.5 && tiltSteer(-15) === -tiltSteer(15), '中間連續、左右對稱');

/** 假的瀏覽器：自己的時鐘、計時器與事件 */
function fake({ ios, claude } = {}) {
  let t = 0, id = 0;
  const L = {}, timers = [], calls = [];
  const ask = (n) => ({ requestPermission: () => { calls.push(n); return ios(); } });
  const win = {
    screen: { orientation: { angle: 90 } },
    addEventListener: (n, f) => { (L[n] ??= new Set()).add(f); }, removeEventListener: (n, f) => L[n]?.delete(f),
    setTimeout: (f, ms) => { timers.push({ id: ++id, at: t + ms, f }); return id; },
    clearTimeout: (i) => { const k = timers.findIndex((x) => x.id === i); if (k >= 0) timers.splice(k, 1); },
    DeviceMotionEvent: ios ? ask('motion') : {}, DeviceOrientationEvent: ios ? ask('orientation') : {}, claude,
  };
  const flush = async () => { for (let i = 0; i < 12; i++) await null; };
  return {
    win, calls, L, now: () => t, flush,
    async go(ms, each) {
      for (const end = t + ms; t < end;) {
        t += 20; if (each) each();
        for (const x of timers.filter((q) => q.at <= t)) { timers.splice(timers.indexOf(x), 1); x.f(); }
        await flush();
      }
    },
    orient: (beta, gamma) => L.deviceorientation?.forEach((f) => f({ beta, gamma })),
    motion: (x = 0.1) => L.devicemotion?.forEach((f) => f({ accelerationIncludingGravity: { x }, rotationRate: { alpha: x } })),
  };
}
const make = (o) => { const b = fake(o), s = new TiltSensor({ win: b.win, now: b.now }), log = []; s.onChange = (x) => log.push(x); return { b, s, log }; };

console.log('啟動');
{
  const { b, s, log } = make();
  check(s.state === 'off' && s.steer === 0 && !b.L.deviceorientation, '沒選之前不監聽');
  const p = s.start();
  check(s.state === 'waiting', '等第一筆資料');
  await b.go(100, () => b.orient(30, -90));
  check(await p === 'on' && s.state === 'on' && log.join() === 'waiting,on', '收到資料就啟動');
  near(s.steer, 1, '右轉 30 度打滿');
  b.orient(0, -90); check(s.steer > 0.4, '突然放平時先平滑一下');
  await b.go(400, () => b.orient(0, -90)); near(s.steer, 0, '0.4 秒內回正');
  s.sens = 2; await b.go(400, () => b.orient(15, -90)); check(s.steer > 0.99, '靈敏度可以隨時改');
  check(await s.start() === 'on', '已經啟動時再叫一次沒有影響');
  s.stop(); check(s.state === 'off' && s.steer === 0 && !b.L.deviceorientation.size && !b.L.devicemotion.size, '停止後不再監聽');
}
{
  const { b, s } = make(); const p = s.start(); await b.go(900); check(s.state === 'waiting', '0.9 秒還在等'); await b.go(200);
  check(await p === 'silent' && s.steer === 0, '1 秒沒有資料');
}
{
  const { b, s } = make(); const p = s.start(); await b.go(1100, () => { b.orient(null, null); b.motion(null); });
  check(await p === 'silent', '電腦送來的空資料不算');
}
{
  const { b, s } = make(); const p = s.start(); await b.go(1100, () => b.motion());
  check(await p === 'silent', '只有加速度、沒有方向：不能用');
}

console.log('iOS 權限');
{
  const { b, s } = make({ ios: () => Promise.resolve('denied') }); const p = s.start();
  check(b.calls.join() === 'motion,orientation', '在點按的當下就詢問');
  await b.go(40); check(await p === 'denied' && !b.L.deviceorientation?.size, '拒絕');
}
{
  const { b, s } = make({ ios: () => Promise.resolve('granted') }); const p = s.start(); await b.go(100, () => b.orient(0, -90)); check(await p === 'on', '允許');
}
{
  const answer = []; const { b, s } = make({ ios: () => new Promise((r) => { answer.push(r); }) }); const p = s.start();
  await b.go(8000); check(s.state === 'waiting', '玩家還在看詢問視窗時不會逾時');
  answer.forEach((r) => r('granted')); await b.go(100, () => b.orient(0, -90)); check(await p === 'on', '慢慢按允許也可以');
}
{
  const { b, s } = make({ ios: () => Promise.reject(new Error('NotAllowed')) }); const p = s.start(); await b.go(1200); check(await p === 'silent', '環境不給用（例如 Claude App 裡）：讀不到');
}
{
  const { b, s } = make({ ios: () => { throw new Error('x'); } }); const p = s.start(); await b.go(1200); check(await p === 'silent', '直接丟錯也不會當掉');
}

console.log('claude.ai 權限');
{
  const asked = [], perms = { request: (x) => { asked.push(x); return Promise.resolve({ motion: 'granted' }); }, state: () => 'granted' };
  const { b, s } = make({ claude: { use: (n) => Promise.resolve(n === 'permissions' ? perms : null) } });
  check(!asked.length, '開遊戲時不詢問');
  const p = s.start(); await b.go(100, () => b.orient(0, -90));
  check(await p === 'on' && JSON.stringify(asked) === '[["motion"]]', '點選後才詢問');
}
{
  let done; const perms = { request: () => new Promise((r) => { done = r; }), state: () => 'denied' };
  const { b, s } = make({ claude: { use: () => Promise.resolve(perms) } }); const p = s.start();
  await b.go(9000); check(s.state === 'waiting', '玩家還在看詢問視窗時不會逾時（逾時會把選擇改回按鈕，允許後重新載入就白選了）');
  done({}); await b.go(40); check(await p === 'denied', '拒絕');
}
for (const [name, use] of [['回 null', () => Promise.resolve(null)], ['丟錯', () => { throw new Error('x'); }], ['失敗', () => Promise.reject(new Error('x'))], ['沒回應', () => new Promise(() => {})]]) {
  const { b, s } = make({ claude: { use }, ios: () => Promise.resolve('granted') }); const p = s.start(); await b.go(1300, () => b.orient(0, -90));
  check(await p === 'on' && b.calls.length === 2, `claude.use ${name}：照樣用瀏覽器的權限`);
}
{
  const perms = { request: () => Promise.reject(new Error('x')), state: () => 'unavailable' };
  const { b, s } = make({ claude: { use: () => Promise.resolve(perms) } }); const p = s.start(); await b.go(1300); check(await p === 'silent', 'request 失敗時不會當掉');
}

console.log('比賽中');
{
  // 轉回水平後拿穩：最後一筆方向之後不再有方向事件，平滑也要走完，不能停在半路一直偏
  const { b, s } = make(); const p = s.start(); await b.go(200, () => b.orient(25, -90)); await p;
  let d = 25; await b.go(100, () => { d = Math.max(0, d - 5); b.orient(d, -90); });
  await b.go(400, () => { b.motion(); s.tick(true); });
  near(s.steer, 0, '快速回正後拿穩，沒有新的方向事件也會回到直走');
}
{
  const { b, s, log } = make(); const p = s.start(); await b.go(60, () => b.orient(20, -90)); await p; log.length = 0;
  await b.go(5000, () => { b.motion(); s.tick(true); });
  check(s.state === 'on' && s.steer > 0.5, '手機拿穩、方向沒有變時仍然有效');
  await b.go(900, () => s.tick(true)); check(s.state === 'on', '0.9 秒沒資料還撐著');
  await b.go(200, () => s.tick(true)); check(s.state === 'silent' && s.steer === 0 && log.join() === 'silent', '1 秒沒資料：停用並通知一次');
  await b.go(60, () => b.orient(20, -90)); check(s.state === 'on' && s.steer > 0.5, '資料恢復就接著用');
  await b.go(10000, () => s.tick(false)); check(s.state === 'on', '暫停、切到別的 App 不算斷線');
  await b.go(500, () => s.tick(true)); check(s.state === 'on', '回來時給 1 秒緩衝');
}

console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
process.exit(fails ? 1 : 0);
