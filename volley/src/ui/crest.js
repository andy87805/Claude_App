import { drawCrest } from '../render/outfit.js';

/** 隊徽小圖（canvas 元素） */
export function crestIcon(style, size) {
  const c = document.createElement('canvas');
  c.width = c.height = size * 2;
  c.style.width = c.style.height = `${size}px`;
  drawCrest(c.getContext('2d'), size, size, size * 0.9, style);
  return c;
}
