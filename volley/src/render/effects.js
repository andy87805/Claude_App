// 擊球特效：平塗緞帶軌跡、白弧與黃條、起跳的白柱與螺旋、煙團；並負責更新 marks.js 的標記
import * as THREE from 'three';
import { attribute, instancedDynamicBufferAttribute, texture, uniform, uv, vec2, vec3, vec4, float, smoothstep, floor, abs, max, dot, select, positionWorld, distance } from 'three/tsl';
import { predictLanding, stepBall, createBall, outside } from '../sim/ball.js';
import { bodyDistance, inServeZone, tossVelocity } from '../sim/hit.js';
import { REACH, SERVE_ZONE, STAMINA_MAX, FIXED_DT, BALL_RADIUS, ARENA } from '../sim/constants.js';
import { sideOf, homeTeam } from '../data/sides.js';
import { aimZone, ZONE_COLOR } from './aim-zone.js';
import { createMarks } from './marks.js';

const CYAN = '#84dcfb';

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.translate(size / 2, size / 2);
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 用力打的那一下：彎月形白弧、白點、往外噴的黃色短條 */
const smashTexture = () => canvasTex(512, (g) => {
  g.fillStyle = '#ffffff';
  for (const [a0, a1, r, w] of [[0.2, 1.7, 150, 20], [2.4, 3.5, 176, 15], [3.9, 5.5, 138, 23], [5.8, 6.6, 196, 12], [1.2, 2.2, 206, 10]]) {
    g.beginPath();
    for (let i = 0; i <= 24; i++) { const u = i / 24, a = a0 + (a1 - a0) * u, k = r + Math.sin(u * Math.PI) * w; g.lineTo(Math.cos(a) * k, Math.sin(a) * k); }
    for (let i = 24; i >= 0; i--) { const u = i / 24, a = a0 + (a1 - a0) * u; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.fill();
  }
  for (let i = 0; i < 15; i++) {
    const a = i * 2.399, r = 112 + ((i * 53) % 118), k = 5 + ((i * 7) % 9);
    g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, k, 0, 7); g.fill();
  }
  g.lineCap = 'butt';
  for (let i = 0; i < 9; i++) {
    const a = i * 0.698 + 0.3, r = 170 + ((i * 41) % 46);
    g.strokeStyle = i % 3 ? '#ffe14a' : '#ffffff'; g.lineWidth = 9;
    g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a) * (r + 32), Math.sin(a) * (r + 32)); g.stroke();
  }
});
/** 輕輕碰到球：一圈細弧和幾個小點 */
const tapTexture = () => canvasTex(256, (g) => {
  g.strokeStyle = '#ffffff'; g.lineWidth = 9; g.lineCap = 'round';
  for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(0, 0, 84, i * 1.571 + 0.2, i * 1.571 + 1.1); g.stroke(); }
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.5; g.beginPath(); g.arc(Math.cos(a) * 108, Math.sin(a) * 108, 7, 0, 7); g.fill(); }
});

