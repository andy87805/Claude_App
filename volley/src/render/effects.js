// 比賽標記（落點、可觸範圍、準星、腳下圈與體力、發球區、拋球預覽）與擊球特效（軌跡、衝擊波、速度線、灰塵）
import * as THREE from 'three';
import { abs, atan, float, max, mix, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4, attribute, length } from 'three/tsl';
import { predictLanding, stepBall, createBall } from '../sim/ball.js';
import { bodyDistance, inServeZone, tossVelocity } from '../sim/hit.js';
import { REACH, SERVE_ZONE, COURT_HALF_LEN, COURT_HALF_WID, STAMINA_MAX, FIXED_DT } from '../sim/constants.js';
import { TEAM_STYLE } from '../data/roster.js';
import { aimZone, ZONE_COLOR } from './aim-zone.js';

function tex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const ringTexture = () => tex(256, (g) => {
  // 白色底環＋彩色虛線：木地板與青綠場外都看得清楚
  g.strokeStyle = '#ffffff'; g.lineWidth = 30;
  g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = '#ff2f55'; g.lineWidth = 17; g.setLineDash([42, 12.45]);
  g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2); g.stroke();
  g.setLineDash([]);
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(128, 128, 20, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ff2f55'; g.beginPath(); g.arc(128, 128, 13, 0, Math.PI * 2); g.fill();
});

const aimTexture = () => tex(256, (g) => {
  for (const [c, w] of [['rgba(20,24,50,0.75)', 26], ['#ffffff', 14]]) {
    g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round';
    g.beginPath(); g.arc(128, 128, 70, 0, Math.PI * 2); g.stroke();
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      g.beginPath(); g.moveTo(128 + Math.cos(a) * 52, 128 + Math.sin(a) * 52); g.lineTo(128 + Math.cos(a) * 108, 128 + Math.sin(a) * 108); g.stroke();
    }
  }
});

function disc(map, size, y) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
  m.position.y = y;
  m.renderOrder = 3;
  m.visible = false;
  return m;
}

/** 從中央往外放射、只有邊緣看得到的線 */
function speedLines(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d'), R = Math.hypot(w, h), cx = w / 2, cy = h * 0.46;
  for (let deg = 0; deg < 360; deg += 9) for (const [a, half, alpha] of [[2.55, 0.3, 0.85], [5.6, 0.2, 0.56]]) {
    const at = (d) => [cx + Math.cos((d * Math.PI) / 180) * R, cy + Math.sin((d * Math.PI) / 180) * R];
    g.fillStyle = `rgba(255,255,255,${alpha})`;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(...at(deg + a - half)); g.lineTo(...at(deg + a + half)); g.fill();
  }
  const mask = g.createRadialGradient(0, 0, 0.58, 0, 0, 1);
  mask.addColorStop(0, '#0000'); mask.addColorStop(1, '#000');
  g.globalCompositeOperation = 'destination-in';
  g.translate(cx, cy); g.scale(w / 2, cy);
  g.fillStyle = mask; g.fillRect(-2, -2, 4, 4);
  return c;
}

/** 平貼地面、用著色器畫的標記 */
function floorMark(w, h, y, node) {
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  mat.colorNode = node;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), mat);
  m.position.y = y;
  m.renderOrder = 3;
  m.visible = false;
  return m;
}
/** 半徑 r 附近、寬 w 的圓環（uv 中心到邊緣為 1） */
const ringAt = (d, r, w) => smoothstep(r - w, r - w * 0.6, d).mul(float(1).sub(smoothstep(r + w * 0.6, r + w, d)));

