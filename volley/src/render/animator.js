// 角色動畫：移動混合、排球動作、手臂 IK、頭髮彈簧。只讀模擬狀態，不改它。
import * as THREE from 'three';

const LOOPS = ['idle', 'run', 'sprint', 'back', 'left', 'right'];
const HIT_CLIP = { receive: 'receive', set: 'set', spike: 'spike', serve: 'serve', block: 'block' };
const HIT_LEN = { receive: 0.55, set: 0.55, spike: 0.55, serve: 0.75, block: 0.35 };

/** 依地面速度（公尺/秒，角色自己的座標）算出各移動動作的權重。總和為 1 */
export function locomotionWeights(forward, right) {
  const sp = Math.hypot(forward, right);
  const w = { idle: 0, run: 0, sprint: 0, back: 0, left: 0, right: 0 };
  const move = Math.min(1, sp / 1.6);
  w.idle = 1 - move;
  if (sp < 1e-4) return w;
  const f = forward / sp, r = right / sp;
  const af = Math.abs(f), ar = Math.abs(r);
  const sum = af + ar;
  const fast = Math.min(1, Math.max(0, (sp - 4.8) / 1.6));
  if (f > 0) { w.run = move * (af / sum) * (1 - fast); w.sprint = move * (af / sum) * fast; } else w.back = move * (af / sum);
  if (r > 0) w.right = move * (ar / sum); else w.left = move * (ar / sum);
  return w;
}

