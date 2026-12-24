// 量表與操作提示要顯示什麼（純函式）
import { jumpGauge } from '../sim/player.js';
import { BAM_STAMINA, DUMP_HOLD } from '../sim/constants.js';

/** @returns {{jump: {level, bam}|null, hit: {level, kind: 'toss'|'spike'|'set'|'dump'}|null}} */
export function gauges(m, me) {
  const jump = me.jumpHold > 0 ? jumpGauge(me.jumpHold) : null;
  if (jump && me.stamina < BAM_STAMINA) jump.bam = false;
  let hit = null;
  if (m.phase === 'serving') { if (m.serverId === me.id && me.serveCharge > 0) hit = { level: me.serveCharge, kind: 'toss' }; } else if (me.setting || me.setQueue) hit = { level: me.setting ? me.setCharge : me.setQueue.level, kind: me.forwardHold >= DUMP_HOLD ? 'dump' : 'set' };
  else if (me.charging || me.spikeReady) hit = { level: me.charging ? me.hitCharge : me.spikeReady.charge, kind: 'spike' };
  return { jump, hit };
}

const MOVE = ['WASD', '移動'], VIEW = ['C／滾輪', '換鏡頭／縮放'], PAUSE = ['Esc', '暫停'];
const HINTS = {
  serve: [MOVE, ['左鍵按住', '蓄力拋球'], ['滑鼠', '拋球與發球方向'], ['R', '取消重來'], VIEW, PAUSE],
  toss: [['空白鍵按住', '蓄力起跳'], ['左鍵', '空中按住放開＝發球'], ['W／S', '上旋／飄球'], ['A／D', '彎球'], ['不跳', '左鍵低手發球']],
  air: [['左鍵按住', '蓄力扣球（輕點吊球）'], ['W／S', '更低更快／放慢'], ['A／D', '彎球'], ['E', '舉球（按著 W＝二次進攻）'], ['右鍵按住', '攔網，A／D 移手']],
  ground: [MOVE, ['Ctrl／連按兩下', '衝刺'], ['空白鍵按住', '蓄力起跳'], ['左鍵', '接球'], ['E 按住', '舉球，越滿越快'], ['右鍵', '魚躍'], ['Shift', '面向準星側移'], ['1–9', '喊隊友'], VIEW, PAUSE],
};
export function hintKey(m, me) {
  if (m.phase === 'serving' || m.phase === 'pre-serve') return m.serverId === me.id ? 'serve' : 'ground';
  if (m.phase === 'toss') return m.serverId === me.id ? 'toss' : 'ground';
  return me.onGround ? 'ground' : 'air';
}
export const hintsFor = (key) => HINTS[key];
