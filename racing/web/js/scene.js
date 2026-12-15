// 場景：材質（依 Blender 材質名稱指定貼圖，跟 Unity 版的 MatDef 表一樣）、賽道、樹林、天空、太陽、後製。
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const C = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

// 名稱 → 參數。tex：貼圖前綴（_albedo / _normal / _orm），smooth：光滑度（= 1 - 粗糙度）
const DEFS = {
  // 賽道
  // 柏油：粗糙度再拉高一點、環境反光壓低（不然斜看會反射整片天空而發白發藍）；裂縫對比減半
  Road: { tex: 'road', smooth: 1, roughScale: 1.18, env: 0.55, normalScale: 0.5, detail: 'asphalt_detail', detailTiling: 9.3, contrast: 0.5 },
  Kerb: { tex: 'kerb', smooth: 1, decal: true },
  Apron: { tex: 'asphalt_detail', color: C(0.5, 0.5, 0.52), smooth: 0.2, tiling: 1.3 },
  Grass: { tex: 'grass', smooth: 1 },
  Terrain: { tex: 'grass', color: C(0.85, 0.9, 0.8), smooth: 1 },
  Gravel: { tex: 'gravel', smooth: 1 },
  Concrete: { tex: 'concrete', smooth: 1 },
  TyreWall: { tex: 'tyrewall', smooth: 0.35 },
  Fence: { tex: 'fence', metal: 0.7, smooth: 0.45, alphaTest: 0.5, doubleSided: true },
  Metal: { color: C(0.6, 0.6, 0.62), metal: 1, smooth: 0.65 },
  LinePaint: { color: C(0.86, 0.86, 0.84), smooth: 0.45, decal: true },
  Crowd: { tex: 'crowd', smooth: 0.1 },
  Roof: { color: C(0.85, 0.86, 0.88), metal: 0.6, smooth: 0.6 },
  Glass: { color: C(0.05, 0.07, 0.09), metal: 0.9, smooth: 0.95 },
  BuildingWhite: { color: C(0.82, 0.82, 0.8), smooth: 0.35 },
  Gantry: { color: C(0.12, 0.12, 0.14), metal: 0.8, smooth: 0.5 },
  Bark: { color: C(0.22, 0.15, 0.09), smooth: 0.1 },
  Foliage: { color: C(0.09, 0.2, 0.07), smooth: 0.08 },
  // 賽道設施與建築（發光材質的強度要壓低，不然 Bloom 會整片洗白）
  GarageLight: { color: C(0.75, 0.77, 0.8), smooth: 0.4, emissive: C(1, 0.98, 0.95), emissiveIntensity: 0.28 },
  GarageFloor: { color: C(0.33, 0.34, 0.36), smooth: 0.6 },
  LightPanel: { color: C(0.02, 0.02, 0.02), smooth: 0.6, emissive: C(0.1, 0.9, 0.2), emissiveIntensity: 1.2 },
  TowerScreen: { color: C(0.01, 0.01, 0.015), smooth: 0.7, emissive: C(1, 1, 1), emissiveIntensity: 0.25 },
  Seat: { color: C(0.1, 0.22, 0.55), smooth: 0.45 },
  MarshalOrange: { color: C(0.95, 0.4, 0.05), smooth: 0.4 },
  TecProBlue: { color: C(0.06, 0.2, 0.6), smooth: 0.5 },
  KerbYellow: { color: C(0.95, 0.78, 0.05), smooth: 0.45 },
  AdBoard: { color: C(0.9, 0.9, 0.9), smooth: 0.4 },
  ArchBanner: { color: C(0.9, 0.9, 0.9), smooth: 0.4 },
  DistanceBoard: { color: C(0.95, 0.95, 0.95), smooth: 0.4 },
  // 賽車
  Paint_Primary: { color: C(0.02, 0.06, 0.2), metal: 0.25, smooth: 0.55, clearcoat: true },
  Paint_Accent: { color: C(1, 0.32, 0.02), metal: 0.15, smooth: 0.5, clearcoat: true },
  Paint_White: { color: C(0.85, 0.85, 0.85), smooth: 0.5, clearcoat: true },
  Carbon: { tex: 'carbon', tiling: 10, smooth: 1, normalScale: 0.6 },
  Black_Matte: { color: C(0.02, 0.02, 0.02), smooth: 0.25 },
  Inlet_Dark: { color: C(0, 0, 0), smooth: 0.05 },
  Tyre: { tex: 'rubber', smooth: 1 },
  TyreBand: { color: C(0.85, 0.05, 0.05), smooth: 0.3 },
  Rim: { color: C(0.06, 0.06, 0.065), metal: 0.9, smooth: 0.6 },
  BrakeDisc: { color: C(0.12, 0.11, 0.1), metal: 0.3, smooth: 0.35 },
  Caliper: { color: C(0.6, 0.6, 0.62), metal: 0.9, smooth: 0.65 },
  Helmet: { color: C(0.95, 0.85, 0.05), smooth: 0.6, clearcoat: true },
  Visor: { color: C(0.01, 0.01, 0.015), metal: 0.8, smooth: 0.95 },
  RainLight: { color: C(0.3, 0, 0), emissive: C(1, 0.02, 0.02), emissiveIntensity: 2.5 },
  TCam: { color: C(1, 0.85, 0), smooth: 0.5 },
  Screen: { color: C(0, 0.05, 0.08), smooth: 0.9, emissive: C(0, 0.6, 0.9), emissiveIntensity: 1 },
};

