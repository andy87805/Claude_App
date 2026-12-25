// 畫質設定。pixelRatio：一個畫面點最多畫幾個像素；super：螢幕本身不到這個倍數時也照畫，再縮小顯示（邊緣更平滑）；detail：幾公尺內的球員用精細模型
export const QUALITY = {
  low: { pixelRatio: 1, super: 1, shadow: 1024, crowd: 0.45, trail: 20, detail: 3.2 },
  medium: { pixelRatio: 1.25, super: 1, shadow: 2048, crowd: 0.75, trail: 26, detail: 5 },
  high: { pixelRatio: 2, super: 2, shadow: 4096, crowd: 0.9, trail: 32, detail: 40 },
};

/** 處理器內建的顯示卡（或沒有顯示卡） */
export const isIntegrated = (name) => /Radeon\(TM\).*Graphics|Intel|SwiftShader|Basic Render/i.test(name) && !/\bArc\b/i.test(name);

/** 內建顯示卡跑不動多畫一倍和全場精細模型：同一個畫質改用省一點的畫法 */
export const tuned = (q, gpu) => (isIntegrated(gpu) ? { ...q, super: 1, pixelRatio: Math.min(1, q.pixelRatio), shadow: Math.min(2048, q.shadow), detail: Math.min(8, q.detail) } : q);

/** 瀏覽器實際用的顯示卡名稱 */
export function gpuName() {
  const g = document.createElement('canvas').getContext('webgl2'), e = g?.getExtension('WEBGL_debug_renderer_info');
  const name = e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '';
  g?.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}
