import * as h from './head.js';
import * as b from './body.js';
const eye = (side) => {
  const x = side === 'L' ? 1 : -1, id = (n) => `eye_${side}_${n}`, clip = id('sclera');
  return [[id('sclera'), h.sclera], [id('iris'), h.iris, { clip }], [id('highlight_sub'), h.highlightSub, { clip }], [id('highlight_main'), h.highlightMain, { clip }], [id('starry'), h.starry, { clip, hidden: true }],
    [id('lashes_lower'), h.lashesLower], [id('lashes_upper'), h.lashesUpper], [id('crease'), h.crease], [id('closed'), h.closed, { hidden: true }]].map(([i, f, o]) => ({ id: i, draw: () => f(x), ...o }));
};
export const layers = () => [
  { id: 'back_hair', draw: h.backHair },
  { id: 'body_inner', draw: b.bodyInner }, { id: 'neck_shadow', draw: b.neckShadow, clip: 'body_inner' },
  { id: 'skirt_pleated', draw: b.skirt }, { id: 'jacket_torso', draw: b.coat },
  { id: 'prop_hand_lantern_R', draw: b.lantern },
  { id: 'arm_R', draw: b.armR }, { id: 'arm_L', draw: b.armL },
  { id: 'ribbon_neck', draw: b.bowTails }, { id: 'collar_cape', draw: b.cape }, { id: 'collar_bow', draw: b.bow },
  { id: 'ear_R', draw: () => h.ear(-1) }, { id: 'ear_L', draw: () => h.ear(1) },
  { id: 'face_base', draw: h.faceBase }, { id: 'blush', draw: h.blush }, { id: 'nose', draw: h.nose },
  ...eye('R'), ...eye('L'),
  { id: 'mouth_cavity', draw: h.mouthCavity, hidden: true }, { id: 'mouth_tongue', draw: h.mouthTongue, clip: 'mouth_cavity', hidden: true },
  { id: 'mouth_teeth', draw: h.mouthTeeth, clip: 'mouth_cavity', hidden: true }, { id: 'mouth_lip_open', draw: h.mouthLip, hidden: true },
  { id: 'mouth_pout', draw: h.mouthPout, hidden: true }, { id: 'mouth_closed', draw: h.mouthClosed },
  { id: 'brow_R', draw: () => h.brow(-1) }, { id: 'brow_L', draw: () => h.brow(1) },
  { id: 'hair_side_R', draw: () => h.hairSide(-1) }, { id: 'hair_side_L', draw: () => h.hairSide(1) },
  { id: 'hair_bangs', draw: h.hairBangs }, { id: 'ahoge', draw: h.ahoge }, { id: 'hairpin', draw: h.hairpin },
];
