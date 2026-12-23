// 綁定資料：每個圖層的群組、旋轉中心、網格密度與動作角色。座標是角色畫布像素。
const EL = [459.6, 187], ER = [403, 187], M = [432.1, 227.6];
export const anchors = { headPivot: [432, 245], neckPivot: [432, 262], eyeLCenter: EL, eyeRCenter: ER, mouthCenter: M };
const eye = (s, c) => Object.fromEntries([['sclera', 8, 6], ['iris', 6, 6], ['highlight_sub', 4, 4], ['highlight_main', 4, 4], ['starry', 4, 4], ['lashes_lower', 8, 3], ['lashes_upper', 24, 10], ['crease', 8, 2], ['closed', 10, 4]]
  .map(([n, a, b]) => [`eye_${s}_${n}`, { group: 'face', pivot: c, mesh: [a, b] }]));
const part = (group, pivot, mesh, extra = {}) => ({ group, pivot, mesh, ...extra });
export const parts = {
  back_hair: part('hair', [432, 116], [28, 40]),
  body_inner: part('body', [432, 330], [12, 48]),
  skirt_pleated: part('body', [432, 474], [18, 16]),
  jacket_torso: part('body', [432, 330], [18, 28]),
  arm_R: part('body', [340, 356], [10, 20]),
  arm_L: part('body', [524, 356], [10, 20]),
  prop_hand_lantern_R: part('accessory', [252, 637], [6, 10], { grip: { part: 'arm_R', at: [252, 637], mode: 'pendulum' } }),
  ribbon_neck: part('accessory', [432, 303], [6, 12]),
  collar_bow: part('accessory', [432, 302], [10, 8]),
  ear_R: part('head', [381, 193], [4, 4]), ear_L: part('head', [483, 193], [4, 4]),
  face_base: part('head', [432, 245], [28, 28]),
  blush: part('face', [432, 206], [10, 4]),
  nose: part('face', [432, 210], [2, 2]),
  ...eye('R', ER), ...eye('L', EL),
  mouth_cavity: part('face', M, [12, 8]), mouth_tongue: part('face', M, [8, 6]), mouth_teeth: part('face', M, [8, 4]),
  mouth_lip_open: part('face', M, [12, 8]), mouth_pout: part('face', M, [8, 8]), mouth_closed: part('face', M, [12, 4]),
  hair_side_R: part('hair', [369, 190], [8, 22]), hair_side_L: part('hair', [495, 190], [8, 22]),
  hair_bangs: part('hair', [432, 86], [20, 18]),
  brow_R: part('face', [402, 160], [10, 3]), brow_L: part('face', [461, 160], [10, 3]),
  hairpin: part('accessory', [496, 150], [4, 4], { role: 'prop_head', side: 'L' }),
};
export const zh = { back_hair: '後髮', body_inner: '毛衣、褲襪與靴子', skirt_pleated: '百褶裙', jacket_torso: '守燈外套', prop_hand_lantern_R: '小油燈', arm_R: '右手', arm_L: '左手', ribbon_neck: '領結垂帶', collar_bow: '領結', ear_R: '右耳', ear_L: '左耳', face_base: '臉', blush: '腮紅', nose: '鼻子', mouth_cavity: '口腔', mouth_tongue: '舌頭', mouth_teeth: '牙齒', mouth_lip_open: '張口唇線', mouth_pout: '嘟嘴', mouth_closed: '閉口', brow_R: '右眉', brow_L: '左眉', hair_side_R: '右側髮', hair_side_L: '左側髮', hair_bangs: '瀏海', hairpin: '燈塔髮夾',
  ...Object.fromEntries(['R', 'L'].flatMap((s) => Object.entries({ sclera: '眼白', iris: '虹膜', highlight_sub: '次高光', highlight_main: '主高光', starry: '星星眼', lashes_lower: '下睫毛', lashes_upper: '上睫毛', crease: '雙眼皮', closed: '閉眼' }).map(([k, v]) => [`eye_${s}_${k}`, (s === 'R' ? '右' : '左') + v]))) };
export const root = {
  schema: 2, modelName: '汐暮澪音 Mione', version: '2.0.0', canvasWidth: 864, canvasHeight: 1152, ...anchors,
  bust: false, hairHang: 0.82, headRange: { x: 0.64, y: 0.8, z: 0.85 }, faceTurn: { chinHeight: 1.158 },
};

// 表情：角色專屬的八種。沒寫到的參數回到預設值。
const both = (name, v) => ({ [name.replace('*', 'L')]: v, [name.replace('*', 'R')]: v });
const expr = (id, name, nameZh, accent, params) => ({ id, name, nameZh, accent, params });
export const expressions = [
  expr('calm', 'Calm', '平靜', '#2b4070', { ParamMouthForm: 0.3, ParamCheek: 0.2 }),
  expr('happy', 'Happy', '開心', '#f2706a', { ...both('ParamEye*Smile', 0.55), ...both('ParamBrow*Y', 0.4), ParamMouthOpenY: 0.72, ParamMouthForm: 0.9, ParamCheek: 0.7 }),
  expr('laugh', 'Laugh', '大笑', '#f0a44a', { ...both('ParamEye*Open', 0), ...both('ParamEye*Smile', 1), ...both('ParamBrow*Y', 0.55), ParamMouthOpenY: 1, ParamMouthForm: 1, ParamCheek: 0.9 }),
  expr('wink', 'Wink', '眨眼', '#dd7a9c', { ParamEyeLOpen: 0, ParamEyeLSmile: 1, ParamEyeRSmile: 0.2, ...both('ParamBrow*Y', 0.3), ParamMouthForm: 1, ParamCheek: 0.6 }),
  expr('star', 'Starry', '星星眼', '#e9b24f', { ParamEyeStarry: 1, ...both('ParamBrow*Y', 0.8), ParamMouthOpenY: 0.6, ParamMouthForm: 0.7, ParamCheek: 0.6 }),
  expr('shy', 'Shy', '害羞', '#ff9d95', { ...both('ParamEye*Open', 0.82), ...both('ParamBrow*Y', -0.1), ...both('ParamBrow*Angle', 0.5), ParamEyeBallX: -0.35, ParamEyeBallY: -0.3, ParamMouthForm: 0.1, ParamCheek: 1 }),
  expr('surprised', 'Surprised', '驚訝', '#27b0ab', { ...both('ParamEye*Open', 1.15), ...both('ParamBrow*Y', 1), ParamMouthOpenY: 0.5, ParamMouthFunnel: 0.9, ParamMouthForm: -0.1, ParamCheek: 0.2 }),
  expr('sad', 'Sad', '難過', '#5f60a8', { ...both('ParamEye*Open', 0.8), ...both('ParamBrow*Y', -0.3), ...both('ParamBrow*Angle', -0.9), ...both('ParamBrow*Form', -0.6), ParamEyeBallY: -0.4, ParamMouthForm: -1, ParamCheek: 0.1 }),
];
export const render = { bangsShadow: { alpha: 0.42, offsetY: 5, color: [0.93, 0.6, 0.52] }, lashBend: true, smileBend: true, mouthLine: true, collarTop: 0.226 };
