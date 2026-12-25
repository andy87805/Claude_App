// 量表與操作提示要顯示什麼（純函式）
import { jumpGauge } from '../sim/player.js';
import { BAM_STAMINA, BAM_WINDOW, DUMP_HOLD, JUMP_CHARGE_TIME, JUMP_FULL_TIME } from '../sim/constants.js';

/** @returns {{jump: {level, bam, over}|null, hit: {level, kind: 'toss'|'spike'|'set'|'dump'}|null}} */
export function gauges(m, me) {
  const jump = me.jumpHold > 0 ? jumpGauge(me.jumpHold) : null;
  if (jump && me.stamina < BAM_STAMINA) jump.bam = false;
  if (jump) jump.over = me.jumpHold > JUMP_CHARGE_TIME + JUMP_FULL_TIME + BAM_WINDOW; // 按太久，過了最佳時機
  let hit = null;
  if (m.phase === 'serving') { if (m.serverId === me.id && me.serveCharge > 0) hit = { level: me.serveCharge, kind: 'toss' }; } else if (me.setting || me.setQueue) hit = { level: me.setting ? me.setCharge : me.setQueue.level, kind: me.forwardHold >= DUMP_HOLD ? 'dump' : 'set' };
  else if (me.charging || me.spikeReady) hit = { level: me.charging ? me.hitCharge : me.spikeReady.charge, kind: 'spike' };
  return { jump, hit };
}

/** 右下角的按鍵表：[文字代號, 按鍵]。整張表固定不動，現在能用的才亮 */
export const HINTS = [
  ['kPause', 'Esc'], ['kCamera', 'C'], ['kTalk', '1-9'], ['kReset', 'R'], ['kToss', 'mouse-l'], ['kTouch', 'mouse-l'], ['kSpike', 'mouse-l'], ['kSet', 'E'], ['kDive', 'mouse-r'], ['kBlock', 'mouse-r'], ['kJump', 'space'], ['kStrafe', 'shift'], ['kSprint', 'ctrl'],
];
const ALWAYS = ['kPause', 'kCamera', 'kTalk'];
/** 依現在的狀態列出該顯示的項目與能不能用。@returns {[[代號, 按鍵, 可用]]} */
export function hintRows(m, me) {
  const mine = m.serverId === me.id, serving = mine && (m.phase === 'serving' || m.phase === 'pre-serve'), toss = mine && m.phase === 'toss', air = !me.onGround;
  const live = m.phase === 'rally' || toss;
  const show = { kReset: serving, kToss: serving, kTouch: !serving && !air, kSpike: air, kSet: !serving, kDive: !air, kBlock: air };
  const can = { kReset: true, kToss: true, kTouch: live, kSpike: live, kSet: m.phase === 'rally', kDive: live, kBlock: m.phase === 'rally', kJump: !air, kStrafe: !air, kSprint: !air };
  return HINTS.filter(([k]) => show[k] ?? true).map(([k, key]) => [k, key, ALWAYS.includes(k) || !!can[k]]);
}
