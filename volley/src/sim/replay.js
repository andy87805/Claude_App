// 即時重播：記下一球開打時的狀態和每一步的操作，之後照樣再跑一次（模擬是固定步長，重跑一定一樣）
import { FIXED_DT } from './constants.js';
import { stepMatch, takeEvents } from './match.js';

export const REPLAY_SPAN = 5.9; // 量測：從最後一擊往前這麼久開始播
export const REPLAY_CLOSE = 1.85; // 量測：最後一擊前這麼久切到近的機位
export const REPLAY_TAIL = 0.55; // 量測：球落地後再播一下

// rng 是函式不能複製；一球開打之後的模擬本來就不用它
const copy = (m) => structuredClone({ ...m, rng: null, events: [] });
const copyCommands = (cmds) => Object.fromEntries(Object.entries(cmds).map(([id, c]) => [id, { ...c, move: { ...c.move }, aim: { ...c.aim } }]));

export function createTape() {
  let start = null, steps = [], lastHit = 0, touch = 0, landed = false;
  return {
    /** 每次 stepMatch 之前呼叫 */
    record(m, commands) {
      if (m.phase === 'rally') {
        if (!start || landed) { start = copy(m); steps = []; lastHit = 0; touch = m.touchNo; landed = false; }
        if (m.touchNo !== touch) { touch = m.touchNo; lastHit = steps.length; }
      } else if (m.phase === 'point-pause') landed = true;
      else { start = null; return; }
      if (!start || (landed && m.phaseTime > REPLAY_TAIL)) return;
      steps.push(copyCommands(commands));
    },
    /** 值得重播：發出去之後還有人碰過球（發球直接得分、發球失誤不播） */
    get worth() { return !!start && lastHit > 0; },
    play() {
      const m = copy(start), list = steps, hit = lastHit;
      let i = 0;
      const next = () => { stepMatch(m, list[i++], FIXED_DT); };
      while (i < hit - REPLAY_SPAN / FIXED_DT) { next(); takeEvents(m); }
      return {
        match: m, next,
        get done() { return i >= list.length; },
        get close() { return i >= hit - REPLAY_CLOSE / FIXED_DT; },
      };
    },
  };
}
