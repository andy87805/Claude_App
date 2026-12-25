// 比賽中的標記：腳下圈與體力、球的正下方、準星、落點、球上的準星、發球區、拋球預覽
import * as THREE from 'three';
import { abs, atan, float, fract, length, max, min, mix, smoothstep, step, uniform, uv, vec2, vec3, vec4, positionLocal, time } from 'three/tsl';
import { SERVE_ZONE, STAMINA_LOW, STAMINA_MAX, BAM_STAMINA } from '../sim/constants.js';
import { rgb } from './stages/kit.js';

/** 圖層疊加：每一層是 [顏色, 不透明度]，後面的蓋在前面上 */
function layers(...list) {
  let col = vec3(0), a = float(0);
  for (const [c, k] of list) {
    const out = k.add(a.mul(float(1).sub(k)));
    col = mix(col.mul(a), c, k).div(max(out, 0.0001));
    // mix(前景·a, c, k) 等於「c 疊在 col 上」再除以總不透明度
    a = out;
  }
  return vec4(col, a);
}

function mark(w, h, y, node, flat = true) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: flat, toneMapped: false, side: THREE.DoubleSide });
  m.colorNode = node;
  const g = new THREE.PlaneGeometry(w, h);
  if (flat) g.rotateX(-Math.PI / 2);
  const o = new THREE.Mesh(g, m);
  o.position.y = y;
  o.renderOrder = flat ? 3 : 7;
  o.visible = false;
  return o;
}
const AA = 0.014;
const band = (d, r, w) => float(1).sub(smoothstep(w, w + AA, abs(d.sub(r)))); // 半徑 r、半寬 w 的圓環
const inside = (d, r) => float(1).sub(smoothstep(r, r + AA, d));
const INK = '#17130f';
// 球再幾秒落地 → 提示的顏色（量測：綠 → 黃 → 橘）
const HEAT = [[1.0, '#c9dc5f', '#9ff3e6'], [0.62, '#f0d04a', '#f3dc6a'], [0.32, '#f08a35', '#f2954a']];
const LOW = new THREE.Color('#e2533f'), MID = new THREE.Color('#eeb23c'), FULL = new THREE.Color('#8be27e');

