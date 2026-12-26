// 介面圖示與準星（SVG 字串），全部自己畫
import { keyName } from '../input/bindings.js';

const svg = (body, box = 24) => `<svg viewBox="0 0 ${box} ${box}" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICONS = {
  play: svg('<path d="M8 5.5v13l10.5-6.5z" fill="#fff"/>'),
  person: svg('<circle cx="12" cy="8" r="4" fill="#fff"/><path d="M4.5 20c.6-4.4 3.6-6.4 7.5-6.4s6.900 2 7.500 6.400z" fill="#fff"/>'),
  target: svg('<circle cx="12" cy="12" r="7.500" stroke="#fff" stroke-width="2.600"/><circle cx="12" cy="12" r="2.600" fill="#fff"/>'),
  quit: svg('<path d="M12 3v8" stroke="#fff" stroke-width="3.200"/><path d="M7 6.200a8 8 0 1 0 10 0" stroke="#fff" stroke-width="3.200" fill="none"/>'),
  gear: svg('<circle cx="12" cy="12" r="5" stroke="#fff" stroke-width="3.200"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200" stroke="#fff" stroke-width="2.800"/>'),
  help: svg('<path d="M8.500 9a3.500 3.500 0 1 1 5.200 3.100c-1.200.7-1.700 1.300-1.700 2.700" stroke="#fff" stroke-width="2.800"/><circle cx="12" cy="18.600" r="1.700" fill="#fff"/>'),
  shirt: svg('<path d="M8 4 3.500 7l2 4L8 10v10h8V10l2.500 1 2-4L16 4c-1.200 2-6.800 2-8 0z" fill="#fff"/>'),
  ball: svg('<circle cx="12" cy="12" r="10.500" fill="#fff"/><circle cx="12" cy="12" r="9" fill="#1d49d8"/><path d="M4 9.500c5-2 9-1 11.500 5M9.500 3.800c.500 5 3 8 9.500 9M8 19.500c4-2.500 6-6.500 4.800-11" stroke="#f6d84c" stroke-width="2.600"/>'),
};
export const icon = (name) => { const s = document.createElement('span'); s.className = 'ico'; s.innerHTML = ICONS[name]; return s; };

/** 準星 */
export function crosshair(shape) {
  const d = shape === 'dot' ? '<circle cx="20" cy="20" r="5"/>' : shape === 'cross' ? '<path d="M10 10 30 30M30 10 10 30"/>' : '<path d="M20 6v28M6 20h28"/>';
  const el = document.createElement('div');
  el.className = 'cross';
  el.innerHTML = `<svg viewBox="0 0 40 40" stroke-linecap="round"><g class="back">${d}</g><g class="front">${d}</g></svg>`;
  return el;
}

/** 按鍵圖示：鍵帽或滑鼠 */
export function keycap(code) {
  const el = document.createElement('kbd');
  if (!code) { el.className = 'none'; el.textContent = '—'; return el; }
  const fill = { Mouse0: 'M8 1H7.500A6.500 6.500 0 0 0 1 7.500V9h7z', Mouse1: 'M6 3h4v5H6z', Mouse2: 'M8 1h.500A6.500 6.500 0 0 1 15 7.500V9H8z' }[code];
  if (fill) {
    el.className = 'mouse';
    el.innerHTML = `<svg viewBox="0 0 16 20"><rect x="1" y="1" width="14" height="18" rx="6.500" fill="#fff"/><path d="${fill}" fill="#4a78f5"/><path d="M8 1v8M1 9h14" stroke="#17181b" stroke-width="1.200"/></svg>`;
    return el;
  }
  if (code === 'Space') { el.className = 'wide'; el.textContent = '⎵'; return el; }
  const side = /^(Shift|Control|Alt)(Left|Right)$/.exec(code);
  el.textContent = side ? { Shift: '⇧', Control: 'Ctrl', Alt: 'Alt' }[side[1]] : keyName(code);
  return el;
}
