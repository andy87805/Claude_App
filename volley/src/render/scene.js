// 渲染器、燈光、後製、球
import * as THREE from 'three';
import { pass, screenUV, smoothstep, uniform, uv, vec3, vec4, float, mix } from 'three/tsl';
import { BALL_RADIUS } from '../sim/constants.js';
import { toonLight, toonTextured } from './toon.js';
import { createResolutionGovernor } from './governor.js';
import { SHADOW_LAYER, DETAIL_LAYER } from './layers.js';

/** 藍黃兩色排球：像方塊的六個面各有三條球片，相鄰的面互相垂直，再稍微扭一下 */
function ballTexture() {
  const W = 1024, H = 512, id = new ImageData(W, H);
  const BLUE = [22, 58, 214], YELLOW = [255, 233, 74], SEAM = [12, 26, 96];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lat = (0.5 - (y + 0.5) / H) * Math.PI, lon = ((x + 0.5) / W) * Math.PI * 2;
    const v = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
    const a = v.map(Math.abs), k = a.indexOf(Math.max(...a));
    const p = v[(k + 1) % 3] / a[k], q = v[(k + 2) % 3] / a[k];
    const u = p + 0.34 * q * (1 - p * p) * Math.sign(v[k]); // 扭轉
    const edge = Math.min(1 - Math.max(Math.abs(p), Math.abs(q)), Math.abs(Math.abs(u) - 0.44));
    id.data.set([...(edge < 0.02 ? SEAM : Math.abs(u) < 0.44 ? YELLOW : BLUE), 255], (y * W + x) * 4);
  }
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  c.getContext('2d').putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** 球：外面有一圈永遠面向鏡頭的黑框，再外面是最後碰球那一隊的顏色 */
export function createBall3D() {
  const ball = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 36, 24), toonTextured(ballTexture(), { edge: -0.3, rim: 0 }));
  body.castShadow = true;
  const tint = uniform(new THREE.Color('#95f394')), SIZE = 1.52;
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  const d = uv().sub(0.5).length().mul(2 * SIZE);
  mat.colorNode = vec4(mix(vec3(0.008), tint, smoothstep(1.17, 1.2, d)), float(1).sub(smoothstep(SIZE - 0.05, SIZE - 0.01, d)));
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(BALL_RADIUS * 2 * SIZE, BALL_RADIUS * 2 * SIZE), mat);
  halo.renderOrder = 3;
  ball.add(body, halo);
  return Object.assign(ball, {
    body, halo,
    setTint(c) { tint.value.set(c); },
    face(camera) { halo.quaternion.copy(camera.quaternion); },
  });
}

const MOST_PIXELS = 12e6; // 比 5120×2160 多一點

export async function createView(canvas, quality) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  // 1080p 這類螢幕多畫一倍再縮小；大螢幕本來就夠密，總量設上限免得白白拖慢
  const ratioFor = () => Math.min(Math.max(quality.super, Math.min(window.devicePixelRatio, quality.pixelRatio)), Math.max(1, Math.sqrt(MOST_PIXELS / (window.innerWidth * window.innerHeight))));
  let maxRatio = ratioFor();
  renderer.setPixelRatio(maxRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping; // 平塗：畫面上的顏色就是調色盤的顏色
  await renderer.init();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 160);
  camera.layers.enable(DETAIL_LAYER);

  // 場景都是平塗；這盞燈只負責球員與球的影子
  const key = new THREE.DirectionalLight('#ffffff', 1);
  key.position.set(-3.4, 15, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(quality.shadow, quality.shadow);
  key.shadow.radius = 1;
  key.shadow.bias = -0.0006;
  Object.assign(key.shadow.camera, { left: -13, right: 13, top: 9, bottom: -9, near: 1, far: 30 });
  key.shadow.camera.layers.enable(SHADOW_LAYER);
  scene.add(key);
  toonLight.dir.value.set(-0.42, 0.62, 0.5).normalize(); // 角色的卡通受光比影子的光低一點，臉與腿才不會整片陰影

  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  // danger：局點、賽末點時畫面邊緣泛紅；impact：重擊瞬間邊緣壓暗
  const impact = uniform(0), danger = uniform(0);
  const color = scenePass.getTextureNode().rgb, r = screenUV.sub(0.5).mul(vec3(1.0, 1.0, 0).xy).length();
  const rim = smoothstep(0.42, 0.78, r);
  pipeline.outputNode = vec4(mix(color.mul(float(1).sub(rim.mul(impact).mul(0.45))), vec3(0.9, 0.12, 0.12), rim.mul(danger).mul(0.42)), 1);

  const newGovernor = () => createResolutionGovernor({ max: maxRatio, min: Math.min(0.75, maxRatio) });
  let governor = newGovernor();
  return {
    renderer, scene, camera, impact, danger,
    backend: renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2',
    render(realDt) {
      const next = governor.update(realDt);
      if (next !== null) renderer.setPixelRatio(next);
      pipeline.render();
    },
    /**
     * 載入時先把比賽中會出現的東西全部畫過一次。著色器第一次用到才編譯的話，每個要停 40 毫秒以上，比賽中會一直卡
     * @param looks 每個函式把畫面擺成一種樣子（精細模型、一般模型、各種標記…）
     */
    async warmUp(textures, looks) {
      for (const t of textures) renderer.initTexture(t);
      const culled = [], shown = [];
      scene.traverse((o) => {
        if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
        shown.push([o, o.visible]);
      });
      for (const look of looks) {
        for (const [o, v] of shown) o.visible = v;
        look();
        pipeline.render();
        await new Promise((r) => setTimeout(r));
      }
      for (const [o, v] of shown) o.visible = v;
      for (const o of culled) o.frustumCulled = true;
      await renderer.backend.device?.queue.onSubmittedWorkDone();
    },
    /** 拍一張正方形的照片（大頭照）。@returns canvas */
    snapshot(shot, size = 192) {
      const cam = new THREE.PerspectiveCamera(shot.fov, camera.aspect, 0.05, 20);
      cam.layers.mask = camera.layers.mask;
      cam.position.copy(shot.pos); cam.lookAt(shot.look.x, shot.look.y, shot.look.z);
      renderer.render(scene, cam);
      const c = document.createElement('canvas'), h = canvas.height;
      c.width = c.height = size;
      c.getContext('2d').drawImage(canvas, (canvas.width - h) / 2, 0, h, h, 0, 0, size, size);
      return c;
    },
    resize() {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      // 視窗換到另一台螢幕時，像素密度也會變
      maxRatio = ratioFor();
      governor = newGovernor();
      renderer.setPixelRatio(maxRatio);
      renderer.setSize(window.innerWidth, window.innerHeight);
    },
  };
}
