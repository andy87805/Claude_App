// 圖層表，由後到前。cut：從主圖拆下來的圖層；draw：重描的五官。
import * as h from './face.js';
import { W, S, Sheet } from './ink.js';
export const DENSITY = { cut: 2.5, tall: 2.2, head: 3.5556, face: 5 };   // 每 1 畫布像素畫幾個點
const cut = (id, scale = DENSITY.cut) => ({ id, scale, cut: true });
const vec = (id, draw, o) => ({ id, draw, scale: DENSITY.face, ...o });
const eye = (side) => {
  const x = side === 'L' ? 1 : -1, id = (n) => `eye_${side}_${n}`, clip = id('sclera');
  return [['sclera', h.sclera], ['iris', h.iris, { clip }], ['highlight_sub', h.highlightSub, { clip }], ['highlight_main', h.highlightMain, { clip }], ['starry', h.starry, { clip, hidden: true }],
    ['lashes_lower', h.lashesLower], ['lashes_upper', h.lashesUpper], ['crease', h.crease], ['closed', h.closed, { hidden: true }]].map(([n, f, o]) => vec(id(n), () => f(x), o));
};
const mouth = { hidden: true, clip: 'mouth_cavity' };
export const layers = () => [
  cut('back_hair'), cut('body_inner', DENSITY.tall), cut('skirt_pleated'), cut('jacket_torso'), cut('arm_R'), cut('arm_L'), cut('prop_hand_lantern_R'), cut('ribbon_neck'), cut('collar_bow'),
  vec('ear_R', () => h.ear(-1)), vec('ear_L', () => h.ear(1)), cut('face_base', DENSITY.head), vec('blush', h.blush), vec('nose', h.nose), ...eye('R'), ...eye('L'),
  vec('mouth_cavity', h.mouthCavity, { hidden: true }), vec('mouth_tongue', h.mouthTongue, mouth), vec('mouth_teeth', h.mouthTeeth, mouth), vec('mouth_lip_open', h.mouthLip, { hidden: true }), vec('mouth_pout', h.mouthPout, { hidden: true }), vec('mouth_closed', h.mouthClosed),
  cut('hair_side_R', DENSITY.head), cut('hair_side_L', DENSITY.head), cut('hair_bangs', DENSITY.head), vec('brow_R', () => h.brow(-1)), vec('brow_L', () => h.brow(1)), cut('hairpin', DENSITY.head),
];
/** 讀進拆好的圖，回傳能畫任何一層的函式。 */
export async function painter() {
  const base = new URL('./cut/', import.meta.url), info = await (await fetch(new URL('info.json', base))).json(), img = {};
  await Promise.all(Object.keys(info).map(async (id) => { img[id] = new Image(); img[id].src = new URL(id + '.png', base); await img[id].decode(); }));
  return (l) => {
    if (!l.cut) return l.draw();
    const { x, y, w, h: t } = info[l.id], s = new Sheet(); s.ctx.imageSmoothingQuality = 'high'; s.ctx.drawImage(img[l.id], x, y, w, t); return s;
  };
}
