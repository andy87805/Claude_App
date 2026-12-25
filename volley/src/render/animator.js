// 角色動畫：移動混合、排球動作、手臂 IK、頭髮彈簧。只讀模擬狀態，不改它。
import * as THREE from 'three';
import { locomotionWeights, chooseAction, stride, lookAngles, legsFree } from './action.js';
import { ROLL_TIME } from '../sim/constants.js';

const STEPS = ['run', 'sprint', 'back', 'left', 'right'];
const LOOPS = ['idle', ...STEPS];
const LOWER = /^(Hips|(Left|Right)(UpLeg|Leg|Foot|ToeBase))\./; // 腿的動作可以和上半身分開播

const halves = new WeakMap();
/** 把動作拆成上半身與下半身（大家共用） */
function split(clip) {
  if (!halves.has(clip)) halves.set(clip, [false, true].map((low) => new THREE.AnimationClip(`${clip.name}:${low ? 'low' : 'up'}`, clip.duration, clip.tracks.filter((t) => LOWER.test(t.name) === low))));
  return halves.get(clip);
}

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Quaternion();

// 讓 joint→tip 的方向轉向 target（世界座標），k 為強度
function aimBone(joint, tip, target, k) {
  joint.getWorldPosition(_a);
  tip.getWorldPosition(_b).sub(_a).normalize();
  _v.copy(target).sub(_a).normalize();
  _q.setFromUnitVectors(_b, _v);
  _q2.identity().slerp(_q, k);
  joint.parent.getWorldQuaternion(_m);
  // 世界旋轉 q2 換到父座標：p⁻¹ q2 p
  joint.quaternion.premultiply(_m.clone().invert().multiply(_q2).multiply(_m));
  joint.updateMatrixWorld(true);
}

