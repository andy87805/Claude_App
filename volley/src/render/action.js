// 由模擬狀態選動作（純函式，不依賴 three）
const HIT_CLIP = { receive: 'receive', set: 'set', spike: 'spike', serve: 'serve', block: 'block', toss: 'serve_charge' };
const HIT_LEN = { receive: 0.55, set: 0.55, spike: 0.55, serve: 0.75, block: 0.35, toss: 0.45 };

/** 倒地的時間長短不一：短的加快起身，長的多躺一會兒。回傳動作剪輯在「落地之後」的時間 */
const GET_UP = 0.9, LIE = 0.2;
export function floorTime(t, total) {
  if (total <= GET_UP) return t * (GET_UP / total);
  return t < LIE ? t : Math.max(LIE, t - (total - GET_UP));
}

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
  if (p.roll && (p.state === 'dive' || p.state === 'down')) return { clip: 'ready', loop: true }; // 翻滾：縮著身體，轉的那一圈由 animator 加上
  if (p.state === 'dive') return { clip: 'dive', at: Math.min(p.stateTime, 0.45) }; // 之後趴著滑到停
  if (p.state === 'down') {
    const at = floorTime(p.stateTime, p.downTime ?? GET_UP);
    return p.knocked ? { clip: 'knocked', at } : { clip: 'dive', at: 0.45 + at };
  }
  const since = p.hitTime >= 0 ? time - p.hitTime : Infinity;
  if (p.hitKind && since < HIT_LEN[p.hitKind]) return { clip: HIT_CLIP[p.hitKind], at: p.hitKind === 'toss' ? 0.55 + since : since };
  if (extra.serving) return p.serveCharge > 0 ? { clip: 'serve_charge', at: p.serveCharge } : { clip: 'serve_hold', loop: true };
  if (!p.onGround) {
    if (p.blockTime >= 0 || extra.blocking) return { clip: 'block', at: p.stateTime };
    if (p.charging || extra.attacking) return { clip: 'spike_hold', at: p.stateTime };
    return { clip: 'air', at: p.stateTime };
  }
  if (p.jumpHold > 0 && Math.hypot(p.vel.x, p.vel.z) < 0.6) return { clip: 'ready', loop: true }; // 蓄力時壓低身體
  if (extra.mood === 'cheer') return { clip: 'cheer', loop: true };
  if (extra.mood === 'sad') return { clip: 'sad', loop: true };
  if (extra.anticipate === 'receive') return { clip: 'receive_hold', loop: true };
  if (extra.anticipate === 'set') return { clip: 'set_hold', loop: true };
  if (extra.ready && Math.hypot(p.vel.x, p.vel.z) < 0.6) return { clip: 'ready', loop: true };
  return null;
}
