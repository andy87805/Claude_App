// 畫質設定。detail：幾公尺內的球員用精細模型
export const QUALITY = {
  low: { label: '低', pixelRatio: 1, shadow: 1024, reflection: 0, bloom: false, crowd: 0.45, shafts: false, trail: 14, detail: 3.2 },
  medium: { label: '中', pixelRatio: 1.25, shadow: 1536, reflection: 0, bloom: true, crowd: 0.75, shafts: true, trail: 22, detail: 5 },
  high: { label: '高', pixelRatio: 2, shadow: 2048, reflection: 0.5, bloom: true, crowd: 0.86, shafts: true, trail: 30, detail: 8 },
};