/** 建立所有材質；textures：名稱 → THREE.Texture（albedo 要先設 sRGB） */
export function createMaterials(textures, quality) {
  const T = (name) => textures[name] || null;
  const mats = {};
  for (const [name, d] of Object.entries(DEFS)) {
    const params = {
      name,
      color: d.color ? d.color.clone() : new THREE.Color(1, 1, 1),
      metalness: d.metal ?? 0,
      roughness: 1 - (d.smooth ?? 0.5),
    };
    if (d.tex) {
      const a = T(d.tex + '_albedo'), n = T(d.tex + '_normal'), o = T(d.tex + '_orm');
      const tiling = d.tiling ?? 1;
      const tile = (t) => {
        if (!t) return null;
        if (tiling !== 1) { t = t.clone(); t.repeat.set(tiling, tiling); t.needsUpdate = true; }
        return t;
      };
      if (a) params.map = tile(a);
      if (n && quality > 0) {
        params.normalMap = tile(n);
        const s = d.normalScale ?? 1;
        params.normalScale = new THREE.Vector2(s, -s);
      }
      if (o) {
        params.roughnessMap = tile(o);
        params.metalnessMap = tile(o);
        params.aoMap = tile(o);
        params.aoMapIntensity = 0.8;
        // 金屬度與粗糙度完全由貼圖決定（同 Unity 的 Metallic/Smoothness 貼圖）
        params.metalness = 1;
        params.roughness = d.roughScale ?? 1;
      }
    }
    if (d.env !== undefined) params.envMapIntensity = d.env;
    if (d.emissive) { params.emissive = d.emissive; params.emissiveIntensity = d.emissiveIntensity; }
    if (d.alphaTest) { params.alphaTest = d.alphaTest; params.transparent = false; }
    if (d.doubleSided) params.side = THREE.DoubleSide;
    let m;
    if (d.clearcoat) {
      m = new THREE.MeshPhysicalMaterial({ ...params, clearcoat: 0.3, clearcoatRoughness: 0.2, envMapIntensity: 0.8 });
    } else m = new THREE.MeshStandardMaterial(params);
    if (d.decal) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
    if (d.detail && quality > 0) addDetailMap(m, T(d.detail + '_albedo'), d.detailTiling, d.contrast ?? 1);
    mats[name] = m;
  }
  return mats;
}

