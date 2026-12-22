// 幽靈車：錄製、編碼、重播、存檔，以及計時規則（倒車過線、出界、重置）。
//   node racing/web/test/ghost-test.mjs
import { V3, Quat } from '../js/math.js';
import { Race, DT, formatTime } from '../js/race.js';
import { AIDriver } from '../js/ai.js';
import { GhostRecorder, encodeGhost, decodeGhost, poseAt, ghostTrace, GhostStore, ghostOpacity } from '../js/ghost.js';
import { HUBS, loadTrack, trackGround } from './util.mjs';

const failures = [];
const check = (ok, msg) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) failures.push(msg); };
const SET = { timeTrial: true, laps: 5, aiCount: 0, aiSkill: 0.95, tc: true, abs: true, autoGears: true, steerAssist: true, playerTeam: 3 };
const newRace = (track, ground, over = {}) => new Race(track, ground, { ...SET, ...over }, HUBS, { length: 5.5, width: 1.95 }, null);
const o = { p: new V3(), q: new Quat() };

/** 不跑物理，直接把車放到指定位置：place(秒) → { p, q } */
function puppet(race, place) {
  const car = race.player;
  race.collisions.step = () => {};
  car.step = () => { const r = place(race.time); car.rootPos = r.p; car.body.q.copy(r.q); };
  race.phase = 'racing'; race.raceStart = race.time;
  return (sec) => { for (let i = Math.round(sec / DT); i > 0; i--) race.fixedStep(); };
}
/** 沿中心線 s 公尺（可以是負的，從起跑線算起）、偏左 d 公尺 */
function along(track, s, d = 0) {
  const u = track.startIndex + s / track.step, i = Math.floor(u), f = u - i, a = track.wrap(i), b = track.wrap(i + 1);
  const p = track.center[a].lerp(track.center[b], f).add(track.left[a].mul(d));
  return { p, q: Quat.lookFwd(track.tangent(a)) };
}

let apexLap = null;
for (const id of ['apex', 'spielberg']) {
  const track = loadTrack(id), race = newRace(track, trackGround(track));
  race.player.driver = new AIDriver(race, race.player, 0.97, 0.5);
  const truth = [], laps = [];
  let cur = [];
  race.onGhostLap = (lap, time) => { laps.push({ lap, time }); truth.push(cur); cur = []; };
  race.beginCountdown();
  while (laps.length < 2 && race.time < 260) {
    race.fixedStep();
    if (race.ghostTime >= 0) { const c = race.player; cur.push([race.ghostTime, c.rootPos.clone(), c.body.q.clone()]); }
  }
  check(laps.length === 2 && laps.every((l, i) => l.time === race.playerState.lapsDone[i] && l.lap.time === l.time && l.lap.team === 3), `${id}：兩圈都錄到（${laps.map((l) => formatTime(l.time))}）`);
  const lap = laps[1].lap, enc = encodeGhost(lap), back = decodeGhost(enc);
  let err = 0, ang = 0, miss = 0;
  for (const [t, p, q] of truth[1]) {
    if (!poseAt(back, t, o)) { miss++; continue; }
    err = Math.max(err, o.p.sub(p).len());
    ang = Math.max(ang, 1 - Math.abs(o.q.x * q.x + o.q.y * q.y + o.q.z * q.z + o.q.w * q.w));
  }
  check(truth[1].length > 1000 && err < 0.5 && ang < 1e-3 && !miss, `${id}：重播位置誤差 ${err.toFixed(3)} 公尺 < 0.5，方向一致`);
  check(enc.length < 40000, `${id}：一圈 ${(enc.length / 1000).toFixed(1)} KB`);
  const bad = [null, undefined, '', 'x', '{}', enc.slice(0, 50), enc.slice(0, -40), enc + 'AAAA', enc.replace(/^./, '9'), enc[0] + '!'.repeat(200), enc[0] + 'A'.repeat(200)];
  check(bad.every((s) => decodeGhost(s) === null), '壞掉的紀錄回 null');
  check(!poseAt(lap, -0.01, o) && !poseAt(lap, lap.time + 0.01, o) && poseAt(lap, 0, o) && poseAt(lap, lap.time, o), '圈外的時間不顯示');

  // 同一圈重跑一次：跟幽靈車的差距一直接近 0
  const again = newRace(track, null);
  again.ghost = back;
  let from = 0, worst = 0, seen = 0;
  const off = 1;
  const place = (t) => { const k = t - from - off; if (k < 0 || !poseAt(lap, Math.min(k, lap.time), o)) return along(track, Math.min(k, 0) * 60 - 0.5); return { p: o.p.clone(), q: o.q.clone() }; };
  const go = puppet(again, place); from = again.time;
  go(off);
  while (again.time < from + off + lap.time - 0.1) { go(DT); if (again.hasDelta) { seen++; worst = Math.max(worst, Math.abs(again.liveDelta)); } }
  check(seen > lap.time * 235 && worst < 0.05, `${id}：同一圈重跑，差距最多 ${worst.toFixed(3)} 秒`);
  const fresh = ghostTrace(lap, track);
  check(lap.trace && lap.trace.every((x, i) => Math.abs(x - fresh[i]) < 0.02), '剛跑完的圈直接帶著分段時間，不必在過線時重算');
  check(fresh.length === Math.ceil(track.length / 10) + 1, '分段時間格式和 lapTrace 相同');
  if (id === 'apex') apexLap = lap;
}

