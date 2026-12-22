// 使用者設定（畫質、音量），存在瀏覽器
const KEY = 'aozora-volley:settings';
const LEVELS = ['low', 'medium', 'high'];

export function normalizeSettings(raw, hasWebGPU) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    quality: LEVELS.includes(s.quality) ? s.quality : hasWebGPU ? 'high' : 'medium',
    volume: Number.isFinite(s.volume) ? Math.max(0, Math.min(1, s.volume)) : 0.8,
  };
}

export function loadSettings(override) {
  let raw = {};
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* 讀不到就用預設 */ }
  const s = normalizeSettings(raw, 'gpu' in navigator);
  if (LEVELS.includes(override)) s.quality = override;
  return s;
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 無痕模式存不了就算了 */ }
}
