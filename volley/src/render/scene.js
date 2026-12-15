// 渲染器、體育館、場地、網、燈光、泛光
import * as THREE from 'three';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { toonMaterial, addOutline } from './toon.js';
import { COURT_HALF_LEN, COURT_HALF_WID, NET_HEIGHT, ATTACK_LINE, BALL_RADIUS } from '../sim/constants.js';

function floorTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#e8a95b';
  g.fillRect(0, 0, c.width, c.height);
  // 木地板：橫向木條
  for (let y = 0; y < c.height; y += 32) {
    g.fillStyle = (y / 32) % 2 ? '#e2a152' : '#ecb066';
    g.fillRect(0, y, c.width, 31);
    g.fillStyle = '#c98a40';
    g.fillRect(0, y + 31, c.width, 1);
    for (let x = ((y / 32) % 3) * 170; x < c.width; x += 512) g.fillRect(x, y, 2, 31);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 4);
  return t;
}

function courtLines(scene) {
  const mat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const w = 0.05, y = 0.004;
  const add = (sx, sz, x, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    scene.add(m);
  };
  add(COURT_HALF_LEN * 2 + w, w, 0, COURT_HALF_WID); // 邊線
  add(COURT_HALF_LEN * 2 + w, w, 0, -COURT_HALF_WID);
  add(w, COURT_HALF_WID * 2, COURT_HALF_LEN, 0); // 底線
  add(w, COURT_HALF_WID * 2, -COURT_HALF_LEN, 0);
  add(w, COURT_HALF_WID * 2, 0, 0); // 中線
  add(w, COURT_HALF_WID * 2, ATTACK_LINE, 0); // 攻擊線
  add(w, COURT_HALF_WID * 2, -ATTACK_LINE, 0);
}

function netTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(30,30,30,0.9)';
  g.lineWidth = 4;
  g.strokeRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9 / 0.1 / 1.0, 1 / 0.1);
  return t;
}

function buildNet(scene) {
  const netDepth = 1.0;
  const width = COURT_HALF_WID * 2 + 1.0;
  const tex = netTexture();
  tex.repeat.set(width / 0.1, netDepth / 0.1);
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(width, netDepth),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
  );
  net.rotation.y = Math.PI / 2;
  net.position.set(0, NET_HEIGHT - netDepth / 2, 0);
  scene.add(net);
  const tape = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.07, width), toonMaterial('#ffffff'));
  tape.position.set(0, NET_HEIGHT - 0.035, 0);
  scene.add(tape);
  addOutline(tape, 0.008);
  for (const z of [-(COURT_HALF_WID + 1), COURT_HALF_WID + 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, NET_HEIGHT + 0.2, 16), toonMaterial('#3d4a6b'));
    post.position.set(0, (NET_HEIGHT + 0.2) / 2, z);
    post.castShadow = true;
    scene.add(post);
    addOutline(post, 0.012);
  }
  // 標誌桿（紅白相間）
  for (const z of [-COURT_HALF_WID, COURT_HALF_WID]) {
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.1, 8), toonMaterial(i % 2 ? '#ffffff' : '#e8344e'));
      seg.position.set(0, NET_HEIGHT - 0.9 + i * 0.1 + 0.95, z);
      scene.add(seg);
    }
  }
}

function buildGym(scene) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 30), toonMaterial('#ffffff', { map: floorTexture() }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  // 場內顏色稍深，與場外區隔
  const court = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT_HALF_LEN * 2, COURT_HALF_WID * 2),
    new THREE.MeshToonMaterial({ color: '#f0b35f', transparent: true, opacity: 0.55 }),
  );
  court.rotation.x = -Math.PI / 2;
  court.position.y = 0.002;
  court.receiveShadow = true;
  scene.add(court);
  courtLines(scene);
  buildNet(scene);

  // 牆面、看台、橫幅
  const wallMat = toonMaterial('#f6e7c8');
  const walls = [
    [44, 10, 0, 5, -15, 0], [44, 10, 0, 5, 15, Math.PI], [30, 10, -22, 5, 0, Math.PI / 2], [30, 10, 22, 5, 0, -Math.PI / 2],
  ];
  for (const [w, h, x, y, z, ry] of walls) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    scene.add(m);
  }
  const standColors = ['#4b6cb7', '#5b7cc7', '#6b8cd7'];
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(30, 0.6, 1.2), toonMaterial(standColors[i]));
      st.position.set(0, 0.3 + i * 0.6, side * (11 + i * 1.2));
      scene.add(st);
    }
  }
  const banner = (text, color, z) => {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, 1024, 128);
    g.fillStyle = '#ffffff';
    g.font = 'bold 84px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 512, 68);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 1), new THREE.MeshBasicMaterial({ map: t }));
    m.position.set(0, 6, z);
    if (z > 0) m.rotation.y = Math.PI;
    scene.add(m);
  };
  banner('朝霧 vs 紫電', '#2f9e6b', -14.9);
  banner('全力一球！', '#7a46c2', 14.9);
}

export function createBall3D() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffe14d'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#2a6fdb';
  for (let i = 0; i < 3; i++) g.fillRect(0, 18 + i * 40, 256, 16);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 32, 16), toonMaterial('#ffffff', { map: t }));
  ball.castShadow = true;
  addOutline(ball, 0.008);
  return ball;
}

export async function createView(canvas) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  await renderer.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f9e9c6');
  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 120);

  scene.add(new THREE.HemisphereLight('#fff6e0', '#d39a55', 1.3));
  const sun = new THREE.DirectionalLight('#ffffff', 2.2);
  sun.position.set(-6, 14, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 10, bottom: -10, near: 1, far: 40 });
  scene.add(sun);
  buildGym(scene);

  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const color = scenePass.getTextureNode();
  pipeline.outputNode = color.add(bloom(color, 0.35, 0.4, 0.9));

  return {
    renderer, scene, camera,
    backend: renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2',
    render() { pipeline.render(); },
    resize() {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    },
  };
}
