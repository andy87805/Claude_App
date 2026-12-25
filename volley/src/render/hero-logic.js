// 精細角色的純邏輯：遠近切換、表情混合、視線（方便測試）
/** 與 hero_*.glb 的變形目標同順序 */
export const MORPHS = ['blink', 'happy', 'focus', 'sad'];

/** 每個人的精細模型距離：高畫質（limit 超過 10）全場都用；不然最近的人用完整的 limit，其他人最多 5 公尺，免得一次畫太多面 */
export function detailLimits(distances, limit) {
  if (limit > 10) return distances.map(() => limit);
  const nearest = distances.indexOf(Math.min(...distances));
  return distances.map((_, i) => (i === nearest ? limit : Math.min(limit, 5)));
}

/** 離鏡頭 distance 公尺的人要不要畫描邊與地板倒影；side：坐在場邊或裁判台上的背景人物 */
export const backdropCost = (distance, side) => ({ outline: !side || distance < 7, reflect: distance < (side ? 7 : 13) });

/** 是否該用精細模型；limit 公尺內才用，已經在用就多撐 10% 以免來回閃 */
export const nearDetail = (distance, current, limit) => limit > 0 && distance < limit * (current ? 1.1 : 1);

/** 把目前的變形權重推向 mood（直接改 weights） */
export function blendMood(weights, mood, dt) {
  MORPHS.forEach((m, i) => {
    const goal = m === mood ? 1 : 0;
    const rate = m === 'blink' ? 42 : 13;
    weights[i] += (goal - weights[i]) * (1 - Math.exp(-dt * rate));
  });
}

/** 合併會變形的部位。three 的 mergeGeometries 不會帶上「變形量為相對位移」的旗標，漏了的話表情一變部位就縮到原點 */
export function mergeMorphing(merge, list) {
  const g = merge(list);
  g.morphTargetsRelative = list.every((x) => x.morphTargetsRelative);
  return g;
}

const EYES = { y: 1.452, z: 0.05 }; // 綁定姿勢裡兩眼中間的位置（公尺，面向 +Z）
const clamp = (v, m) => Math.max(-m, Math.min(m, v));

/** 目標（頭部綁定座標）→ 虹膜在眼睛表面的位移（公分） */
export function gazeOffset(p) {
  const z = p.z - EYES.z;
  if (z <= 0) return { x: 0, y: 0 };
  return { x: clamp(Math.atan2(p.x, z) * 0.85, 0.42), y: clamp(Math.atan2(p.y - EYES.y, Math.hypot(p.x, z)) * 0.6, 0.2) };
}
