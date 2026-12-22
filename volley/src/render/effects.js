// 擊球特效：落點圈、軌跡、衝擊環、速度線、灰塵、慢動作、瞄準點、真人標記
import * as THREE from 'three';
import { float, smoothstep, texture, uniform, uv, vec4, attribute, vec3 } from 'three/tsl';
import { predictLanding } from '../sim/ball.js';
import { TEAM_STYLE } from '../data/roster.js';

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

/** 擊球事件要不要慢動作特寫。回傳秒數（真實時間），0＝不要 */
export function closeUpSeconds(e, player) {
  if (e.type !== 'hit' || !player?.isHuman) return 0;
  if (e.kind === 'spike' && e.quality >= 0.85) return 0.65;
  if (e.kind === 'block' && e.quality >= 0.55) return 0.55;
  if (e.kind === 'serve' && e.jump && e.quality >= 0.9) return 0.5;
  return 0;
}

export function createEffects(scene, overlay, quality) {
  const ring = disc(ringTexture(), 1.5, 0.014);
  const aim = disc(aimTexture(), 0.95, 0.018);
  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.15, 4), new THREE.MeshBasicMaterial({ color: '#ffd23d', toneMapped: false }));
  marker.rotation.x = Math.PI;
  marker.visible = false;
  const foot = disc(tex(128, (g) => { g.strokeStyle = '#ffd23d'; g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.stroke(); }), 0.95, 0.012);
  scene.add(ring, aim, marker, foot);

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
      const far = hist.length && Math.hypot(hist[0].x - ball.x, hist[0].y - ball.y, hist[0].z - ball.z) > 2.2;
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
      const w = 0.1 * (1 - i / N) * (0.55 + 0.45 * power);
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

  // 全螢幕速度線（2D）
  const lines = document.createElement('div');
  lines.className = 'fx-lines';
  overlay.appendChild(lines);

  const fx = {
    ring, timeScale: 1, slowLeft: 0,
    lineAge: 9,
    dust, burst,
    /** @returns {{closeUp: number, player: object}} 需要特寫的秒數 */
    onEvent(e, m) {
      if (e.type === 'knockdown') { const p = m.players.find((q) => q.id === e.playerId); dust(p.pos.x, p.pos.z, 1.3); return { closeUp: 0 }; }
      if (e.type === 'net-touch') return { closeUp: 0 };
      if (e.type !== 'hit') return { closeUp: 0 };
      const p = m.players.find((q) => q.id === e.playerId);
      const b = m.ball.pos;
      const strong = e.kind === 'spike' || (e.kind === 'serve' && e.jump) || e.kind === 'block';
      const color = e.quality >= 0.8 ? '#ffe37a' : '#ffffff';
      burst(b, strong ? 1.5 + e.quality : 0.7 + e.quality * 0.5, color, strong ? 0.32 : 0.22);
      trailColor.value.set(e.quality >= 0.8 ? '#ffd45a' : TEAM_STYLE[p.team].jersey).lerp(new THREE.Color('#ffffff'), 0.35);
      if (strong && e.quality >= 0.55) fx.lineAge = 0;
      if (e.kind === 'spike' && e.quality >= 0.8) fx.pop('咚！', 'spike');
      if (e.kind === 'block') fx.pop('擋！', 'block');
      const closeUp = closeUpSeconds(e, p);
      if (closeUp) { fx.timeScale = 0.25; fx.slowLeft = closeUp; }
      return { closeUp, player: p };
    },
    pop(text, cls = '') {
      const d = document.createElement('div');
      d.className = `fx-pop ${cls}`;
      d.textContent = text;
      overlay.appendChild(d);
      setTimeout(() => d.remove(), 900);
    },
    /** @param realDt 真實影格時間（不受慢動作影響） */
    update(m, realDt, human, ball, camera, moving = true) {
      if (fx.slowLeft > 0) {
        fx.slowLeft -= realDt;
        if (fx.slowLeft <= 0) fx.timeScale = 1;
      }
      updateTrail(ball, camera, moving ? realDt : 0);
      const land = m.phase === 'rally' ? predictLanding(m.ball) : null;
      ring.visible = !!land;
      if (land) {
        ring.position.x = land.x;
        ring.position.z = land.z;
        const s = 0.55 + Math.min(1.5, m.ball.pos.y * 0.2);
        ring.scale.set(s, 1, s);
        ring.rotation.y += realDt * 1.5;
      }
      const closeUp = fx.slowLeft > 0; // 特寫時不放操作用的標記
      marker.visible = foot.visible = !!human && !closeUp;
      aim.visible = !!human?.aim && !closeUp;
      if (human) {
        marker.position.set(human.pos.x, human.pos.y + 2.15 + Math.sin(m.time * 4) * 0.05, human.pos.z);
        marker.rotation.y += realDt * 2;
        foot.position.x = human.pos.x; foot.position.z = human.pos.z;
        if (human.aim) { aim.position.x = human.aim.x; aim.position.z = human.aim.z; }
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
      lines.style.opacity = String(Math.max(0, 1 - fx.lineAge / 0.35) * 0.75);
    },
    /** 選單：沒有比賽時藏起所有標記 */
    idle() {
      ring.visible = aim.visible = marker.visible = foot.visible = false;
      for (const b of bursts) b.m.visible = false;
      for (const d of dusts) d.m.visible = false;
      lines.style.opacity = '0';
      hist.length = 0;
      trail.visible = false;
    },
    reset() { fx.timeScale = 1; fx.slowLeft = 0; fx.lineAge = 9; hist.length = 0; trail.visible = true; },
  };
  return fx;
}
