// 由模擬狀態選動作（純函式，不依賴 three）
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
  if (extra.clip) return { clip: extra.clip, loop: true };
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
