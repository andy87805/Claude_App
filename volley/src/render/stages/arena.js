// 全國大賽：暗色八角形競技場，綠色看板與跑馬燈、滿場觀眾、一直飄著的彩帶
import * as THREE from 'three';
import { abs, attribute, float, fract, max, mix, positionWorld, smoothstep, step, texture, time, uv, vec2, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Solid, rgb, random, canvasTexture, courtLines, floorMesh, shadowCatcher, glowQuad, glowMesh, buildCrowd, buildConfetti, drawMark } from './kit.js';

const X = 27.5, Z = 15.6, CUT_Z = 9.7, CUT_X = 21, BOARD = 1.3; // 看板圍成的八角形與高度，從原作畫面用球場線量的
const L = Math.hypot(Z - CUT_Z, X - CUT_X), NX = (Z - CUT_Z) / L, NZ = (X - CUT_X) / L, NC = X * NX + CUT_Z * NZ;

/** 往外推 d 的八角形，八個角順時針 */
function ring(d) {
  const x = X + d, z = Z + d, cz = (NC + d - NX * x) / NZ, cx = (NC + d - NZ * z) / NX;
  return [[x, -cz], [x, cz], [cx, z], [-cx, z], [-x, cz], [-x, -cz], [-cx, -z], [cx, -z]];
}

const DECKS = [
  { rows: 9, d0: 1.6, y0: 1.2, depth: 0.95, rise: 0.56 },
  { rows: 7, d0: 11.6, y0: 8.6, depth: 0.95, rise: 0.68 },
];
const ROOF = 17.5;