export function createMarks(scene) {
  const p2 = uv().sub(0.5).mul(2), d = length(p2);

  // ── 自己腳下：棕色圓盤、青色圓環（朝面向有尖角）、中心點、靠鏡頭那一側的體力弧 ──
  const stamina = uniform(1), arcColor = uniform(new THREE.Color('#8be27e')), heading = uniform(new THREE.Vector2(0, 1));
  const along = p2.x.mul(heading.x).add(p2.y.mul(heading.y)), across = abs(p2.x.mul(heading.y).sub(p2.y.mul(heading.x)));
  const R = 0.56;
  const tip = (grow) => step(0, along).mul(float(1).sub(smoothstep(0, AA, across.sub(max(float(R + 0.25 + grow * 2).sub(along), 0).mul(0.72))))).mul(step(R * 0.86, along)).mul(step(R - 0.03, d));
  const spread = atan(p2.x, p2.y.negate()).div(Math.PI); // 0 在下方，往兩側到 ±1
  const arc = float(1).sub(smoothstep(0.42, 0.425, abs(spread))), full = step(spread.mul(0.5).div(0.42).add(0.5), stamina);
  const foot = mark(1.42, 1.42, 0.012, layers(
    [rgb('#5a2d14'), inside(d, R).mul(0.55)],
    [rgb(INK), max(band(d, R, 0.085), tip(0.035)).mul(0.92)],
    [rgb('#5fd8f5'), max(band(d, R, 0.05), tip(0))],
    [rgb(INK), inside(d, 0.13).mul(0.9)], [rgb('#5fd8f5'), inside(d, 0.085)],
    [rgb('#4a2a14'), band(d, 0.86, 0.055).mul(arc).mul(0.85)],
    [arcColor, band(d, 0.86, 0.036).mul(arc).mul(full)],
  ));

  // ── 球的正下方：黃綠外圈、白色內圈 ──
  const soon = uniform(new THREE.Color(HEAT[0][1]));
  const under = mark(0.86, 0.86, 0.013, layers(
    [rgb('#7d8a2e'), inside(d, 0.9).mul(0.2)], [soon, band(d, 0.82, 0.075).mul(0.92)], [rgb('#ffffff'), band(d, 0.5, 0.07).mul(0.85)],
  ));

  // ── 準星在地上的圈 ──
  const aimColor = uniform(new THREE.Color('#ffffff'));
  const aim = mark(0.92, 0.92, 0.018, layers(
    [rgb(INK), band(d, 0.84, 0.095).mul(0.75)], [aimColor, band(d, 0.84, 0.06)], [aimColor, band(d, 0.6, 0.03).mul(0.8)],
  ));

  // ── 落點：小光柱、倒三角、四片往內收的尖角 ──
  const land = new THREE.Group();
  land.visible = false;
  const teal = '#6fe3d0';
  const beamMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  beamMat.colorNode = vec4(rgb(teal), float(1).sub(uv().y).mul(0.62).add(0.06));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.62, 6, 1, true).translate(0, 0.31, 0), beamMat);
  const triShape = (k) => new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.12 * k, 0.1 * k), new THREE.Vector2(0.12 * k, 0.1 * k), new THREE.Vector2(0, -0.1 * k)]));
  const flatMat = (c, order) => { const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, toneMapped: false }); return (geo) => { const o = new THREE.Mesh(geo, m); o.renderOrder = order; return o; }; };
  const arrow = new THREE.Group();
  const back = flatMat(INK, 5)(triShape(1.6)); back.position.z = -0.004;
  arrow.add(back, flatMat('#a8fff0', 6)(triShape(1)));
  const shard = (k, y) => { const g = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, -0.085 * k), new THREE.Vector2(0.075 * k, 0.05 * k), new THREE.Vector2(-0.075 * k, 0.05 * k)])).rotateX(-Math.PI / 2); g.translate(0, y, 0); return g; };
  const shardMat = flatMat('#9ff3e6', 4);
  const shards = Array.from({ length: 4 }, (_, i) => {
    const s = new THREE.Group();
    s.add(flatMat(INK, 3)(shard(1.55, 0.014)), shardMat(shard(1, 0.017)));
    s.rotation.y = i * Math.PI / 2 + Math.PI / 4;
    land.add(s);
    return s;
  });
  land.add(beam, arrow);

  // ── 球到地面的虛線 ──
  const dropMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 5, 1, true).translate(0, 0.5, 0), dropMat);
  const dropLen = uniform(1);
  dropMat.colorNode = vec4(rgb('#a6f08a'), step(fract(positionLocal.y.mul(dropLen).div(0.2)), 0.5).mul(0.75));
  drop.renderOrder = 4; drop.visible = false;

  // ── 球進到打得到的範圍：白色大圓準星＋四段粗弧 ──
  const ready = uniform(0), gapU = uniform(0);
  const quarter = min(abs(p2.x), abs(p2.y)).div(max(d, 0.001)); // 0 在軸上，越接近對角線越大
  const seg = smoothstep(0.3, 0.33, quarter), axis = float(1).sub(smoothstep(0.018, 0.03, min(abs(p2.x), abs(p2.y))));
  const arcR = gapU.mul(0.28).add(0.5);
  const reticle = mark(1, 1, 0, layers(
    [rgb(INK), band(d, 0.88, 0.045).mul(0.5)], [rgb('#ffffff'), band(d, 0.88, 0.026)],
    [rgb('#ffffff'), axis.mul(step(0.7, d)).mul(step(d, 0.985))],
    [rgb(INK), band(d, arcR, 0.105).mul(smoothstep(0.24, 0.27, quarter))], [mix(rgb('#8fe6f5'), rgb('#ffe14a'), ready), band(d, arcR, 0.07).mul(seg)],
  ), false);

  // ── 發球區 ──
  const zoneBad = uniform(0), W = uniform(12), D = SERVE_ZONE.x; // 寬度跟著場地
  const pz = uv().sub(0.5).mul(vec2(W, D)), rad = 0.55;
  const edge = length(max(abs(pz).sub(vec2(W.div(2).sub(rad + 0.05), D / 2 - rad - 0.05)), 0)).sub(rad);
  const zoneCol = mix(rgb('#7df58c'), rgb('#ff5a4e'), zoneBad);
  const glow = smoothstep(-0.55, 0, edge).mul(step(edge, 0)).mul(0.35).mul(time.mul(3).sin().mul(0.2).add(0.8));
  const zone = mark(1, D, 0.011, layers([zoneCol, step(edge, 0).mul(0.14).add(glow)], [zoneCol, float(1).sub(smoothstep(0.03, 0.045, abs(edge)))]));
  zone.rotation.y = Math.PI / 2;

  // ── 拋球預覽：橘紅圓點＋落點圈 ──
  const DOTS = 40;
  const dotAt = (r, c, side, order) => {
    const o = new THREE.InstancedMesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color: c, side, toneMapped: false }), DOTS);
    o.frustumCulled = false; o.visible = false; o.renderOrder = order;
    return o;
  };
  const dotsBack = dotAt(0.058, '#5e1a0c', THREE.BackSide, 1), dots = dotAt(0.042, '#f4683c', THREE.FrontSide, 2);
  const dotsLand = mark(0.5, 0.5, 0.016, layers([rgb('#5e1a0c'), band(d, 0.72, 0.2).mul(0.7)], [rgb('#f4683c'), band(d, 0.72, 0.14)]));

  scene.add(foot, under, aim, land, drop, reticle, zone, dotsBack, dots, dotsLand);
  const _m = new THREE.Matrix4(), _c = new THREE.Color();
  return {
    foot, under, aim, land, drop, reticle, zone, dots, dotsLand,
    all: [foot, under, aim, land, drop, reticle, zone, dotsBack, dots, dotsLand],
    set aimColor(c) { aimColor.value.set(c); },
    set zoneWide(w) { W.value = zone.scale.x = w; },
    set zoneBad(v) { zoneBad.value = v ? 1 : 0; },
    /** 腳下的圈。朝向以鏡頭的左右、上下表示 */
    placeFoot(pos, facing, camYaw, level) {
      foot.position.x = pos.x; foot.position.z = pos.z;
      foot.rotation.y = -camYaw - Math.PI / 2; // 平面的下緣（+z）轉到靠鏡頭那側
      const a = facing - camYaw; // 相對鏡頭前方，往右為正
      heading.value.set(Math.sin(a), Math.cos(a));
      stamina.value = level;
      arcColor.value.copy(level < STAMINA_LOW / STAMINA_MAX ? LOW : level < BAM_STAMINA / STAMINA_MAX ? MID : FULL);
    },
    placeLand(at, t, camera, now) {
      const i = t > HEAT[1][0] ? 0 : 1, u = Math.max(0, Math.min(1, (HEAT[i][0] - t) / (HEAT[i][0] - HEAT[i + 1][0])));
      soon.value.set(HEAT[i][1]).lerp(_c.set(HEAT[i + 1][1]), u);
      shards[0].children[1].material.color.set(HEAT[i][2]).lerp(_c.set(HEAT[i + 1][2]), u);
      land.position.set(at.x, 0, at.z);
      const k = Math.min(1, t / 1.2);
      shards.forEach((s) => { const r = 0.3 + k * 0.42, a = s.rotation.y; s.position.set(Math.sin(a) * -r, 0, Math.cos(a) * -r); s.rotation.y = a; });
      arrow.position.y = 0.82 + Math.sin(now * 6) * 0.05;
      arrow.quaternion.copy(camera.quaternion);
    },
    placeDrop(ball) {
      const h = Math.max(0.01, ball.y - 0.25);
      drop.position.set(ball.x, 0.02, ball.z); drop.scale.y = h; dropLen.value = h;
    },
    placeReticle(ball, gap, camera) {
      reticle.position.set(ball.x, ball.y, ball.z);
      reticle.quaternion.copy(camera.quaternion);
      reticle.scale.setScalar(1.3);
      ready.value = gap <= 0 ? 1 : 0;
      gapU.value = Math.max(0, Math.min(1, gap));
    },
    /** @param pts 球會經過的點 */
    showDots(pts, end) {
      pts.slice(0, DOTS).forEach((p, i) => { _m.makeTranslation(p.x, p.y, p.z); dots.setMatrixAt(i, _m); dotsBack.setMatrixAt(i, _m); });
      dots.count = dotsBack.count = Math.min(DOTS, pts.length);
      dots.instanceMatrix.needsUpdate = dotsBack.instanceMatrix.needsUpdate = true;
      dots.visible = dotsBack.visible = true;
      dotsLand.visible = !!end;
      if (end) { dotsLand.position.x = end.x; dotsLand.position.z = end.z; }
    },
    hideDots() { dots.visible = dotsBack.visible = dotsLand.visible = false; },
  };
}