// 路面細節貼圖（像 Unity 的 Detail Albedo ×2）：近看柏油顆粒，遠看不會重複得太明顯
function addDetailMap(mat, tex, tiling, contrast) {
  if (!tex) return;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.detailMap = { value: tex };
    shader.uniforms.detailTiling = { value: tiling };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D detailMap;\nuniform float detailTiling;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb = mix(vec3(0.07), diffuseColor.rgb, ${contrast.toFixed(2)});
        vec3 dtl = texture2D(detailMap, vMapUv * detailTiling).rgb;
        diffuseColor.rgb *= mix(vec3(1.0), dtl * 2.0, 0.45);`);
  };
  mat.customProgramCacheKey = () => 'detail';
}

/** 把 GLB 場景裡的材質換成上面做好的材質（依名稱） */
export function assignMaterials(root, mats) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const swap = (m) => mats[m.name.split('.')[0]] || m;
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    // aoMap 需要第二組 UV；沒有的話共用第一組
    if (o.geometry.attributes.uv && !o.geometry.attributes.uv1) o.geometry.setAttribute('uv1', o.geometry.attributes.uv);
  });
}

const FLAT = /^(Road|Kerb|Apron|Gravel|Grass|Terrain|StartLine|GridBox)/;

/** 設定賽道物件（陰影、樹林），回傳 { root, ground, props }（props：模板名稱 → 模板物件，已從場景移除） */
export function setupTrack(gltf, mats, track, quality) {
  const root = gltf.scene;
  assignMaterials(root, mats);
  const ground = [];
  let tree = null;
  const remove = [];
  const props = new Map(); // 設施模板（Prop_*）：不直接顯示，給 trackside.js 用 InstancedMesh 擺放
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const name = o.name || '';
    if (/^Marker_/.test(name)) remove.push(o);
    if (/^TreeTemplate/.test(name)) { tree = o; return; }
    if (/^Prop_/.test(name) && o.parent === root) { props.set(name, o); return; }
    if (!o.isMesh) return;
    const top = topName(o);
    if (/^(TreeTemplate|Prop_)/.test(top)) return;
    o.receiveShadow = true;
    o.castShadow = !FLAT.test(top) && quality > 0;
    o.matrixAutoUpdate = false;
    if (FLAT.test(top)) ground.push({ mesh: o, name: top });
  });
  for (const o of remove) o.removeFromParent();
  for (const o of props.values()) o.removeFromParent();
  if (tree) {
    root.add(buildForest(tree, track, quality));
    tree.removeFromParent();
  }
  return { root, ground, props };
}

/** 影子專用圖層：主攝影機看不到，只有太陽的陰影攝影機會畫 */
export const SHADOW_ONLY_LAYER = 1;

/**
 * 把賽道上會投影的靜態網格（看台、維修區、牆、計時塔…）合成一個只畫進陰影貼圖的網格。
 * 多材質網格在陰影那一輪每個材質都要一次 draw call；合起來只要一次。原本的網格改成不投影。
 * 透明或 alphaTest 的材質（影子要鏤空）不合併。呼叫前先把不顯示的網格設成 visible = false。
 */
export function buildShadowProxy(root) {
  const geos = [];
  root.updateMatrixWorld(true);
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.castShadow || !shown(o)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => m.transparent || m.alphaTest > 0)) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', o.geometry.getAttribute('position').clone());
    const n = g.getAttribute('position').count;
    g.setIndex(o.geometry.index ? Array.from(o.geometry.index.array) : Array.from({ length: n }, (_, k) => k));
    g.applyMatrix4(o.matrixWorld);
    geos.push(g);
    o.castShadow = false;
  });
  if (!geos.length) return null;
  const proxy = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial());
  proxy.name = 'ShadowProxy';
  proxy.castShadow = true;
  proxy.receiveShadow = false;
  proxy.frustumCulled = false;
  proxy.matrixAutoUpdate = false;
  proxy.layers.set(SHADOW_ONLY_LAYER);
  return proxy;
}

function topName(o) {
  let n = o;
  while (n.parent && n.parent.parent) n = n.parent; // gltf.scene 的直接子物件
  return n.name || o.name;
}

/** 900 棵樹用 InstancedMesh 一次畫完 */
function buildForest(template, track, quality) {
  const group = new THREE.Group();
  group.name = 'Forest';
  const parts = [];
  template.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(template.matrixWorld).invert();
  template.traverse((o) => { if (o.isMesh) parts.push({ geo: o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)), mat: o.material }); });
  const trees = quality === 0 ? track.trees.filter((_, i) => i % 2 === 0) : track.trees;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (const part of parts) {
    const inst = new THREE.InstancedMesh(part.geo, part.mat, trees.length);
    trees.forEach((t, i) => {
      q.setFromAxisAngle(up, t.yaw);
      s.setScalar(t.scale);
      p.set(t.pos.x, t.pos.y, t.pos.z);
      inst.setMatrixAt(i, m.compose(p, q, s));
    });
    inst.castShadow = quality > 1;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }
  return group;
}

// three.js 的 Sky 是為曝光 0.5 左右調的，天空比被太陽照亮的地面亮太多（約 20 倍）。
// 這裡把天空整體降到真實比例（約地面的 2~3 倍），太陽圓盤從約六萬倍壓到幾十倍，避免 Bloom 洗白畫面。
const SKY_SCALE = 0.25;
function patchSky(sky, tint = [1, 1, 1]) {
  const t = tint.map((x) => (x * SKY_SCALE).toFixed(3)).join(', ');
  sky.material.fragmentShader = sky.material.fragmentShader
    .replace('min( vSunE * Fex, 80.0 )', '( min( vSunE * Fex, 80.0 ) * 0.003 )')
    .replace('gl_FragColor = vec4( texColor, 1.0 );', `gl_FragColor = vec4( texColor * vec3( ${t} ), 1.0 );`);
}

/** 天空、太陽、環境光、霧 */
export function setupSky(renderer, scene, quality) {
  const sky = new Sky();
  sky.scale.setScalar(20000);
  const u = sky.material.uniforms;
  u.turbidity.value = 4.5;
  u.rayleigh.value = 1.4;
  u.mieCoefficient.value = 0.004;
  u.mieDirectionalG.value = 0.82;
  const elevation = 38, azimuth = 140;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevation), THREE.MathUtils.degToRad(azimuth));
  u.sunPosition.value.copy(sunDir);
  // 原本的太陽圓盤亮度約六萬倍，會讓 Bloom 把整個畫面洗白；壓到約 40 倍（仍會有柔和光暈）
  patchSky(sky);
  u.cloudCoverage.value = 0.25;
  scene.add(sky);

  // 用天空產生環境貼圖（PBR 反射與環境光）
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(1000);
  // 環境光稍微去藍：純天空的環境光太藍，草地與陰影會偏青色（真實世界還有地面、建築的反射光把它中和）
  patchSky(envSky, [1.06, 1.0, 0.84]);
  Object.assign(envSky.material.uniforms, THREE.UniformsUtils.clone(u));
  envSky.material.uniforms.sunPosition.value.copy(sunDir);
  // 太陽圓盤亮度極高，模糊進環境貼圖會讓整個畫面過曝；環境光只取天空散射，直射光交給 DirectionalLight
  if (envSky.material.uniforms.showSunDisc) envSky.material.uniforms.showSunDisc.value = false;
  if (envSky.material.uniforms.cloudCoverage) envSky.material.uniforms.cloudCoverage.value = 0;
  envScene.add(envSky);
  // 地面反射：加一塊草地色的大平面，讓下半球不是全黑
  const floor = new THREE.Mesh(new THREE.CircleGeometry(900, 16), new THREE.MeshBasicMaterial({ color: 0x3c4a2c, side: THREE.DoubleSide }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -5;
  envScene.add(floor);
  // 地平線一圈遠景（看台、樹林的平均色）：沒有這圈，車漆的透明漆層會把整片發白的地平線天空反射出來，看起來像銀色
  const band = new THREE.Mesh(new THREE.CylinderGeometry(900, 900, 150, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x252b22, side: THREE.DoubleSide }));
  band.position.y = 70;
  envScene.add(band);
  const env = pmrem.fromScene(envScene, 0.02, 1, 3000).texture;
  scene.environment = env;
  scene.environmentIntensity = 1.0;
  pmrem.dispose();

  const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.95, 0.88), 6.0);
  sun.position.copy(sunDir).multiplyScalar(300);
  sun.castShadow = quality > 0;
  const size = quality > 1 ? 4096 : 2048;
  sun.shadow.mapSize.set(size, size);
  const sc = sun.shadow.camera;
  // 範圍越小，每個陰影像素越細（2048 → 每格約 5 cm；高畫質 4096 → 約 2.4 cm）
  sc.left = sc.bottom = -50; sc.right = sc.top = 50;
  sc.near = 50; sc.far = 700;
  sun.shadow.radius = quality > 1 ? 2.5 : 2; // 柔和邊緣（PCF 取樣半徑，單位：陰影像素）
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  scene.fog = new THREE.Fog(new THREE.Color(0.72, 0.78, 0.86), 600, 3800);
  return { sun, sunDir };
}

/** 讓陰影範圍跟著攝影機前方移動 */
export function updateSunShadow(sun, sunDir, focus) {
  const snap = 2; // 對齊格點，減少陰影閃爍
  const fx = Math.round(focus.x / snap) * snap, fz = Math.round(focus.z / snap) * snap;
  sun.target.position.set(fx, focus.y, fz);
  sun.position.set(fx + sunDir.x * 300, focus.y + sunDir.y * 300, fz + sunDir.z * 300);
  sun.target.updateMatrixWorld();
}

/** 後製：低畫質直接渲染（畫布自帶 MSAA）；中、高：4× MSAA 的 HDR 畫面 → Bloom → 色調映射 → 調色與暗角
 *  （EffectComposer 預設的畫面緩衝沒有抗鋸齒，之前中/高畫質的鋸齒就是這樣來的） */
export function createComposer(renderer, scene, camera, quality) {
  if (quality === 0) return null;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const maxSamples = renderer.capabilities.maxSamples || 4;
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: Math.min(4, maxSamples) });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.25, 0.4, 2.5);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(new ShaderPass(GradeShader));
  return composer;
}

// 調色：輕微 S 曲線對比、飽和度、暖色高光／冷色陰影、暗角（顯示空間，在色調映射之後）
const GradeShader = {
  name: 'GradeShader',
  uniforms: { tDiffuse: { value: null }, contrast: { value: 0.1 }, saturation: { value: 1.1 }, vignette: { value: 0.28 } },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float contrast, saturation, vignette;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D( tDiffuse, vUv ).rgb;
      float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      c = mix( vec3( l ), c, saturation );
      c = mix( c, c * c * ( 3.0 - 2.0 * c ), contrast );           // S 曲線
      c *= mix( vec3( 0.97, 0.99, 1.03 ), vec3( 1.03, 1.0, 0.96 ), smoothstep( 0.1, 0.8, l ) ); // 分離色調
      vec2 d = vUv - 0.5;
      c *= 1.0 - vignette * smoothstep( 0.25, 0.85, dot( d, d ) * 2.2 );
      gl_FragColor = vec4( clamp( c, 0.0, 1.0 ), 1.0 );
    }`,
};
