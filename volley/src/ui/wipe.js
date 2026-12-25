// 轉場：藍黃斜紋從左上、右下蓋住畫面，中間一顆球轉一轉，再往兩邊打開；還有重播時的字
import { h } from './dom.js';
import { t } from './text.js';

// 量測（秒）：蓋滿、可以換畫面、整段結束
export const WIPE = { covered: 0.3, swap: 0.6, open: 1.12, end: 1.42 };

export function createWipe(root) {
  const el = h('div', 'wipe'), ball = h('div', 'wipe-ball');
  ball.innerHTML = `<svg viewBox="-60 -60 120 120"><circle class="dots" r="52" fill="none" stroke="#0d0d10" stroke-width="5" stroke-linecap="round" stroke-dasharray="0 16.336"/>
<g class="spin"><circle r="29" fill="#fff" stroke="#0b1b52" stroke-width="7"/><path d="M-17-19Q0-10 17-19L22-10Q0 1-22-10Z M-17 19Q0 10 17 19L22 10Q0-1-22 10Z" fill="#1c3fd8"/><path d="M-9-25H9L7 25H-7Z" fill="#ffd531"/></g></svg>`;
  el.append(h('div', 'wipe-half a'), h('div', 'wipe-half b'), ball);
  const dot = h('i'), label = h('div', 'replay', h('b', '', dot, h('span')), h('small'));
  root.append(label, el);
  el.classList.add('go'); // 載入時先在載入畫面底下跑一次：第一次畫會編譯，不要留到比賽中
  return {
    run() { el.classList.remove('go'); void el.offsetWidth; el.classList.add('go'); },
    stop() { el.classList.remove('go'); this.replay(false); },
    replay(on) {
      label.classList.toggle('show', on);
      if (on) { label.querySelector('span').textContent = t('replay'); label.querySelector('small').textContent = t('replaySkip'); }
    },
  };
}