export function createEffects(scene, overlay, quality) {
  const ring = disc(ringTexture(), 1.5, 0.014);
  const aim = disc(aimTexture(), 0.8, 0.018);

  // 落點上方的光柱與箭頭
  const beamMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  beamMat.colorNode = vec4(vec3(1, 0.45, 0.55).mul(float(1).sub(uv().y).pow(1.5)).mul(0.4), 1);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 28, 1, true).translate(0, 0.75, 0), beamMat);
  beam.renderOrder = 5; beam.visible = false;
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#ff4d6d', toneMapped: false }));
  arrow.visible = false;

  // 腳下：藍圈＋朝向三角＋外圍的體力弧
  const stamina = uniform(1), tired = uniform(0);
  const p2 = uv().sub(0.5).mul(2), d2 = length(p2);
  const angle = atan(p2.x, p2.y).div(Math.PI * 2).add(0.5);
  const inner = ringAt(d2, 0.62, 0.06), outer = ringAt(d2, 0.86, 0.075);
  const tri = step(abs(p2.x), float(0.98).sub(p2.y).mul(0.75)).mul(step(0.74, p2.y)).mul(step(p2.y, 0.98));
  const gauge = outer.mul(step(angle, stamina)), rest = outer.mul(0.35);
  const footCol = mix(mix(vec3(0.03, 0.05, 0.1), mix(vec3(0.3, 1, 0.42), vec3(1, 0.32, 0.2), tired), gauge), vec3(0.22, 0.62, 1), inner);
  const foot = floorMark(1.15, 1.15, 0.012, vec4(footCol, max(inner, max(gauge, rest))));
  const facing = floorMark(1.0, 1.0, 0.016, vec4(vec3(0.6, 0.85, 1), tri));

  // 球的正下方：隨高度變大的黃圈
  const under = floorMark(1, 1, 0.013, vec4(vec3(1, 0.82, 0.2), ringAt(d2, 0.85, 0.1).mul(0.85)));

  // 球在可觸範圍附近：套在球上的準星圈，越近越小
  const near = uniform(0);
  const reticleMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
  reticleMat.colorNode = vec4(mix(vec3(1, 1, 1), vec3(0.45, 1, 0.6), near), ringAt(d2, 0.88, 0.07).mul(step(0.16, abs(abs(p2.x).sub(abs(p2.y))))).mul(0.9));
  const reticle = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), reticleMat);
  reticle.renderOrder = 7; reticle.visible = false;

  // 發球區：綠框，站到外面變紅
  const zoneBad = uniform(0);
  const half = vec2(COURT_HALF_WID, SERVE_ZONE / 2), radius = 0.45;
  const q = abs(uv().sub(0.5).mul(vec2(COURT_HALF_WID * 2, SERVE_ZONE))).sub(half.sub(radius + 0.06));
  const edge = length(max(q, 0)).sub(radius);
  const line = float(1).sub(smoothstep(0.03, 0.055, abs(edge))), fill = float(1).sub(smoothstep(-0.02, 0, edge)).mul(0.1);
  const zone = floorMark(COURT_HALF_WID * 2, SERVE_ZONE, 0.011, vec4(mix(vec3(0.25, 1, 0.45), vec3(1, 0.25, 0.22), zoneBad), max(line, fill)));
  zone.rotation.y = Math.PI / 2;

  // 拋球預覽：虛線軌跡
  const DOTS = 26;
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), DOTS);
  dots.frustumCulled = false; dots.visible = false;
  const _dot = new THREE.Matrix4();
  scene.add(ring, aim, beam, arrow, foot, facing, under, reticle, zone, dots);

  /** 蓄力拋球時畫出球會走的路。@returns 落點 */
  function previewToss(ball, target, charge) {
    const b = createBall(ball);
    b.vel = tossVelocity(ball, target, charge);
    let n = 0, land = null;
    for (let i = 1; !land && i < 400; i++) {
      land = stepBall(b, FIXED_DT).landed;
      if (i % 5 === 0 && n < DOTS) dots.setMatrixAt(n++, _dot.makeTranslation(b.pos.x, b.pos.y, b.pos.z));
    }
    dots.count = n;
    dots.instanceMatrix.needsUpdate = true;
    return land;
  }

  // ── 球的軌跡：面向鏡頭的緞帶 ──
  const N = quality.trail;
  const hist = [];
  const tPos = new Float32Array(N * 6), tA = new Float32Array(N * 2);
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  tGeo.setAttribute('alpha', new THREE.BufferAttribute(tA, 1));
  const idx = [];
  for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  tGeo.setIndex(idx);
  const trailColor = uniform(new THREE.Color('#ffffff'));
  const trailMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  trailMat.colorNode = vec4(trailColor.mul(attribute('alpha', 'float')), 1);
  const trail = new THREE.Mesh(tGeo, trailMat);
  trail.frustumCulled = false;
  trail.renderOrder = 4;
  scene.add(trail);
  const _d = new THREE.Vector3(), _c = new THREE.Vector3(), _s = new THREE.Vector3();
  function updateTrail(ball, camera, dt) {
    if (dt > 0) {
      const far = hist.length && Math.hypot(hist[0].x - ball.x, hist[0].y - ball.y, hist[0].z - ball.z) > 3;
      if (far) hist.length = 0; // 重新發球時球瞬移，不要拉出一條線
      hist.unshift({ x: ball.x, y: ball.y, z: ball.z });
      if (hist.length > N) hist.length = N;
    }
    const sp = hist.length > 3 ? Math.hypot(hist[0].x - hist[3].x, hist[0].y - hist[3].y, hist[0].z - hist[3].z) / 3 : 0;
    const power = Math.min(1, Math.max(0, (sp - 0.1) / 0.28));
    for (let i = 0; i < N; i++) {
      const p = hist[Math.min(i, hist.length - 1)] ?? ball, q = hist[Math.min(i + 1, hist.length - 1)] ?? ball;
      _d.set(p.x - q.x, p.y - q.y, p.z - q.z);
      _c.set(camera.position.x - p.x, camera.position.y - p.y, camera.position.z - p.z);
      _s.crossVectors(_d, _c);
      if (_s.lengthSq() < 1e-9) _s.set(0, 1, 0);
      const w = 0.16 * (1 - i / N) * (0.55 + 0.45 * power);
      _s.normalize().multiplyScalar(w);
      tPos.set([p.x + _s.x, p.y + _s.y, p.z + _s.z, p.x - _s.x, p.y - _s.y, p.z - _s.z], i * 6);
      tA[i * 2] = tA[i * 2 + 1] = (1 - i / N) ** 1.6 * (0.12 + 0.75 * power) * (i < hist.length ? 1 : 0);
    }
    tGeo.attributes.position.needsUpdate = true;
    tGeo.attributes.alpha.needsUpdate = true;
  }

  // ── 衝擊環與放射線（重複使用固定數量的物件，比賽中不新增）──
  const burstTex = tex(256, (g) => {
    g.translate(128, 128);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2, l = 74 + ((i * 37) % 50);
      g.fillStyle = `rgba(255,255,255,${0.6 + ((i * 13) % 4) / 10})`;
      g.beginPath(); g.moveTo(Math.cos(a - 0.05) * 34, Math.sin(a - 0.05) * 34); g.lineTo(Math.cos(a) * l, Math.sin(a) * l); g.lineTo(Math.cos(a + 0.05) * 34, Math.sin(a + 0.05) * 34); g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, 40, 0, Math.PI * 2); g.stroke();
  });
  const quad = new THREE.PlaneGeometry(1, 1), floorQuad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const bursts = Array.from({ length: 4 }, () => {
    const op = uniform(0), col = uniform(new THREE.Color('#fff'));
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
    mat.colorNode = vec4(texture(burstTex).rgb.mul(texture(burstTex).a).mul(col).mul(op), 1);
    const m = new THREE.Mesh(quad, mat);
    m.visible = false; m.renderOrder = 6;
    scene.add(m);
    return { m, op, col, age: 9, life: 0.3, size: 1 };
  });
  let nextBurst = 0;
  function burst(pos, size, color, life = 0.28) {
    const b = bursts[nextBurst++ % bursts.length];
    b.m.position.set(pos.x, pos.y, pos.z);
    b.col.value.set(color); b.age = 0; b.life = life; b.size = size;
  }

  // ── 地面灰塵環 ──
  const dusts = Array.from({ length: 5 }, () => {
    const op = uniform(0);
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const r = uv().sub(0.5).length().mul(2);
    mat.colorNode = vec4(vec3(1, 0.96, 0.88), smoothstep(0.55, 0.82, r).mul(float(1).sub(smoothstep(0.86, 1, r))).mul(op));
    const m = new THREE.Mesh(floorQuad, mat);
    m.position.y = 0.02; m.visible = false; m.renderOrder = 3;
    scene.add(m);
    return { m, op, age: 9, size: 1 };
  });
  let nextDust = 0;
  function dust(x, z, size) {
    const d = dusts[nextDust++ % dusts.length];
    d.m.position.x = x; d.m.position.z = z; d.age = 0; d.size = size;
  }

  // 全螢幕速度線（2D）。先畫在小畫布上：用 CSS 漸層的話，第一次出現要停 80 毫秒現場畫滿整個螢幕
  const lines = speedLines(960, 540);
  lines.className = 'fx-lines';
  overlay.appendChild(lines);

  const fx = {
    ring,
    lineAge: 9,
    dust, burst,
    onEvent(e, m) {
      const p = m.players.find((q0) => q0.id === e.playerId);
      if (e.type === 'knockdown' || e.type === 'concussed') { dust(p.pos.x, p.pos.z, 1); return; }
      if (e.type !== 'hit') return;
      const b = m.ball.pos, power = e.power ?? 0;
      // 定格的那一下有大的白色衝擊波，其餘只是小小的
      burst(b, m.hitStop > 0 ? 2.2 + power * 1.4 : 0.7 + power, power >= 0.75 ? '#9fe3ff' : '#ffffff', m.hitStop > 0 ? 0.36 : 0.2);
      trailColor.value.set(TEAM_STYLE[p.team].jersey).lerp(new THREE.Color('#ffffff'), 0.3);
      if (power >= 0.6) fx.lineAge = 0;
    },
    /**
     * @param realDt 影格時間
     * @param human {p 模擬裡的球員, pos 插值後的位置, aim} 或 null
     */
    update(m, realDt, human, ball, camera, moving = true) {
      updateTrail(ball, camera, moving ? realDt : 0);
      const holding = !!human && m.phase === 'serving' && m.serverId === human.p.id;
      const flying = m.phase === 'rally' || m.phase === 'toss';
      dots.visible = holding && human.p.serveCharge > 0;
      const land = flying ? predictLanding(m.ball) : dots.visible ? previewToss(ball, human.aim, human.p.serveCharge) : null;
      ring.visible = beam.visible = arrow.visible = !!land;
      if (land) {
        for (const o of [ring, beam, arrow]) { o.position.x = land.x; o.position.z = land.z; }
        const k = 0.5 + Math.min(0.7, Math.max(0, ball.y) * 0.12);
        ring.scale.set(k, 1, k);
        ring.rotation.y += realDt * 1.5;
        arrow.position.y = 0.5 + Math.abs(Math.sin(m.time * 4)) * 0.18;
        arrow.rotation.y += realDt * 3;
      }
      under.visible = flying;
      if (flying) {
        under.position.x = ball.x; under.position.z = ball.z;
        under.scale.setScalar(0.45 + Math.max(0, ball.y) * 0.16);
      }
      foot.visible = facing.visible = !!human;
      aim.visible = !!human?.aim;
      zone.visible = !!human && (m.phase === 'serving' || m.phase === 'pre-serve') && m.serverId === human.p.id;
      reticle.visible = false;
      if (human) {
        const { p, pos } = human;
        foot.position.x = facing.position.x = pos.x; foot.position.z = facing.position.z = pos.z;
        facing.rotation.y = -p.facing - Math.PI / 2; // 貼圖的上方（−z）轉到面向
        stamina.value = p.stamina / STAMINA_MAX;
        tired.value = p.winded || p.stamina < 25 ? 1 : 0;
        if (human.aim) {
          aim.position.x = human.aim.x; aim.position.z = human.aim.z;
          aim.material.color.set(ZONE_COLOR[aimZone(human.aim, p.team)]);
        }
        if (zone.visible) {
          zone.position.x = (p.team === 0 ? -1 : 1) * (COURT_HALF_LEN + SERVE_ZONE / 2);
          zoneBad.value = inServeZone(p, SERVE_ZONE) ? 0 : 1;
        }
        const gap = bodyDistance({ pos }, ball) - REACH;
        if (flying && gap < 1.6 && (ball.x < 0 ? 0 : 1) === p.team) {
          reticle.visible = true;
          near.value = gap <= 0 ? 1 : 0;
          reticle.position.set(ball.x, ball.y, ball.z);
          reticle.quaternion.copy(camera.quaternion);
          reticle.scale.setScalar(0.62 + Math.max(0, gap) * 0.9);
        }
      }
      for (const b of bursts) {
        b.age += realDt;
        const u = b.age / b.life;
        b.m.visible = u < 1;
        if (u < 1) {
          b.op.value = (1 - u) ** 1.5;
          b.m.scale.setScalar(b.size * (0.5 + 0.9 * Math.sqrt(u)));
          b.m.quaternion.copy(camera.quaternion);
        }
      }
      for (const d of dusts) {
        d.age += realDt;
        const u = d.age / 0.45;
        d.m.visible = u < 1;
        if (u < 1) { d.op.value = (1 - u) * 0.55; d.m.scale.setScalar(d.size * (0.4 + Math.sqrt(u))); }
      }
      fx.lineAge += realDt;
      lines.style.opacity = String(Math.max(0, 1 - fx.lineAge / 0.3) * 0.5);
    },
    /** 選單：沒有比賽時藏起所有標記 */
    idle() {
      for (const o of [...marks, trail]) o.visible = false;
      for (const b of bursts) b.m.visible = false;
      for (const d of dusts) d.m.visible = false;
      lines.style.opacity = '0';
      hist.length = 0;
    },
    reset() { fx.lineAge = 9; hist.length = 0; trail.visible = true; },
    /** 平常藏起來的特效：載入時要先畫過一次，比賽中才不會因為編譯而卡住 */
    hidden: [],
  };
  const marks = [ring, aim, beam, arrow, foot, facing, under, reticle, zone, dots];
  fx.hidden = [...marks, trail, ...bursts.map((b) => b.m), ...dusts.map((d) => d.m)];
  return fx;
}