console.log('錄製');
check(ghostOpacity(0) === 0 && ghostOpacity(2) === 0 && ghostOpacity(6) === 0.4 && ghostOpacity(100) === 0.4 && ghostOpacity(3) < ghostOpacity(4) && ghostOpacity(4) < ghostOpacity(5) && ghostOpacity(5) < 0.4, '靠近時漸漸消失，不擋視線');
{
  const r = new GhostRecorder();
  r.begin(10);
  for (let t = 10; t < 251; t += 0.01) r.sample(t, new V3(t, 0, 0), new Quat());
  check(r.end(251, 241, 0) === null, '超過 240 秒的圈不留幽靈車');
  check(r.end(252, 1, 0) === null, '沒有開始就結束回 null');
}

console.log('存檔');
{
  const mem = (init = {}) => { const m = { ...init }; return { m, getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } }; };
  const as = (time) => { const n = Math.floor(time * 20) + 2, data = new Float32Array(n * 7); for (let i = 0; i < n * 7; i++) data[i] = apexLap.data[i % apexLap.data.length]; return { time, team: 3, n, data }; };
  const l73 = as(73);
  const S = mem({ 'apex-formula-best': '71.604' });
  const a = new GhostStore(S, 'apex');
  check(a.best === 71.604 && a.ghost === null, '讀得到以前的個人最快圈，還沒有幽靈車');
  let r = a.submit(l73, 73);
  check(!r.record && r.ghost && a.best === 71.604 && a.ghost === l73, '第一圈就算沒破紀錄，也留成幽靈車');
  const l72 = as(72), l71 = as(71), l75 = as(75);
  r = a.submit(l75, 75); check(!r.record && !r.ghost && a.ghost === l73, '較慢的圈不換');
  r = a.submit(l72, 72); check(!r.record && r.ghost && a.ghost === l72, '較快的圈換掉幽靈車');
  r = a.submit(l71, 71); check(r.record && r.ghost && a.best === 71, '破紀錄');
  r = a.submit(null, 70); check(r.record && !r.ghost && a.best === 70 && a.ghost === l71, '沒有錄到的圈只記時間');
  const b = new GhostStore(S, 'apex');
  check(b.best === 70 && b.ghost && b.ghost.n === l71.n && Math.abs(b.ghost.time - 71) < 1e-9, '重開後還在');
  const s = new GhostStore(S, 'spielberg');
  check(s.best === 0 && s.ghost === null, '兩條賽道分開記');
  s.submit(as(80), 80);
  check(new GhostStore(S, 'apex').best === 70 && new GhostStore(S, 'spielberg').best === 80, '互不影響');
  const full = { getItem: () => null, setItem: () => { throw new Error('滿了'); } }, none = { getItem: () => { throw new Error('不准'); }, setItem: () => { throw new Error('不准'); } };
  for (const st of [full, none, null]) {
    const x = new GhostStore(st, 'apex'), q = x.submit(l73, 73);
    check(q.record && q.ghost && x.best === 73 && x.ghost === l73, '不能存檔時，這次開啟期間照樣有');
  }
  for (const bad of ['3.217', '-5', 'Infinity']) {
    const old = new GhostStore(mem({ 'apex-formula-best': bad }), 'apex');
    check(old.best === 0 && old.submit(null, 70).record, `舊版留下的不可能成績（${bad}）不算`);
  }
  const junk = new GhostStore(mem({ 'apex-formula-best-apex': 'abc', 'apex-formula-ghost-apex': '???' }), 'apex');
  check(junk.best === 0 && junk.ghost === null, '存檔壞掉時當作沒有');
}

console.log('計時規則');
{
  const track = loadTrack('apex'), L = track.length, race = newRace(track, null), done = [];
  race.onGhostLap = (lap, time) => done.push(time);
  let s = -20, v = 70, d = 0;
  const go = puppet(race, () => { s += v * DT; return along(track, s, d); });
  const st = race.playerState;
  check(race.ghostTime === -1, '還沒過線時沒有幽靈車時間');
  go((L + 60) / v);
  check(st.lapsDone.length === 1 && done.length === 1 && st.lap === 2 && race.ghostTime >= 0, '跑完一圈');
  const best = st.bestLap, sectors = [...st.bestSectors];
  v = -20; go(4);
  check(st.lap === 1 && race.ghostTime === -1, '倒車過線：退回上一圈，幽靈車消失');
  v = 20; go(4);
  check(st.lap === 2 && st.lapsDone.length === 1 && done.length === 1 && st.bestLap === best, '再往前過線不算一圈');
  check(st.bestSectors.every((x, i) => x === sectors[i]), '分段最快也不受影響');
  check(race.ghostTime >= 0 && race.ghostTime < 4, '過線後重新計時');
  v = 70; go(20); d = 11; go(2); d = 0; race.resetCarToTrack = Race.prototype.resetCarToTrack; go((L + 40) / v - 22);
  check(st.lapsDone.length === 2 && done.length === 2 && st.lapsDone[1] > best, '開出賽道的圈照算');
  race.ghost = apexLap; const g0 = race.ghostTime;
  race.ground = { heightAt: () => 0 }; race.player.resetTo = () => {}; race.player.needsReset = true;
  go(L / v);
  check(g0 >= 0 && done.length === 3, '把車放回賽道的圈照算');
}
{
  const track = loadTrack('apex'), race = newRace(track, null, { timeTrial: false });
  let n = 0, laps = 0, s = -20; race.onGhostLap = () => n++; race.onLap = () => laps++;
  puppet(race, () => { s += 80 * DT; return along(track, s); })((track.length + 60) / 80);
  check(laps === 1 && n === 0, '正式比賽不錄幽靈車');
}

console.log(failures.length ? '\n失敗：\n- ' + failures.join('\n- ') : '\n全部通過');
process.exit(failures.length ? 1 : 0);