export function createEffects(scene, quality, settings) {
  const marks = createMarks(scene);

  // ── 球的軌跡：面向鏡頭的半透明緞帶，寬度跟球差不多 ──
  const N = quality.trail;
  const hist = [];
  const tPos = new Float32Array(N * 6), tCol = new Float32Array(N * 8);
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  tGeo.setAttribute('tint', new THREE.BufferAttribute(tCol, 4));
  const idx = [];
  for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  tGeo.setIndex(idx);
  const trailMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  trailMat.colorNode = attribute('tint', 'vec4');
  const trail = new THREE.Mesh(tGeo, trailMat);
  trail.frustumCulled = false;
  trail.renderOrder = 2;
  scene.add(trail);
  const trailColor = new THREE.Color(CYAN);
  let trailOn = false;
  const _d = new THREE.Vector3(), _c = new THREE.Vector3(), _s = new THREE.Vector3();
  function updateTrail(ball, camera, dt) {
    if (dt > 0) {
      const h = hist[0];
      if (h && Math.hypot(h.x - ball.x, h.y - ball.y, h.z - ball.z) > 3) hist.length = 0; // 重新發球時球瞬移，不要拉出一條線
      hist.unshift({ x: ball.x, y: ball.y, z: ball.z, r: trailColor.r, g: trailColor.g, b: trailColor.b, on: trailOn ? 1 : 0 });
      if (hist.length > N) hist.length = N;
    }
    for (let i = 0; i < N; i++) {
      const p = hist[Math.min(i, hist.length - 1)] ?? ball, q = hist[Math.min(i + 1, hist.length - 1)] ?? ball, o = hist[Math.max(0, Math.min(i, hist.length) - 1)] ?? ball;
      _d.set(o.x - q.x, o.y - q.y, o.z - q.z);
      _c.set(camera.position.x - p.x, camera.position.y - p.y, camera.position.z - p.z);
      _s.crossVectors(_d, _c);
      if (_s.lengthSq() < 1e-9) _s.set(0, 1, 0);
      const u = i / (N - 1);
      _s.normalize().multiplyScalar(BALL_RADIUS * (1.05 - u * 0.3));
      tPos.set([p.x + _s.x, p.y + _s.y, p.z + _s.z, p.x - _s.x, p.y - _s.y, p.z - _s.z], i * 6);
      const a = i < hist.length ? (p.on ?? 0) * 0.62 * (1 - Math.max(0, u - 0.55) / 0.45) : 0;
      tCol.set([p.r ?? 1, p.g ?? 1, p.b ?? 1, a, p.r ?? 1, p.g ?? 1, p.b ?? 1, a], i * 8);
    }
    tGeo.attributes.position.needsUpdate = true;
    tGeo.attributes.tint.needsUpdate = true;
  }

  // ── 擊球的一瞬間（固定數量的物件輪流用，比賽中不新增）──
  const quad = new THREE.PlaneGeometry(1, 1);
  const pool = (map, n) => {
    const list = Array.from({ length: n }, () => {
      const op = uniform(0), t = texture(map);
      const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
      mat.colorNode = vec4(t.rgb, t.a.mul(op));
      const m = new THREE.Mesh(quad, mat);
      m.visible = false; m.renderOrder = 8;
      scene.add(m);
      return { m, op, age: 9, life: 0.3, size: 1, roll: 0 };
    });
    let i = 0;
    return { list, fire(pos, size, life) { const b = list[i++ % n]; b.m.position.set(pos.x, pos.y, pos.z); Object.assign(b, { age: 0, life, size, roll: Math.random() * 6.28 }); } };
  };
  const smash = pool(smashTexture(), 3), tap = pool(tapTexture(), 3);

  // ── 起跳：尖錐形白柱；完美起跳再加一圈圈螺旋 ──
  const jumps = Array.from({ length: 3 }, () => {
    const op = uniform(0);
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    mat.colorNode = vec4(1, 1, 1, op.mul(smoothstep(0, 0.12, uv().y).mul(0.4).add(0.35)));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.17, 1, 14, 1, true).translate(0, 0.5, 0), mat);
    const helix = [], pos = [], ix = [];
    for (let i = 0; i <= 120; i++) {
      const u = i / 120, a = u * Math.PI * 2 * 4.2, r = 0.34 + 0.06 * Math.sin(u * 9), w = 0.03 * Math.sin(Math.min(1, u * 6) * Math.min(1, (1 - u) * 6) * Math.PI / 2);
      helix.push(u); pos.push(Math.cos(a) * r, u - w, Math.sin(a) * r, Math.cos(a) * r, u + w, Math.sin(a) * r);
      if (i < 120) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix);
    const hm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    hm.colorNode = vec4(1, 1, 1, op);
    const spiral = new THREE.Mesh(g, hm);
    cone.visible = spiral.visible = false; cone.renderOrder = spiral.renderOrder = 5;
    scene.add(cone, spiral);
    return { cone, spiral, op, age: 9, bam: false, who: null };
  });
  let nextJump = 0;

  // ── 外圍護罩：球靠近才看得到的六角格 ──
  const shieldAt = uniform(new THREE.Vector3(0, -99, 0)), TALL = 11;
  const shield = (() => {
    const p = uv().div(1.5), s = vec2(1, 1.7320508);
    const a = p.sub(floor(p.div(s)).add(0.5).mul(s)), q = p.sub(vec2(0.5, 0.8660254)), b = q.sub(floor(q.div(s)).add(0.5).mul(s));
    const hexagon = abs(select(dot(a, a).lessThan(dot(b, b)), a, b)); // 離最近那一格中心多遠
    const line = smoothstep(0.43, 0.48, max(dot(hexagon, s.mul(0.5)), hexagon.x));
    const near = float(1).sub(smoothstep(1.5, 7, distance(positionWorld, shieldAt)));
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    mat.colorNode = vec4(line.mix(vec3(0.1, 0.55, 0.35), vec3(0.3, 0.92, 0.6)), near.mul(line.mul(0.85).add(0.06)));
    // 八面平的牆，跟看板平行
    const { x, z, nx, nz, n } = ARENA, cz = (n - nx * x) / nz, cx = (n - nz * z) / nx;
    const ring = [[x, -cz], [x, cz], [cx, z], [-cx, z], [-x, cz], [-x, -cz], [-cx, -z], [cx, -z]], pos = [], st = [], ix = [];
    let along = 0;
    ring.forEach(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % 8], len = Math.hypot(bx - ax, bz - az), k = i * 4;
      pos.push(ax, 0, az, bx, 0, bz, bx, TALL, bz, ax, TALL, az);
      st.push(along, 0, along + len, 0, along + len, TALL, along, TALL);
      ix.push(k, k + 1, k + 2, k, k + 2, k + 3);
      along += len;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(st, 2)); g.setIndex(ix);
    const m = new THREE.Mesh(g, mat);
    m.visible = false; m.renderOrder = 3; m.frustumCulled = false;
    scene.add(m);
    return m;
  })();

  // ── 煙團：奶白色小圓球 ──
  const PUFFS = 48;
  const puffAlpha = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS), 1);
  puffAlpha.setUsage(THREE.DynamicDrawUsage);
  const puffMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  puffMat.colorNode = vec4(1, 0.965, 0.92, float(1).sub(smoothstep(0.44, 0.5, uv().sub(0.5).length())).mul(instancedDynamicBufferAttribute(puffAlpha)));
  const puffs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), puffMat, PUFFS);
  puffs.frustumCulled = false; puffs.renderOrder = 4;
  scene.add(puffs);
  const smoke = Array.from({ length: PUFFS }, () => ({ x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, size: 0, age: 9, life: 1 }));
  let nextPuff = 0;
  function dust(x, z, size, n = 6) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + Math.random(), v = (0.7 + Math.random() * 0.9) * size;
      Object.assign(smoke[nextPuff++ % PUFFS], { x: x + Math.cos(a) * 0.12, y: 0.07, z: z + Math.sin(a) * 0.12, vx: Math.cos(a) * v, vy: 0.25 + Math.random() * 0.3, vz: Math.sin(a) * v, size: (0.13 + Math.random() * 0.13) * size, age: 0, life: 0.4 + Math.random() * 0.25 });
    }
  }
  const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _k = new THREE.Vector3();

  function previewToss(ball, target, charge) {
    const b = createBall(ball), pts = [];
    b.vel = tossVelocity(ball, target, charge);
    let land = null;
    for (let i = 1; !land && i < 400; i++) {
      land = stepBall(b, FIXED_DT).landed;
      if (i % 5 === 0) pts.push({ ...b.pos });
    }
    marks.showDots(pts, land);
  }

  const fx = {
    marks, dust,
    /** 起跳 */
    jump(p, bam) { Object.assign(jumps[nextJump++ % jumps.length], { age: 0, bam, who: p, x: p.pos.x, z: p.pos.z }); },
    onEvent(e, m) {
      const p = m.players.find((q) => q.id === e.playerId);
      if (e.type === 'knockdown' || e.type === 'concussed') { dust(p.pos.x, p.pos.z, 1); return; }
      if (e.type === 'toss') { trailOn = false; return; }
      if (e.type === 'barrier') { smash.fire(e.pos, 1.6, 0.35); return; }
      if (e.type !== 'hit') return;
      const power = e.power ?? 0, attack = e.kind === 'spike' || e.kind === 'serve' || (e.kind === 'block' && power > 0);
      if (m.hitStop > 0) smash.fire(m.ball.pos, 2.0 + power * 0.9, 0.42); else tap.fire(m.ball.pos, 0.9, 0.24);
      // 攻擊是青藍色，接球和舉球是該隊的顏色
      trailColor.set(attack ? CYAN : sideOf(p.team, homeTeam(m)).color);
      trailOn = true;
    },
    /**
     * @param realDt 影格時間
     * @param human {p 模擬裡的球員, pos 插值後的位置, aim} 或 null
     * @param plain 重播：不畫落點與準星這些提示
     */
    update(m, realDt, human, ball, camera, moving = true, plain = false) {
      const flying = m.phase === 'rally' || m.phase === 'toss';
      if (m.phase === 'serving' || m.phase === 'pre-serve') trailOn = false;
      updateTrail(ball, camera, moving ? realDt : 0);
      shield.visible = m.phase === 'point-pause' && outside(ball) > -7;
      if (shield.visible) shieldAt.value.set(ball.x, ball.y, ball.z);
      const mine = !!human && m.serverId === human.p.id;
      const holding = mine && m.phase === 'serving';
      if (holding && human.p.serveCharge > 0) previewToss(ball, human.aim, human.p.serveCharge); else marks.hideDots();
      const land = flying ? predictLanding(m.ball) : null;
      marks.land.visible = !!land && settings.reach && !plain;
      if (land) marks.placeLand(land, land.t, camera, m.time);
      marks.under.visible = marks.drop.visible = flying && settings.reach && !plain;
      marks.under.position.x = ball.x; marks.under.position.z = ball.z;
      marks.placeDrop(ball);
      marks.foot.visible = !!human;
      marks.aim.visible = !!human?.aim && settings.floorRing;
      marks.zone.visible = mine && (m.phase === 'serving' || m.phase === 'pre-serve');
      marks.reticle.visible = false;
      if (human) {
        const { p, pos } = human;
        const f = camera.matrixWorld.elements; // 第三軸是鏡頭後方
        marks.placeFoot(pos, p.facing, Math.atan2(-f[10], -f[8]), p.stamina / STAMINA_MAX);
        if (human.aim) {
          marks.aim.position.x = human.aim.x; marks.aim.position.z = human.aim.z;
          marks.aimColor = ZONE_COLOR[aimZone(human.aim, p.team, m.court)];
        }
        if (marks.zone.visible) {
          marks.zone.position.x = (p.team === 0 ? -1 : 1) * (m.court.len + SERVE_ZONE.x / 2);
          marks.zoneWide = (m.court.wid + SERVE_ZONE.side) * 2;
          marks.zoneBad = !inServeZone(p, m.court);
        }
        const gap = bodyDistance({ pos }, ball) - REACH;
        if (settings.reach && flying && gap < 1.1 && (ball.x < 0 ? 0 : 1) === p.team && m.rally.lastToucherId !== p.id) {
          marks.reticle.visible = true;
          marks.placeReticle(ball, gap, camera);
        }
      }
      for (const b of [...smash.list, ...tap.list]) {
        b.age += realDt;
        const u = b.age / b.life;
        b.m.visible = u < 1;
        if (u >= 1) continue;
        b.op.value = u < 0.45 ? 1 : 1 - (u - 0.45) / 0.55;
        b.m.scale.setScalar(b.size * (0.55 + 0.6 * Math.sqrt(u)));
        b.m.quaternion.copy(camera.quaternion);
        b.m.rotateZ(b.roll + u * 0.5);
      }
      for (const j of jumps) {
        j.age += realDt;
        const u = j.age / (j.bam ? 0.75 : 0.4);
        j.cone.visible = u < 1; j.spiral.visible = u < 1 && j.bam;
        if (u >= 1) continue;
        j.op.value = (1 - u) ** 1.2;
        const h = Math.max(0.3, j.who.pos.y + 0.35);
        for (const o of [j.cone, j.spiral]) o.position.set(j.x, 0.01, j.z);
        j.cone.scale.set(1 + (j.bam ? 0.5 : 0), Math.max(j.cone.visible && j.age > realDt ? j.cone.scale.y : 0, h), 1 + (j.bam ? 0.5 : 0));
        j.spiral.scale.set(0.8 + u * 0.7, 0.5 + Math.sqrt(u) * 1.7, 0.8 + u * 0.7);
        j.spiral.rotation.y = -u * 5;
      }
      smoke.forEach((s, i) => {
        s.age += realDt;
        const u = Math.min(1, s.age / s.life), drag = Math.exp(-realDt * 5);
        s.vx *= drag; s.vz *= drag; s.x += s.vx * realDt; s.y += s.vy * realDt; s.z += s.vz * realDt;
        puffs.setMatrixAt(i, _m.compose(_v.set(s.x, s.y, s.z), camera.quaternion, _k.setScalar(u >= 1 ? 0 : s.size * (0.7 + u * 0.8))));
        puffAlpha.array[i] = (1 - u) * 0.75;
      });
      puffs.instanceMatrix.needsUpdate = true;
      puffAlpha.needsUpdate = true;
    },
    /** 選單：沒有比賽時藏起所有標記 */
    idle() {
      for (const o of [...marks.all, trail, puffs, shield]) o.visible = false;
      for (const b of [...smash.list, ...tap.list]) b.m.visible = false;
      for (const j of jumps) j.cone.visible = j.spiral.visible = false;
      hist.length = 0;
    },
    reset() { hist.length = 0; trailOn = false; trail.visible = puffs.visible = true; for (const s of smoke) s.age = 9; },
    /** 平常藏起來的特效：載入時要先畫過一次，比賽中才不會因為編譯而卡住 */
    hidden: [...marks.all, trail, puffs, shield, ...smash.list.map((b) => b.m), ...tap.list.map((b) => b.m), ...jumps.flatMap((j) => [j.cone, j.spiral])],
  };
  return fx;
}