export function buildArenaStage(quality) {
  const root = new THREE.Group();

  // 地板：橘色場內、藍色場外，靠近看板的地方暗一點
  const { inside, line } = courtLines();
  const p = positionWorld.xz, ax = abs(p.x), az = abs(p.y);
  const edge = max(max(ax.sub(X), az.sub(Z)), ax.mul(NX).add(az.mul(NZ)).sub(NC)); // 離看板多遠（負的在裡面）
  const blue = mix(rgb('#70bfd4'), rgb('#4f9ab6'), smoothstep(-4.5, 0, edge));
  let floor = mix(blue, rgb('#eda94d'), inside);
  floor = mix(floor, rgb('#ffffff'), line);
  floor = mix(floor, rgb('#101114'), step(0, edge));
  root.add(floorMesh(64, 48, floor));
  root.add(shadowCatcher('#7a2f05', 0.5));

  // 看台與屋頂
  const s = new Solid([0, 1, 0], 0.62);
  const wall = (d0, y0, d1, y1, color, opt) => {
    const a = ring(d0), b = ring(d1);
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      s.quad([a[i][0], y0, a[i][1]], [a[j][0], y0, a[j][1]], [b[j][0], y1, b[j][1]], [b[i][0], y1, b[i][1]], color, opt);
    }
  };
  wall(0.35, 0, 0.35, BOARD - 0.05, '#101113', { flat: true });
  wall(0.35, BOARD - 0.05, 1.6, BOARD - 0.05, '#17181b', { flat: true });
  const seats = [];
  const rnd = random(11);
  for (const [k, D] of DECKS.entries()) {
    for (let r = 0; r < D.rows; r++) {
      const d = D.d0 + r * D.depth, y = D.y0 + r * D.rise;
      wall(d, y, d, y + D.rise, '#141518', { flat: true });
      wall(d, y + D.rise, d + D.depth, y + D.rise, r % 2 ? '#222429' : '#1d1f23', { flat: true });
      wall(d + 0.02, y + D.rise - 0.05, d + 0.02, y + D.rise, '#30333a', { flat: true }); // 每階前緣的亮邊
      const q = ring(d + D.depth * 0.55);
      for (let i = 0; i < 8; i++) {
        const [x0, z0] = q[i], [x1, z1] = q[(i + 1) % 8], len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / 0.62);
        const ry = Math.atan2(-(z1 - z0), x1 - x0) + Math.PI;
        for (let j = 1; j < n; j++) {
          if (j % 14 === 0 || rnd() > quality.crowd * (k ? 0.8 : 1)) continue;
          const u = j / n, x = x0 + (x1 - x0) * u;
          seats.push({ x, y: y + D.rise, z: z0 + (z1 - z0) * u, ry, team: x < 0 ? 0 : 1, scale: 1.05 });
        }
      }
    }
  }
  const top0 = DECKS[0].y0 + DECKS[0].rows * DECKS[0].rise, out0 = DECKS[0].d0 + DECKS[0].rows * DECKS[0].depth;
  const top1 = DECKS[1].y0 + DECKS[1].rows * DECKS[1].rise, out1 = DECKS[1].d0 + DECKS[1].rows * DECKS[1].depth;
  wall(out0, top0, out0 + 1.2, top0 + 2.4, '#0f1012', { flat: true });
  wall(out1, top1, out1, ROOF, '#202227', { flat: true });

  // 屋頂：灰色板、深色桁架
  const RX = X + out1, RZ = Z + out1;
  s.quad([-RX, ROOF, -RZ], [RX, ROOF, -RZ], [RX, ROOF, RZ], [-RX, ROOF, RZ], '#565965', { flat: true });
  for (let i = 0; i < 26; i++) { // 屋頂上淡淡的天光
    const x = (rnd() - 0.5) * RX * 1.8, z = (rnd() - 0.5) * RZ * 1.8;
    s.quad([x, ROOF - 0.02, z], [x + 3.2, ROOF - 0.02, z], [x + 3.2, ROOF - 0.02, z + 1.4], [x, ROOF - 0.02, z + 1.4], '#626571', { flat: true });
  }
  const BEAM = '#23252b';
  for (let x = -44; x <= 44; x += 8) {
    s.box(x, ROOF - 0.35, 0, 0.32, 0.32, RZ * 2, BEAM, { flat: true });
    s.box(x, ROOF - 2.0, 0, 0.24, 0.24, RZ * 2, BEAM, { flat: true });
    for (let z = -32; z < 32; z += 4) {
      s.rod([x, ROOF - 2, z], [x, ROOF - 0.35, z + 2], 0.05, BEAM, 4);
      s.rod([x, ROOF - 0.35, z + 2], [x, ROOF - 2, z + 4], 0.05, BEAM, 4);
    }
  }
  for (let z = -28; z <= 28; z += 8) s.box(0, ROOF - 0.7, z, RX * 2, 0.22, 0.22, BEAM, { flat: true });
  root.add(s.mesh());

  // 圍板：綠底、上下白線、每一段置中的字樣
  const boardTex = canvasTexture(1024, 160, (g, w, h) => {
    g.fillStyle = '#3b6b48'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e9f3ea'; g.fillRect(0, 6, w, 5); g.fillRect(0, h - 11, w, 5);
    g.translate(w / 2, h / 2 + 2); drawMark(g, 50);
  });
  const boards = [], glow = [], base = ring(0);
  for (let i = 0; i < 8; i++) {
    const [x0, z0] = base[i], [x1, z1] = base[(i + 1) % 8], len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / (6.4 * BOARD)));
    for (let k = 0; k < n; k++) {
      const at = (u) => [x0 + (x1 - x0) * u, z0 + (z1 - z0) * u];
      const [ax0, az0] = at(k / n), [ax1, az1] = at((k + 1) / n);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([ax0, 0, az0, ax1, 0, az1, ax1, BOARD, az1, ax0, BOARD, az0], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      boards.push(g);
    }
    glow.push(glowQuad([x0, BOARD, z0], [x1, BOARD, z1], [x1, BOARD + 0.9, z1], [x0, BOARD + 0.9, z0], '#4fb473', 0.4));
  }
  const boardMat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  boardMat.colorNode = vec4(texture(boardTex).rgb, 1);
  root.add(new THREE.Mesh(mergeGeometries(boards), boardMat));

  // 跑馬燈：往同一個方向流動的箭頭
  const ribbons = [];
  const ribbon = (x0, z0, x1, z1, y) => {
    const g = new THREE.BufferGeometry(), len = Math.hypot(x1 - x0, z1 - z0), h = 0.85;
    g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y, z0, x1, y, z1, x1, y + h, z1, x0, y + h, z0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, len, 0, len, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    ribbons.push(g);
    glow.push(glowQuad([x0, y + h, z0], [x1, y + h, z1], [x1, y + h + 1.1, z1], [x0, y + h + 1.1, z0], '#4fb473', 0.35));
    glow.push(glowQuad([x0, y, z0], [x1, y, z1], [x1, y - 1.1, z1], [x0, y - 1.1, z0], '#4fb473', 0.35));
  };
  const RY = top0 + 0.35, rd = out0 + 0.1;
  for (const k of [-1, 1]) {
    ribbon(k * (X + rd), k * -13, k * (X + rd), k * 13, RY);
    ribbon(k * 18, k * (Z + rd), k * -18, k * (Z + rd), RY);
  }
  const ribMat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const u = uv(), tip = abs(u.y.sub(0.5)).mul(0.7), cell = fract(u.x.add(tip).sub(time.mul(0.35)).div(1.35));
  const chev = step(0.08, cell).mul(step(cell, 0.4));
  const frame = float(1).sub(step(0.07, u.y).mul(step(u.y, 0.93)));
  ribMat.colorNode = vec4(mix(rgb('#2f5f41'), rgb('#86c79a'), max(chev, frame.mul(0.9))), 1);
  root.add(new THREE.Mesh(mergeGeometries(ribbons), ribMat));

  // 兩端的大看板
  const panelTex = canvasTexture(1024, 340, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#3f7a50'); gr.addColorStop(1, '#274d35');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#7fd097'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
    g.translate(w / 2, h / 2); drawMark(g, 100);
  });
  const panelMat = new THREE.MeshBasicNodeMaterial();
  panelMat.colorNode = vec4(texture(panelTex).rgb, 1);
  for (const k of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 3.5), panelMat), x = k * (X + 6), y = 11.2;
    m.position.set(x, y, 0); m.rotation.y = -k * Math.PI / 2;
    root.add(m);
    for (const [a, b, c, d] of [
      [[x, y + 1.75, -5.25], [x, y + 1.75, 5.25], [x, y + 3.4, 6.2], [x, y + 3.4, -6.2]], [[x, y - 1.75, -5.25], [x, y - 1.75, 5.25], [x, y - 3.4, 6.2], [x, y - 3.4, -6.2]],
      [[x, y - 1.75, 5.25], [x, y + 1.75, 5.25], [x, y + 3.4, 6.9], [x, y - 3.4, 6.9]], [[x, y - 1.75, -5.25], [x, y + 1.75, -5.25], [x, y + 3.4, -6.9], [x, y - 3.4, -6.9]],
    ]) glow.push(glowQuad(a, b, c, d, '#4fb473', 0.6));
  }
  root.add(glowMesh(glow));

  // 一串一串的吊燈
  const bulbs = [];
  for (const z of [-7.5, 7.5]) for (let x = -27; x <= 27; x += 2.7) bulbs.push([x, ROOF - 2.3, z]);
  for (const x of [-18, 18]) for (let z = -6; z <= 6; z += 2) bulbs.push([x, ROOF - 2.3, z]);
  const lamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), bulbs.length);
  const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6, 2.6).rotateX(Math.PI / 2), null, bulbs.length);
  const haloMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  haloMat.colorNode = vec4(rgb('#cfd6ea').mul(smoothstep(1, 0, uv().sub(vec2(0.5)).length().mul(2)).pow(2.4)).mul(0.55), 1);
  halo.material = haloMat;
  const mtx = new THREE.Matrix4();
  bulbs.forEach((b, i) => { mtx.makeTranslation(...b); lamp.setMatrixAt(i, mtx); mtx.setPosition(b[0], b[1] - 0.05, b[2]); halo.setMatrixAt(i, mtx); });
  root.add(lamp, halo);

  const crowd = buildCrowd(seats, { light: 0.055, simple: true });
  const confetti = buildConfetti(Math.round(1100 * quality.crowd), [56, 15, 36]);
  root.add(crowd.mesh, confetti);
  return { root, crowd, festive: [crowd.mesh, confetti], net: { post: '#3f78e0', postTop: '#cfe0ee' }, background: '#141518' };
}