/** 由模擬狀態決定現在該播哪個全身動作；null＝只有移動動作 */
export function chooseAction(p, time, extra = {}) {
  if (p.state === 'dive') return { clip: 'dive', at: p.stateTime };
  if (p.state === 'down') return p.knocked ? { clip: 'knocked', at: p.stateTime } : { clip: 'dive', at: 0.45 + p.stateTime };
  const since = p.hitTime >= 0 ? time - p.hitTime : Infinity;
  if (p.hitKind && since < HIT_LEN[p.hitKind]) return { clip: HIT_CLIP[p.hitKind], at: since };
  if (extra.serving) return p.serveCharge > 0 ? { clip: 'serve_charge', at: p.serveCharge } : { clip: 'serve_hold', loop: true };
  if (!p.onGround) {
    if (extra.blocking) return { clip: 'block', at: p.stateTime };
    if (extra.attacking) return { clip: 'spike_hold', at: p.stateTime };
    return { clip: 'air', at: p.stateTime };
  }
  if (extra.mood === 'cheer') return { clip: 'cheer', loop: true };
  if (extra.mood === 'sad') return { clip: 'sad', loop: true };
  if (extra.anticipate === 'receive') return { clip: 'receive_hold', loop: true };
  if (extra.anticipate === 'set') return { clip: 'set_hold', loop: true };
  if (extra.ready && Math.hypot(p.vel.x, p.vel.z) < 0.6) return { clip: 'ready', loop: true };
  return null;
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

export function createAnimator(root, bones, clips, seed = 0) {
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const c of clips) {
    const a = mixer.clipAction(c);
    a.enabled = true;
    a.setEffectiveWeight(0);
    a.play();
    actions[c.name] = a;
  }
  actions.idle.time = (seed * 1.7) % actions.idle.getClip().duration;
  const weight = Object.fromEntries(clips.map((c) => [c.name, 0]));
  weight.idle = 1;
  let yaw = null;

  // 尾巴鏈：每節記住上一幀的世界位置，做彈簧
  const tails = [];
  const _tip = new THREE.Vector3();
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
      const goal = _tip.copy(t.axis).applyQuaternion(_m).multiplyScalar(t.len).add(_a);
      if (!t.cur || t.cur.distanceTo(goal) > 1.5) { t.cur = goal.clone(); t.prev = goal.clone(); }
      const vel = t.cur.clone().sub(t.prev).multiplyScalar(0.86);
      t.prev.copy(t.cur);
      t.cur.add(vel).lerp(goal, Math.min(1, t.stiff * step));
      t.cur.y -= 0.0022 * step;
      t.cur.sub(_a).normalize().multiplyScalar(t.len).add(_a);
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

  return {
    mixer, addTail,
    get yaw() { return yaw; },
    /** @param dt 已含慢動作的影格時間 */
    update(p, dt, time, extra) {
      const act = chooseAction(p, time, extra);
      // 面向：魚躍與衝刺看移動方向，其餘看球（至少大致面向網）
      const sp = Math.hypot(p.vel.x, p.vel.z);
      let want = p.facing;
      const net = p.team === 0 ? 0 : Math.PI;
      if (p.state !== 'dive' && p.state !== 'down' && (sp < 5.3 || act)) {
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
      yaw += dy * (1 - Math.exp(-dt * (p.state === 'dive' ? 30 : 11)));
      root.rotation.y = Math.PI / 2 - yaw; // 模型面向 +Z

      // 目標權重
      const fwd = p.vel.x * Math.cos(yaw) + p.vel.z * Math.sin(yaw);
      const rgt = -p.vel.x * Math.sin(yaw) + p.vel.z * Math.cos(yaw);
      const loco = act ? null : locomotionWeights(fwd, rgt);
      const fast = act && !act.loop ? 26 : 11;
      const k = 1 - Math.exp(-dt * fast);
      let sum = 0;
      for (const n in weight) {
        const target = act ? (n === act.clip ? 1 : 0) : loco[n] ?? 0;
        weight[n] += (target - weight[n]) * k;
        if (weight[n] < 0.002) weight[n] = 0;
        sum += weight[n];
      }
      for (const n in weight) {
        actions[n].setEffectiveWeight(sum > 0 ? weight[n] / sum : n === 'idle' ? 1 : 0);
      }
      // 腳步速度跟著移動速度
      const rate = THREE.MathUtils.clamp(sp / 4.2, 0.7, 1.35);
      for (const n of ['run', 'back', 'left', 'right']) actions[n].timeScale = rate;
      actions.sprint.timeScale = THREE.MathUtils.clamp(sp / 6.5, 0.8, 1.2);
      // 單次動作：時間直接由模擬決定，慢動作與暫停都會跟著
      for (const n in actions) if (!LOOPS.includes(n) && !(act?.loop && act.clip === n)) actions[n].timeScale = 0;
      if (act?.loop) actions[act.clip].timeScale = 1;
      else if (act) actions[act.clip].time = Math.min(act.at, actions[act.clip].getClip().duration - 1e-3);
      mixer.update(dt);
      root.updateMatrixWorld(true);

      // 擊球瞬間：手對準球
      const since = p.hitTime >= 0 ? time - p.hitTime : 9;
      if (extra.contact && since < 0.2 && p.state !== 'down') {
        const w = Math.min(1, 1.25 * (1 - since / 0.2));
        const both = p.hitKind !== 'spike' && p.hitKind !== 'serve';
        for (const side of both ? ['Left', 'Right'] : ['Right']) {
          const off = both ? (side === 'Left' ? 1 : -1) * 0.07 : 0;
          const goal = _tip.set(extra.contact.x + Math.sin(yaw) * off, extra.contact.y - (p.hitKind === 'receive' ? 0.1 : 0), extra.contact.z - Math.cos(yaw) * off).clone();
          for (let i = 0; i < 3; i++) {
            aimBone(bones[`${side}ForeArm`], bones[`${side}Hand`], goal, w * 0.6);
            aimBone(bones[`${side}Arm`], bones[`${side}Hand`], goal, w * 0.8);
          }
        }
      }
      // 頭看向球
      if (extra.lookAt && p.state !== 'down' && p.state !== 'dive') {
        const h = bones.Head;
        h.getWorldPosition(_a);
        const want2 = Math.atan2(extra.lookAt.z - _a.z, extra.lookAt.x - _a.x) - yaw;
        const y = THREE.MathUtils.clamp(Math.atan2(Math.sin(want2), Math.cos(want2)), -0.8, 0.8);
        const pit = THREE.MathUtils.clamp(Math.atan2(extra.lookAt.y - _a.y, Math.hypot(extra.lookAt.x - _a.x, extra.lookAt.z - _a.z)), -0.35, 0.6);
        // 左右轉繞世界 Y；上下看繞角色右側的軸
        _q.setFromAxisAngle(_v.set(0, 1, 0), -y * 0.6);
        _q2.setFromAxisAngle(_v.set(-Math.sin(yaw), 0, Math.cos(yaw)), pit * 0.55);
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
