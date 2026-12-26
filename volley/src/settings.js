// 使用者設定，存在瀏覽器
import { validStage } from './data/stages.js';
import { DEFAULT_KEYS, normalizeKeys } from './input/bindings.js';

const KEY = 'aozora-volley:settings';
const PICK = {
  camera: ['dynamic', 'action', 'broadcast', 'static'],
  shape: ['plus', 'cross', 'dot'],
  color: ['auto', '#ffffff', '#ffe14a', '#5fd8f5', '#ff5a4e'],
  lang: ['en', 'zh'],
  display: ['fullscreen', 'borderless', 'window'],
};
const LEVELS = ['low', 'medium', 'high'];
export const DEFAULTS = {
  volume: 0.8, stage: 'arena', lang: 'en', camera: 'dynamic', fov: 62, shake: true, touchOutline: true, reach: true, hints: true, names: true, fps: false,
  sprintToggle: false, doubleTap: true, shape: 'plus', color: 'auto', size: 1, floorRing: true,
  display: 'fullscreen', keys: DEFAULT_KEYS,
};
const RANGE = { volume: [0, 1], fov: [50, 90], size: [0.5, 2] };

export function normalizeSettings(raw, hasWebGPU) {
  const s = raw && typeof raw === 'object' ? raw : {}, out = { quality: LEVELS.includes(s.quality) ? s.quality : hasWebGPU ? 'high' : 'medium' };
  for (const [k, d] of Object.entries(DEFAULTS)) {
    const v = s[k];
    if (k === 'keys') out[k] = normalizeKeys(v);
    else if (k in RANGE) out[k] = Number.isFinite(v) ? Math.max(RANGE[k][0], Math.min(RANGE[k][1], v)) : d;
    else if (k in PICK) out[k] = PICK[k].includes(v) ? v : d;
    else out[k] = typeof v === typeof d ? v : d;
  }
  out.stage = validStage(out.stage);
  return out;
}

export function loadSettings(override = {}) {
  let raw = {};
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* 讀不到就用預設 */ }
  const given = Object.fromEntries(Object.entries(override).filter(([, v]) => v !== null && v !== undefined));
  return normalizeSettings({ ...raw, ...given }, 'gpu' in navigator);
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 無痕模式存不了就算了 */ }
}