/** @param girth 身體的粗細，用來推開頭髮；1 為一般球員 */
export function createAnimator(root, bones, clips, seed = 0, girth = 1) {
  const mixer = new THREE.AnimationMixer(root);
  // 每個動作都有 [上半身, 下半身]，各有各的權重
  const actions = {};
  for (const c of clips) {
    actions[c.name] = split(c).map((half) => {
      const a = mixer.clipAction(half);
      a.enabled = true;
      a.setEffectiveWeight(0);
      a.play();
      return a;
    });
  }
  const each = (n, fn) => actions[n].forEach(fn);
  const length = (n) => actions[n][0].getClip().duration;
  each('idle', (a) => { a.time = (seed * 1.7) % length('idle'); });
  const weights = [0, 1].map(() => ({ ...Object.fromEntries(clips.map((c) => [c.name, 0])), idle: 1 }));
  let yaw = null, moving = false, phase = (seed * 0.37) % 1;
  const head = { yaw: 0, pitch: 0, behind: false };
  // 混合器只在姿勢有變時才寫骨頭。手對準球、頭看球、翻滾這些是疊加上去的，
  // 每格都要先還原，不然姿勢不動的時候會一格一格累加，頭就自己轉起來
  const posed = Object.values(bones).filter((b) => !b.name.startsWith('Tail')).map((bone) => ({ bone, q: bone.quaternion.clone() }));
  let scale = 1; // 角色被縮小時，速度與長度的門檻要跟著換算

  // 尾巴鏈：每節記住上一幀的世界位置，做彈簧
  const tails = [];
  const _tip = new THREE.Vector3();
  const colliders = [{ bone: 'Neck', up: 0.03, r: 0.115 }, { bone: 'Neck', up: -0.1, r: 0.16 }, { bone: 'Spine2', up: 0, r: 0.17 }];
  function addTail(name) {
    const chain = [];
    for (let i = 0; bones[`Tail${name}${i}`]; i++) chain.push(bones[`Tail${name}${i}`]);
    for (let i = 0; i < chain.length; i++) {
      const next = chain[i + 1];
      const len = next ? next.position.length() : chain[i].position.length();
      const axis = (next ? next.position.clone() : new THREE.Vector3(0, -1, 0).multiplyScalar(len)).normalize();
      tails.push({ bone: chain[i], rest: chain[i].quaternion.clone(), axis, len, cur: null, prev: null, stiff: 0.16 - i * 0.03 });
    }
  }
  function swingTails(dt) {
    if (dt <= 0) return;
    const step = Math.min(dt, 1 / 30) * 60;
    for (const t of tails) {
      t.bone.quaternion.copy(t.rest);
      t.bone.updateMatrixWorld(true);
      t.bone.getWorldPosition(_a);
      t.bone.getWorldQuaternion(_m);
      const len = t.len * scale;
      const goal = _tip.copy(t.axis).applyQuaternion(_m).multiplyScalar(len).add(_a);
      if (!t.cur || t.cur.distanceTo(goal) > 1.5 * scale) { t.cur = goal.clone(); t.prev = goal.clone(); }
      const vel = t.cur.clone().sub(t.prev).multiplyScalar(0.86);
      t.prev.copy(t.cur);
      t.cur.add(vel).lerp(goal, Math.min(1, t.stiff * step));
      t.cur.y -= 0.0022 * step * scale;
      for (const c of colliders) { // 不要穿過脖子、頭和背
        bones[c.bone].getWorldPosition(_b);
        _b.y += c.up * scale;
        _v.copy(t.cur).sub(_b);
        const d = _v.length(), r = c.r * girth * scale;
        if (d < r && d > 1e-5) t.cur.addScaledVector(_v, (r - d) / d);
      }
      t.cur.sub(_a).normalize().multiplyScalar(len).add(_a);
      aimTail(t, goal);
    }
  }
  function aimTail(t, goal) {
    _b.copy(goal).sub(_a).normalize();
    _v.copy(t.cur).sub(_a).normalize();
    _q.setFromUnitVectors(_b, _v);
    t.bone.parent.getWorldQuaternion(_m);
    t.bone.quaternion.premultiply(_m.clone().invert().multiply(_q).multiply(_m));
    t.bone.updateMatrixWorld(true);
  }

  // 翻滾時縮成一團：往前彎的角度（弧度）；身體各處離骨頭多厚，用來貼著地面
  const CURL = { Spine: 0.42, Spine1: 0.42, Spine2: 0.35, Neck: 0.45, Head: 0.4, LeftUpLeg: -1.1, RightUpLeg: -1.25, LeftLeg: 1.15, RightLeg: 1.3, LeftArm: 0.5, RightArm: 0.35 };
  const THICK = { Head: 0.13, Neck: 0.09, Spine2: 0.13, Spine: 0.12, Hips: 0.14, LeftLeg: 0.07, RightLeg: 0.07, LeftFoot: 0.07, RightFoot: 0.07, LeftHand: 0.04, RightHand: 0.04 };
  function tuck(p, k) {
    const axis = _tip.set(Math.sin(yaw), 0, -Math.cos(yaw)); // 角色左側：繞它轉正的角度是往前彎
    for (const n in CURL) {
      const b = bones[n];
      _q.setFromAxisAngle(axis, CURL[n] * k);
      b.parent.getWorldQuaternion(_m);
      b.quaternion.premultiply(_m.clone().invert().multiply(_q).multiply(_m));
      b.updateMatrixWorld(true);
    }
    let low = Infinity;
    for (const n in THICK) low = Math.min(low, bones[n].getWorldPosition(_a).y - THICK[n] * scale);
    bones.Hips.getWorldPosition(_a);
    root.position.x += (p.pos.x - _a.x) * k; root.position.z += (p.pos.z - _a.z) * k;
    root.position.y += p.pos.y - low;
    root.updateMatrixWorld(true);
  }

  return {
    mixer, addTail,
    get yaw() { return yaw; },
    set scale(k) { scale = k; for (const t of tails) t.cur = null; },
    /** @param dt 已含慢動作的影格時間 */
    update(p, dt, time, extra) {
      const act = chooseAction(p, time, extra);
      // 面向：魚躍與衝刺看移動方向，其餘看球（至少大致面向網）
      const sp = Math.hypot(p.vel.x, p.vel.z) / scale; // 換算成真人尺寸的速度
      let want = p.facing;
      const net = p.team === 0 ? 0 : Math.PI;
      moving = p.onGround && sp > (moving ? 0.9 : 1.6);
      if (p.state !== 'dive' && p.state !== 'down' && (!moving || act)) { // 跑步時看著跑的方向；站著或做動作時看球
        want = net;
        if (extra.lookAt) {
          let d = Math.atan2(extra.lookAt.z - p.pos.z, extra.lookAt.x - p.pos.x) - net;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          want = net + THREE.MathUtils.clamp(d, -1.15, 1.15) * (act && !act.loop ? 0.5 : 0.85);
        }
      }
      if (extra.yaw !== undefined) want = extra.yaw;
      if (yaw === null) yaw = want;
      const dy = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw));
      const most = dt * (p.state === 'dive' ? 40 : moving ? 11 : 7); // 轉身有最快速度，回頭才看得到轉的過程
      yaw += THREE.MathUtils.clamp(dy * (1 - Math.exp(-dt * (p.state === 'dive' ? 30 : 14))), -most, most);
      root.rotation.set(0, Math.PI / 2 - yaw, 0, 'YXZ'); // 模型面向 +Z
      const rolled = p.roll ? Math.min(1, (p.stateTime + (p.state === 'down' ? ROLL_TIME : 0)) / (ROLL_TIME + 0.12)) : 1;
      root.rotation.x = rolled < 1 ? rolled * Math.PI * 2 : 0; // 翻滾：往前轉一圈

      // 目標權重
      const fwd = (p.vel.x * Math.cos(yaw) + p.vel.z * Math.sin(yaw)) / scale;
      const rgt = (-p.vel.x * Math.sin(yaw) + p.vel.z * Math.cos(yaw)) / scale;
      const loco = locomotionWeights(fwd, rgt), run = !act || (moving && legsFree(act)); // 邊跑邊接球：手做動作，腳照樣跑
      const fast = act && !act.loop ? 26 : 11;
      const k = 1 - Math.exp(-dt * fast);
      weights.forEach((weight, half) => {
        const free = half ? run : !act;
        let sum = 0;
        for (const n in weight) {
          const target = free ? loco[n] ?? 0 : n === act.clip ? 1 : 0;
          weight[n] += (target - weight[n]) * k;
          if (weight[n] < 0.002) weight[n] = 0;
          sum += weight[n];
        }
        for (const n in weight) actions[n][half].setEffectiveWeight(sum > 0 ? weight[n] / sum : n === 'idle' ? 1 : 0);
      });
      // 腳步：每一步的長度是動作本身的步幅，步頻跟著速度，腳才不會在地上滑；各方向的步伐踩在同一拍上
      phase = (phase + dt * stride(loco, sp)) % 1;
      for (const n of STEPS) each(n, (a) => { a.timeScale = 0; a.time = phase * length(n); });
      // 單次動作：時間直接由模擬決定，慢動作與暫停都會跟著
      for (const n in actions) if (!LOOPS.includes(n)) each(n, (a) => { a.timeScale = act?.loop && act.clip === n ? 1 : 0; });
      if (act && !act.loop) each(act.clip, (a) => { a.time = THREE.MathUtils.clamp(act.at, 0, length(act.clip) - 1e-3); });
      for (const b of posed) b.bone.quaternion.copy(b.q);
      mixer.update(dt);
      for (const b of posed) b.q.copy(b.bone.quaternion);
      root.updateMatrixWorld(true);
      if (rolled < 1) tuck(p, Math.min(1, rolled / 0.22, (1 - rolled) / 0.25));

      // 擊球瞬間：手對準球
      const since = p.hitTime >= 0 ? time - p.hitTime : 9;
      if (extra.contact && since < 0.2 && p.state !== 'down') {
        const w = Math.min(1, 1.25 * (1 - since / 0.2));
        const both = p.hitKind !== 'spike' && p.hitKind !== 'serve';
        for (const side of both ? ['Left', 'Right'] : ['Right']) {
          const off = both ? (side === 'Left' ? 1 : -1) * 0.09 : 0;
          const goal = _tip.set(extra.contact.x + Math.sin(yaw) * off, extra.contact.y - (p.hitKind === 'receive' ? 0.14 : 0), extra.contact.z - Math.cos(yaw) * off).clone();
          for (let i = 0; i < 3; i++) {
            aimBone(bones[`${side}ForeArm`], bones[`${side}Hand`], goal, w * 0.6);
            aimBone(bones[`${side}Arm`], bones[`${side}Hand`], goal, w * 0.8);
          }
        }
      }
      // 頭看向球：慢慢轉過去；球在背後就看前面
      const h = bones.Head, upright = p.state !== 'down' && p.state !== 'dive';
      h.getWorldPosition(_a);
      const goal = extra.lookAt && upright ? lookAngles(extra.lookAt, _a, yaw, head.behind) : { yaw: 0, pitch: 0, behind: head.behind };
      const turn = 1 - Math.exp(-dt * 9);
      head.behind = goal.behind;
      head.yaw += (goal.yaw - head.yaw) * turn; head.pitch += (goal.pitch - head.pitch) * turn;
      if (upright) {
        // 左右轉繞世界 Y；上下看繞角色右側的軸
        _q.setFromAxisAngle(_v.set(0, 1, 0), -head.yaw);
        _q2.setFromAxisAngle(_v.set(-Math.sin(yaw), 0, Math.cos(yaw)), head.pitch);
        _q.multiply(_q2);
        h.parent.getWorldQuaternion(_m);
        h.quaternion.premultiply(_m.clone().invert().multiply(_q).multiply(_m));
        h.updateMatrixWorld(true);
      }
      swingTails(dt);
    },
    dispose() { mixer.stopAllAction(); mixer.uncacheRoot(root); },
  };
}
