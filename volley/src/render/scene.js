// 渲染器、燈光、後製、球
import * as THREE from 'three';
import { pass, screenUV, smoothstep, uniform, vec3, vec4, float, mix, dot } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { BALL_RADIUS } from '../sim/constants.js';
import { toonLight, toonTextured, addOutline } from './toon.js';
import { createResolutionGovernor } from './governor.js';
import { SHADOW_LAYER, DETAIL_LAYER } from './layers.js';

function ballTexture() {
  const W = 1024, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  // 原創配色：白底、珊瑚與青綠的渦旋球片
  const colors = ['#ff6f5e', '#ffffff', '#16a3a0', '#ffffff', '#ffc53d', '#ffffff'];
  const id = g.createImageData(W, H);
  const rgb = colors.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lat = (y / H - 0.5) * Math.PI, lon = (x / W) * Math.PI * 2;
    const a = ((lon + Math.sin(lat * 1.4) * 1.1) / (Math.PI * 2)) * 6 + 12;
    const f = a - Math.floor(a);
    const seam = Math.min(f, 1 - f) * Math.cos(lat) < 0.022 || Math.abs(Math.abs(lat) - 1.32) < 0.012;
    const col = Math.abs(lat) > 1.32 ? rgb[1] : rgb[Math.floor(a) % 6];
    const k = seam ? 0.45 : 1;
    id.data.set([col[0] * k, col[1] * k, col[2] * k, 255], (y * W + x) * 4);
  }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createBall3D() {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 36, 24), toonTextured(ballTexture(), { edge: -0.05, rim: 0.4 }));
  ball.castShadow = true;
  addOutline(ball, 0.008);
  return ball;
}

export async function createView(canvas, quality) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  const maxRatio = Math.min(window.devicePixelRatio, quality.pixelRatio);
  renderer.setPixelRatio(maxRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  await renderer.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#dbe6f2');
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 80);
  camera.layers.enable(DETAIL_LAYER);

  // 場館光照已經烘焙；這盞燈只負責球員與球的影子
  const key = new THREE.DirectionalLight('#ffffff', 1);
  key.position.set(-5, 13, 4.5);
  key.castShadow = true;
  key.shadow.mapSize.set(quality.shadow, quality.shadow);
  key.shadow.radius = 3;
  key.shadow.bias = -0.0006;
  Object.assign(key.shadow.camera, { left: -13, right: 13, top: 9, bottom: -9, near: 1, far: 30 });
  key.shadow.camera.layers.enable(SHADOW_LAYER);
  scene.add(key);
  toonLight.dir.value.set(-0.42, 0.62, 0.5).normalize(); // 角色的卡通受光比影子的光低一點，臉與腿才不會整片陰影

  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  let color = scenePass.getTextureNode();
  if (quality.bloom) color = color.add(bloom(color, 0.22, 0.5, 0.92));
  // 暗角＋一點加飽和；impact 為好球瞬間的邊緣壓暗
  const impact = uniform(0);
  const r = screenUV.sub(0.5).length();
  const lum = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
  const graded = mix(vec3(lum), color.rgb, 1.1).mul(float(1).sub(smoothstep(0.42, 0.95, r).mul(impact.mul(0.6).add(0.22))));
  pipeline.outputNode = vec4(graded, 1);

  const governor = createResolutionGovernor({ max: maxRatio, min: Math.min(0.75, maxRatio) });
  return {
    renderer, scene, camera, impact,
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
    resize() {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    },
  };
}
