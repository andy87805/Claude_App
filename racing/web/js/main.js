// Apex Formula 網頁版：載入資源、建場景、主迴圈、介面。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { V3, Quat, clamp, invLerp } from './math.js';
import { Track } from './track.js';
import { Ground } from './physics/ground.js';
import { surfaceForMesh } from './physics/spec.js';
import { Race, TEAMS, DT, formatTime } from './race.js';
import { CarView, readCarLayout, optimizeCarTemplate } from './carview.js';
import { createMaterials, assignMaterials, setupTrack, mergeStands, buildShadowProxy, SHADOW_ONLY_LAYER, setSolidShadow } from './scene.js';
import { CameraRig, CAMERA_MODES } from './camera.js';
import { GameAudio } from './audio.js';
import { FinishFlags } from './finish.js';
import { finishTimeScale } from './math.js';
import { Skidmarks, Smoke, emitTireEffects } from './effects.js';
import { Input, PlayerDriver } from './input.js';
import { AIDriver } from './ai.js';
import { WheelScreen } from './wheelscreen.js';
import { REAL_TEX, photorealMaterials, weatherBuildings, photorealSky, placePeople, buildBanks, plantVegetation, FilmComposer, DriverRig, HANDS, buildLamps, makeHalo, standLines, buildWarm, RainField, rainTime, Spray, setRain } from './real/index.js';
import { TiltSensor } from './tilt.js';
import { AdaptiveScale } from './adaptive.js';
import { Menu } from './menu.js';
import { applyTheme } from './menutheme.js';
import { TRACKS, trackFor } from './tracks.js';
import { GhostStore, poseAt } from './ghost.js';
import { GhostView } from './ghostview.js';
import { planBankCrowd } from './trackplan.js';
import { buildTrackside, buildSurfaceDetail } from './trackside.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ------------------------------------------------------------ 設定
const isTouch = matchMedia('(pointer: coarse)').matches;
const DEFAULTS = {
  timeTrial: false, laps: 5, aiCount: 9, aiSkill: 0.95, tc: true, abs: true, autoGears: true, steerAssist: true,
  quality: isTouch ? 0 : 1, volume: 0.8, playerTeam: 0, cameraMode: 3, padSteerSens: 1, padDeadzone: 0.06, track: 'apex', weather: 'sun', ghost: true, touchSteer: 'buttons', tiltSens: 1,
};
const KEY = 'apex-formula-settings';
function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}
function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* 無痕模式 */ } }
const settings = loadSettings();
applyTheme(TEAMS[settings.playerTeam] || TEAMS[0]); // 載入畫面就先漆成車隊顏色
const TRACK = trackFor(settings, location.hash);
const RAINY = /~rain$/.test(location.hash) || (!location.hash && settings.weather === 'rain'); // 天氣在載入時決定
if (RAINY) setRain();
let storage = null;
try { storage = localStorage; } catch { /* 有些網頁環境完全不給用 */ }
const records = new GhostStore(storage, TRACK.id); // 計時賽的個人最快圈與幽靈車

/** 換賽道：記住選擇後重新載入頁面。存不了設定（無痕、空間滿）時改寫在網址的 # 後面 */
function changeTrack(id, weather = RAINY ? 'rain' : 'sun') {
  settings.track = id; settings.weather = weather;
  saveSettings();
  let kept = false;
  try { const s = JSON.parse(localStorage.getItem(KEY)); kept = s.track === id && s.weather === weather; } catch { /* 無 */ }
  if (!kept) location.hash = id + (weather === 'rain' ? '~rain' : '');
  else if (location.hash) location.hash = '';
  location.reload();
}

// ------------------------------------------------------------ 載入
const FILES = {
  track: TRACK.data,
  car: 'assets/models/car.gltf.json',
  trackModel: TRACK.model,
  hands: HANDS,
};
const TEX = ['kerb_albedo', 'kerb_normal', 'kerb_orm', 'tyrewall_albedo', 'tyrewall_normal', 'fence_albedo', 'carbon_albedo',
  'carbon_normal', 'carbon_orm', 'rubber_albedo', 'rubber_normal', 'rubber_orm', 'smoke_albedo'];
const AUDIO = ['engine_on_low', 'engine_on_mid', 'engine_on_high', 'engine_off_low', 'engine_off_mid', 'engine_off_high', 'tyre_squeal', 'wind', 'shift'];
const texPath = (n) => `assets/textures/${n}.${n === 'fence_albedo' || n === 'smoke_albedo' ? 'png' : 'jpg'}`;

async function loadAll(onProgress) {
  const list = [
    ...Object.entries(FILES).map(([k, url]) => ({ k, url })),
    ...TEX.map((n) => ({ k: 'tex:' + n, url: texPath(n) })),
    ...AUDIO.map((n) => ({ k: 'audio:' + n, url: `assets/audio/${n}.wav` })),
    ...REAL_TEX.map((n) => ({ k: 'real:' + n, url: `assets/real/${n}` })),
  ];
  const sizes = new Map(), got = new Map();
  const report = () => {
    let a = 0, b = 0;
    for (const it of list) { a += got.get(it.k) || 0; b += sizes.get(it.k) || 200000; }
    onProgress(a, b);
  };
  const out = {};
  let next = 0;
  async function worker() {
    while (next < list.length) {
      const it = list[next++];
      const res = await fetch(it.url);
      if (!res.ok) throw new Error(`${it.url}：${res.status}`);
      sizes.set(it.k, +res.headers.get('Content-Length') || 0);
      const reader = res.body.getReader();
      const chunks = [];
      let n = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        n += value.length;
        got.set(it.k, n);
        if (!sizes.get(it.k)) sizes.set(it.k, n * 1.5);
        report();
      }
      sizes.set(it.k, n);
      const buf = new Uint8Array(n);
      let o = 0;
      for (const c of chunks) { buf.set(c, o); o += c.length; }
      out[it.k] = buf.buffer;
      report();
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}

let maxAniso = 8;
async function decodeTexture(buf, name) {
  const blob = new Blob([buf], { type: name.endsWith('png') ? 'image/png' : name.endsWith('webp') ? 'image/webp' : 'image/jpeg' });
  const bmp = await createImageBitmap(blob, { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(bmp);
  t.flipY = false; // 跟 glTF 的 UV 慣例一致
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = /_albedo\.(jpg|png)$/.test(name) ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = maxAniso; // 斜看的路面才不會糊成一片
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

// 模型存成內嵌 buffer 的 glTF JSON（有些主機不提供 .glb）。這裡在記憶體裡組回 GLB，
// 這樣 GLTFLoader 不必再去 fetch data: 網址（有些網站的安全政策會擋）。
function gltfJsonToGlb(buf) {
  const doc = JSON.parse(new TextDecoder().decode(buf));
  const uri = doc.buffers[0].uri;
  const bin = Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  delete doc.buffers[0].uri;
  doc.buffers[0].byteLength = bin.length;
  const pad4 = (n) => (n + 3) & ~3;
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const jl = pad4(json.length), bl = pad4(bin.length);
  const out = new Uint8Array(12 + 8 + jl + 8 + bl);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20); out.fill(0x20, 20 + json.length, 20 + jl);
  dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004e4942, true);
  out.set(bin, 28 + jl);
  return out.buffer;
}

function parseGLB(loader, buf) {
  return new Promise((resolve, reject) => loader.parse(gltfJsonToGlb(buf), '', resolve, reject));
}

// ------------------------------------------------------------ 啟動
const canvas = $('#game');
let renderer, scene, camera, composer, rig, sky, mats, carTemplate, layout, track, ground, audioCtx, gameAudio;
let menu = null;
let race = null, views = [], skid, smoke, player = new PlayerDriver();
let ghostView = null; const ghostPose = { p: new V3(), q: new Quat() };
let warm = null, flags = null, finishSide = 1, finish = null; // finish：衝線畫面進行中 { t 秒數, after 過線後秒數, scale 時間比例 }
let lamps = null, rain = null, spray = null; // 雨夜才有
let watching = false; // 看轉播：玩家的車也交給電腦開
let wheelScreen = null; // 玩家方向盤上的螢幕（載入時建一次）
let trackside = null, towerClock = 0; // 賽道設施（計時塔螢幕每秒更新一次）
let paused = false, uidCounter = 0, lastTime = performance.now(), hudTimer = 0, msgTimer = 0;

async function boot() {
  const bar = $('#load-bar'), label = $('#load-label');
  let data;
  try {
    data = await loadAll((a, b) => {
      const p = Math.min(1, a / b);
      bar.style.width = `${(p * 100).toFixed(1)}%`;
      label.textContent = `下載中 ${(a / 1e6).toFixed(1)} / ${(b / 1e6).toFixed(1)} MB`;
    });
  } catch (e) {
    label.textContent = '下載失敗：' + e.message;
    return;
  }
  label.textContent = '建立場景…';
  await new Promise((r) => setTimeout(r, 30));

  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.quality === 0, powerPreference: 'high-performance' });
  } catch (e) {
    label.textContent = '這個瀏覽器不支援 WebGL2，請改用新版 Chrome、Edge、Firefox 或 Safari。';
    return;
  }
  maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 1);
  renderer.info.autoReset = false; // 一格裡有好幾個後製步驟，自己在每格開頭歸零
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, 1, 0.1, 6000);

  const textures = {};
  await Promise.all(TEX.map(async (n) => { textures[n] = await decodeTexture(data['tex:' + n], texPath(n)); }));
  mats = createMaterials(textures, 1);
  const real = {};
  await Promise.all(REAL_TEX.map(async (n) => {
    const t = await decodeTexture(data['real:' + n], n), k = n.replace(/\.\w+$/, '');
    if (/_d$|^trees/.test(k)) t.colorSpace = THREE.SRGBColorSpace;
    if (/^people/.test(k)) t.flipY = false;
    if (/^(sky|trees|people)/.test(k)) { t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 2; }
    if (k === 'sky') { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    real[k] = textures['real_' + k] = t;
  }));
  photorealMaterials(mats, real);

  track = new Track(JSON.parse(new TextDecoder().decode(data.track)));
  const draco = new DRACOLoader().setDecoderPath('vendor/addons/libs/draco/gltf/');
  // 有些網站的安全政策不准編譯 WebAssembly：先試一下，不行就改用純 JavaScript 的 Draco 解碼器（較慢但一樣能用）
  try { await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); } catch { draco.decoderConfig.type = 'js'; }
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const [carGltf, trackGltf, handsGltf] = await Promise.all([parseGLB(loader, data.car), parseGLB(loader, data.trackModel), parseGLB(loader, data.hands)]);
  handsScene = handsGltf.scene;
  draco.dispose();

  carTemplate = carGltf.scene;
  assignMaterials(carTemplate, mats);
  layout = readCarLayout(carTemplate);
  optimizeCarTemplate(carTemplate, mats);
  ghostView = new GhostView(carTemplate);
  scene.add(ghostView.root);
  wheelScreen = new WheelScreen((w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }));

  const t = setupTrack(trackGltf, mats, track, settings.quality);
  scene.add(t.root);
  const bankCrowd = planBankCrowd(track, [0.4, 0.8, 1][settings.quality]);
  veg = plantVegetation(track, t.root, real, settings.quality, bankCrowd);
  scene.add(veg);
  // 賽道周邊設施（InstancedMesh）與路面細節；中高畫質時用圍網、防撞塊模型取代模型裡的簡單帶狀網格
  const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  trackside = buildTrackside(track, t.props, settings.quality, makeCanvas, mats);
  weatherBuildings(mats);
  scene.add(trackside, buildSurfaceDetail(track), buildBanks(track, veg.userData.height, mats.Terrain), placePeople(track, real, settings.quality, veg.userData.height, bankCrowd, trackside.userData.posts));
  if (settings.quality > 0) for (const n of ['Fence_L', 'Fence_R', 'FencePosts', 'TyreWall_L', 'TyreWall_R']) { const o = t.root.getObjectByName(n); if (o) o.visible = false; }
  // 靜態建築的影子合成一個網格（只在陰影圖層），省下陰影那一輪約 30 個 draw call
  const stands = standLines(t.root);
  if (RAINY) { warm = buildWarm(t.root, mats, stands, makeHalo); scene.add(warm.group); }
  mergeStands(t.root, settings.quality);
  const shadowProxy = buildShadowProxy(t.root);
  if (shadowProxy) scene.add(shadowProxy);
  // 地面碰撞：把路面網格轉成世界座標
  const gm = [];
  for (const { mesh, name } of t.ground) {
    const surface = surfaceForMesh(name);
    if (!surface || /^Terrain/.test(name)) continue;
    mesh.updateMatrixWorld(true);
    const g = mesh.geometry;
    const pos = g.attributes.position;
    const arr = new Float32Array(pos.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z;
    }
    gm.push({ positions: arr, index: g.index ? g.index.array : null, surface });
  }
  ground = new Ground(gm);

  sky = photorealSky(renderer, scene, settings.quality, real);
  sky.sun.shadow.camera.layers.enable(SHADOW_ONLY_LAYER); // 陰影也畫「只投影子」的簡化網格（引擎只看 shadow.camera 的圖層，設在 getCamera() 上沒有用）
  // 材質各自的 envMapIntensity（柏油、車漆的反光強度）只有在明確指定 envMap 時才會生效
  for (const m of Object.values(mats)) if (m.isMeshStandardMaterial) m.envMap = scene.environment;
  buildStartLights();
  // 衝線機位架在看台的對面，畫面裡才有滿滿的觀眾
  const line = track.center[track.startIndex], leftOf = track.left[track.startIndex];
  const nearest = stands.map((s) => s.a.clone().add(s.b).multiplyScalar(0.5)).sort((a, b) => Math.hypot(a.x - line.x, a.z - line.z) - Math.hypot(b.x - line.x, b.z - line.z))[0];
  finishSide = nearest && (nearest.x - line.x) * leftOf.x + (nearest.z - line.z) * leftOf.z > 0 ? -1 : 1;
  flags = new FinishFlags(track, RAINY ? 0.42 : 1);
  scene.add(flags.group);
  if (RAINY) lamps = buildLamps(scene, track, t.root);
  skid = new Skidmarks(scene);
  smoke = new Smoke(scene, textures.smoke_albedo);
  rig = new CameraRig(camera, settings.cameraMode);

  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const buffers = {};
  await Promise.all(AUDIO.map(async (n) => { buffers[n] = await audioCtx.decodeAudioData(data['audio:' + n]); }));
  gameAudio = new GameAudio(audioCtx, buffers);
  gameAudio.setVolume(settings.volume);
  if (RAINY) gameAudio.addRain();

  applyQuality();
  addEventListener('resize', resize);
  resize();
  buildRace();
  label.textContent = '準備畫面（第一次會久一點）…';
  await prewarm(textures);
  drawMinimapBase();
  setupUI();
  // 除錯與自動測試用
  window.__apex = { THREE, AIDriver, get spray() { return spray; }, get scene() { return scene; }, get renderer() { return renderer; }, get camera() { return camera; }, get race() { return race; }, get track() { return track; }, get rig() { return rig; }, get audio() { return gameAudio; }, mats };
  showScreen('menu');
  $('#loading').classList.add('done');
  setTimeout(() => { $('#loading').hidden = true; }, 800);
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------ 起跑燈
let veg = null, lightMeshes = [], handsScene = null, driver = null;
function buildStartLights() {
  const f = new THREE.Vector3(track.startLightsForward.x, 0, track.startLightsForward.z).normalize();
  const right = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
  const base = new THREE.Vector3(track.startLights.x, track.startLights.y, track.startLights.z);
  const geo = new THREE.CircleGeometry(0.22, 20);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.5, 0.3), new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.5 }));
  panel.position.copy(base).addScaledVector(f, 0.15).add(new THREE.Vector3(0, 0.2, 0));
  panel.lookAt(panel.position.clone().add(f));
  panel.castShadow = true;
  scene.add(panel);
  for (let i = 0; i < 5; i++) {
    for (let row = 0; row < 2; row++) {
      const m = new THREE.MeshStandardMaterial({ color: 0x1a0303, emissive: 0xff1a08, emissiveIntensity: 0, roughness: 0.3 });
      const q = new THREE.Mesh(geo, m);
      q.position.copy(base).addScaledVector(right, (i - 2) * 1.1).add(new THREE.Vector3(0, row * 0.6 - 0.1, 0)).addScaledVector(f, 0.32);
      q.lookAt(q.position.clone().add(f));
      scene.add(q);
      lightMeshes.push(q);
    }
  }
}
function setLights(on) {
  lightMeshes.forEach((m, i) => { m.material.emissiveIntensity = Math.floor(i / 2) < on ? 9 : 0; });
}

// ------------------------------------------------------------ 比賽
let resultsShown = false; // 這場的結果畫面出現過了
/** 衝線：自己開的在過線那一刻切過去；看轉播時提早切，拍得到整段衝刺。慢動作、方格旗、名次，最後才出結果 */
function stepFinish(real) {
  const st = race.playerState, over = race.phase === 'finished';
  flags.update(real * (finish ? Math.max(0.5, finish.scale) : 1), race.mode === 'race' && race.states.some((s) => s.finished || (watching && s.lap === race.laps && track.length - s.s < 400)));
  if (resultsShown || race.mode !== 'race') return;
  if (!finish) {
    if (!over && !(watching && race.phase === 'racing' && st.lap === race.laps && track.length - st.s < 170)) return;
    finish = { t: 0, after: 0, scale: 1 };
    rig.finish = { side: finishSide, fresh: true };
    document.body.classList.add('finishing');
  }
  finish.t += real;
  finish.scale = finishTimeScale(over ? st.s : st.s - track.length);
  if (!over) return;
  if (!finish.after) {
    if (!watching) race.player.driver = new AIDriver(race, race.player, 0.8, 0.5); // 過線後交給電腦收油，玩家可以放手看畫面
    $('#finish-pos').textContent = st.position === 1 ? '冠軍' : `第 ${st.position} 名`;
    $('#finish-time').textContent = formatTime(st.totalTime);
    $('#finish').classList.add('show');
  }
  finish.after += real;
  if (finish.after > 5.2) { endFinish(); showResults(); }
}
function endFinish() {
  finish = null; rig.finish = null; rig.initialized = false;
  document.body.classList.remove('finishing');
  $('#finish').classList.remove('show');
}
/** 過線後按 Enter、Esc 或點畫面，直接看結果 */
function skipFinish(e) {
  if (!finish || finish.after < 0.8 || (e.type === 'keydown' && !['Enter', 'Escape'].includes(e.code))) return;
  endFinish(); showResults();
}
addEventListener('keydown', skipFinish);
addEventListener('pointerdown', skipFinish);

function buildRace() {
  resultsShown = false;
  if (finish) endFinish();
  for (const v of views) scene.remove(v.root);
  if (gameAudio) gameAudio.cars.forEach((e) => { e.on.concat(e.off, [e.squeal, e.wind]).forEach((s) => s && s.src.stop()); });
  if (gameAudio) gameAudio.cars = [];
  player = new PlayerDriver();
  race = new Race(track, ground, settings, layout.hubs, layout.hull, player);
  let kept = null; // 這圈有沒有破紀錄、換幽靈車（只有計時賽）
  race.onGhostLap = (lap, time) => { kept = records.submit(lap, time); if (kept.ghost) showGhost(); };
  race.onLap = (st) => {
    const best = st.lastLap === st.bestLap;
    const notes = [kept?.record ? '個人紀錄！' : best ? '最快圈' : '', kept?.ghost && settings.ghost ? '新的幽靈車' : ''].filter(Boolean);
    flash([`第 ${st.lap} 圈`, formatTime(st.lastLap), ...notes].join('　'), best ? 'purple' : '');
    kept = null;
  };
  showGhost();
  views = race.cars.map((c) => {
    c.uid = uidCounter++;
    const v = new CarView(carTemplate, mats, c, settings.quality);
    if (c.isPlayer) v.setScreen(wheelScreen.texture);
    scene.add(v.root);
    return v;
  });
  if (watching) race.player.driver = new AIDriver(race, race.player, 0.97, 0.6);
  race.cars.forEach((c) => gameAudio.attach(c, c.isPlayer));
  rig.initialized = false;
  paused = false;
  setLights(0);
}

/** 計時賽開著幽靈車時，讓比賽跟紀錄裡那一圈比 */
function showGhost() {
  race.ghost = settings.ghost && race.mode === 'timetrial' ? records.ghost : null;
  if (race.ghost) ghostView.setTeam(race.ghost.team);
}

// ------------------------------------------------------------ 傾斜手機轉向
const TILT_WHY = {
  denied: '沒有取得感應器權限，已改回按鈕。',
  silent: '這裡讀不到手機的感應器，已改回按鈕。請用 Safari 或 Chrome 開遊戲連結。',
};
if (isTouch) {
  Input.tilt = new TiltSensor();
  let was = 'off';
  Input.tilt.onChange = (state) => {
    // 讀得到資料時才收起左右按鈕：不管哪裡出錯，都還有按鈕可以開
    $('#touch').classList.toggle('tilt', state === 'on');
    if (state === 'on') { Input.touch.left = Input.touch.right = false; for (const b of document.querySelectorAll('#touch .l button')) b.classList.remove('on'); }
    if (was === 'on' && state === 'silent') flash('讀不到傾斜資料，先用按鈕轉向');
    was = state;
  };
}
/** 啟動感應器，要在點按的當下呼叫。選項選「傾斜手機」以外時不做事 */
function startTilt() {
  if (!Input.tilt || settings.touchSteer !== 'tilt') return Promise.resolve('off');
  return Input.tilt.start();
}
function tiltForRace() { startTilt().then((s) => { if (TILT_WHY[s] && settings.touchSteer === 'tilt') flash(TILT_WHY[s]); }); }
function chooseSteer() {
  menu.phoneNote('');
  if (settings.touchSteer !== 'tilt') { if (Input.tilt) Input.tilt.stop(); return; }
  startTilt().then((s) => {
    if (!TILT_WHY[s]) return;
    Input.tilt.stop();
    settings.touchSteer = 'buttons';
    saveSettings();
    menu.phoneNote(TILT_WHY[s]);
  });
}

function startRace() {
  document.body.classList.toggle('watching', watching);
  rig.mode = watching ? 5 : settings.cameraMode; rig.shot = -1; rig.initialized = false;
  tiltForRace();
  audioCtx.resume();
  showScreen('hud');
  race.beginCountdown();
}

// ------------------------------------------------------------ 預熱
// three.js 預設在物件「第一次出現在畫面上」時才編譯 shader、上傳貼圖，比賽中每遇到一個新東西就會卡一下。
// 這裡在載入畫面時先把所有貼圖送上顯示卡、平行編譯所有 shader，再沿著賽道各畫幾張（陰影用的 shader 也會一起準備好）。
async function prewarm(textures) {
  setSolidShadow(scene);
  driverRig(views.find((v) => v.car === race.player));
  for (const t of Object.values(textures)) renderer.initTexture(t);
  // 編譯出來的 shader 跟「畫到哪裡」有關，要對著後製用的畫布編譯，不然比賽中還會再編一次
  if (composer) renderer.setRenderTarget(composer.rt);
  try { await renderer.compileAsync(scene, camera); } catch { renderer.compile(scene, camera); }
  renderer.setRenderTarget(null);
  warmHidden();
  const saved = camera.position.clone(), savedQ = camera.quaternion.clone();
  const n = track.count;
  for (let k = 0; k < 6; k++) {
    const i = Math.floor((k / 6) * n), j = track.wrap(i + 25);
    const a = track.center[i], b = track.center[j];
    camera.position.set(a.x, a.y + 4, a.z);
    camera.lookAt(b.x, b.y + 1, b.z);
    camera.updateMatrixWorld();
    veg.userData.update(camera.position);
    if (composer) composer.render(); else renderer.render(scene, camera);
    await new Promise((r) => setTimeout(r, 0));
  }
  camera.position.copy(saved); camera.quaternion.copy(savedQ);
}

/** 駕駛的手與後照鏡，換車才重建 */
function driverRig(pv) {
  if (driver && driver.view === pv) return;
  if (driver) driver.dispose();
  driver = new DriverRig(handsScene, pv, renderer);
}

/** 還沒出場的東西（衝線的旗子、幽靈車、每台車的遠近版本）先真的畫一次，出場那一刻才不會卡 */
function warmHidden() {
  const hidden = [], culled = [];
  scene.traverse((o) => {
    if (!o.visible) { hidden.push(o); o.visible = true; }
    if (o.isMesh && o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
  });
  if (composer) composer.render(); else renderer.render(scene, camera);
  if (settings.quality > 0) for (let i = 0; i < 2; i++) driver.mirrors(scene);
  for (const o of hidden) o.visible = false;
  for (const o of culled) o.frustumCulled = true;
}

// ------------------------------------------------------------ 畫質
let adaptive = new AdaptiveScale(), hinted = false, mirrorSkip = 0;
function pixelRatio() {
  const q = settings.quality, dpr = Math.min(devicePixelRatio || 1, 2);
  return (q === 0 ? Math.min(dpr, 1) * 0.85 : q === 1 ? Math.min(dpr, 1.5) : dpr) * adaptive.scale;
}
/** 比賽中跑不到 60 fps 就自動降解析度；降到底還是慢，提示玩家改低一級畫質（只提示一次） */
function adapt(ms) {
  if (paused || document.hidden || race.phase !== 'racing') { adaptive.reset(); return; }
  if (adaptive.frame(ms)) { renderer.setPixelRatio(pixelRatio()); resize(); }
  if (adaptive.floor && !hinted && settings.quality > 0) { hinted = true; flash('畫面偏慢，可以在設定把畫質調低一級'); }
}

function applyQuality() {
  const q = settings.quality;
  adaptive = new AdaptiveScale(); hinted = false;
  renderer.setPixelRatio(pixelRatio());
  sky.sun.castShadow = q > 0;
  const size = q > 1 ? 3072 : 2048; // 每層
  if (sky.sun.shadow.mapSize.x !== size) {
    sky.sun.shadow.mapSize.set(size, size);
    if (sky.sun.shadow.map) { sky.sun.shadow.map.dispose(); sky.sun.shadow.map = null; }
  }
  if (composer) composer.dispose();
  if (RAINY) {
    lamps.setQuality(q); warm.setQuality(q);
    if (rain) { spray.strands.mesh.removeFromParent(); rain.mesh.removeFromParent(); rain.dispose(); spray.mesh.removeFromParent(); spray.dispose(); }
    rain = new RainField(q); spray = new Spray(q);
    scene.add(rain.mesh, spray.strands.mesh);
    if (q === 0) scene.add(spray.mesh); // 低畫質沒有後製，水霧直接畫在場景裡
  }
  composer = q === 0 ? null : new FilmComposer(renderer, scene, camera, q, spray);
  renderer.toneMapping = q === 0 ? THREE.AgXToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = RAINY ? 1.5 : 1.05;
  resize();
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (composer) composer.setSize(w, h);
  if (smoke) smoke.setViewportHeight(h * renderer.getPixelRatio(), camera.fov);
}

// ------------------------------------------------------------ 主迴圈
const impacts = [];

// 效能計（按 F 開關）：幀率、最慢的一格，以及各部分花的時間，方便找出卡頓
const perf = {
  on: false, el: null, last: 0, n: 0, sum: 0, worst: 0, hitches: 0, parts: [0, 0, 0, 0], since: 0,
  toggle() {
    this.on = !this.on;
    if (!this.el) { this.el = document.createElement('div'); this.el.id = 'perf'; document.body.append(this.el); }
    this.el.hidden = !this.on;
  },
  frame(now, t0, t1, t2, t3, t4) {
    const ft = this.last ? now - this.last : 16.7;
    this.last = now;
    if (!this.on) return;
    this.n++; this.sum += ft; this.worst = Math.max(this.worst, ft);
    if (ft > 50) this.hitches++;
    const d = [t1 - t0, t2 - t1, t3 - t2, t4 - t3];
    for (let i = 0; i < 4; i++) this.parts[i] += d[i];
    if (now - this.since < 1000) return;
    const n = this.n;
    this.el.textContent = `${(1000 * n / (now - this.since)).toFixed(0)} fps  平均 ${(this.sum / n).toFixed(1)} ms  最慢 ${this.worst.toFixed(0)} ms  卡頓(>50ms) ${this.hitches}\n` +
      `物理＋鏡頭 ${(this.parts[0] / n).toFixed(2)}  特效/聲音 ${(this.parts[1] / n).toFixed(2)}  繪圖送出 ${(this.parts[2] / n).toFixed(2)}  介面 ${(this.parts[3] / n).toFixed(2)} ms\n` +
      `解析度 ${renderer.domElement.width}×${renderer.domElement.height}  draw calls ${renderer.info.render.calls}`;
    this.n = 0; this.sum = 0; this.worst = 0; this.parts.fill(0); this.since = now;
  },
};

function loop(now) {
  requestAnimationFrame(loop);
  const t0 = performance.now();
  renderer.info.reset();
  const real = Math.min(0.1, (now - lastTime) / 1000), dt = finish && !paused ? real * finish.scale : real, away = now - lastTime > 500; // away：剛從別的 App 回來
  adapt(now - lastTime);
  lastTime = now;
  Input.poll();
  const inRace = race.phase === 'countdown' || race.phase === 'racing';

  if (Input.pause && (inRace || paused)) togglePause();
  if (Input.tilt) Input.tilt.tick(inRace && !paused && !away);
  if (Input.key('KeyF') && !perf.held) perf.toggle();
  perf.held = Input.key('KeyF');
  if (!paused) {
    if (Input.camera && race.phase !== 'menu') { rig.next(); if (!watching) { settings.cameraMode = rig.mode; saveSettings(); } flash(CAMERA_MODES[rig.mode]); }
    if (Input.reset && race.phase === 'racing') race.resetCarToTrack(race.player);
    player.frame();
    race.update(dt);
    stepFinish(real);
  }
  rig.lookBack = Input.lookBack;
  setLights(race.phase === 'countdown' ? race.lightsOn : 0);

  const alpha = paused ? 1 : race.alpha;
  for (const v of views) v.update(alpha, camera.position);
  if (race.player) wheelScreen.update(race.player, performance.now(), race.hasDelta ? race.liveDelta : NaN);
  if (trackside && race.mode === 'race' && performance.now() - towerClock > 1000) {
    towerClock = performance.now();
    trackside.userData.tower.draw(race.states.map((s) => ({ code: TEAMS[s.car.team].code, color: TEAMS[s.car.team].primary })));
  }
  const pv = views.find((v) => v.car === race.player);
  if (race.phase === 'menu') rig.free = menu.free;
  if (!window.__camOverride) rig.update(dt, pv, race.player, race.phase, track, ground);
  if (RAINY) {
    const step = paused ? 0 : dt, cut = rig.cut || !!window.__camCut;
    rainTime.value += step;
    lamps.update(camera, pv.root.position); warm.update(pv.root.position); spray.strands.height = renderer.domElement.height;
    spray.update(step, views, camera, race.player, rig.mode < 4 && !finish && race.phase !== 'menu' && !window.__camOverride);
    rain.update(step, camera, renderer.domElement.height, cut);
  }
  veg.userData.update(camera.position);
  const seen = race.ghost && race.ghostTime >= 0 && poseAt(race.ghost, Math.max(0, race.ghostTime - (1 - alpha) * DT), ghostPose);
  ghostView.update(seen ? ghostPose : null, pv.root.position, camera.position);
  const t1 = performance.now();

  if (!paused) {
    const cp = camera.position;
    for (const c of race.cars) {
      const p = c.rootPos, dx = p.x - cp.x, dz = p.z - cp.z;
      if (dx * dx + dz * dz < 400 * 400) emitTireEffects(c, skid, smoke, dt, RAINY ? 0 : settings.quality); // 雨天沒有乾沙塵和胎煙
    }
    skid.flush();
    smoke.update(dt);
  }
  impacts.length = 0;
  if (!paused) for (const e of race.collisions.events) if (e.car === race.player) impacts.push(e);
  // 主畫面沒有自己的聲音：車子停在發車格怠速，不該讓引擎聲一直循環（和暫停一樣靜音，開賽時淡入）
  gameAudio.update(dt, camera, paused || race.phase === 'menu', impacts);
  smoke.setViewportHeight(innerHeight * renderer.getPixelRatio(), camera.fov);
  const t2 = performance.now();

  const cockpit = rig.mode === 3 && race.phase !== 'menu' && !finish;
  driverRig(pv);
  driver.update(cockpit || camera.position.distanceToSquared(pv.root.position) < 4.6 * 4.6);
  // 後照鏡：每格更新一面；電腦吃力時三格才更新一次
  if (cockpit && settings.quality > 0 && (adaptive.level < 2 || ++mirrorSkip % 3 === 0)) {
    // 鏡子裡的車很小，用簡化版畫就夠
    const near = views.filter((v) => v.level < 2), levels = near.map((v) => v.level);
    near.forEach((v) => v.setLevel(v === pv ? 1 : 2)); // 自己的車尾用中距離版
    driver.mirrors(scene);
    near.forEach((v, i) => v.setLevel(levels[i]));
  }
  if (composer && composer.frame) { composer.frame(dt, pv.root, cockpit && !window.__camOverride, rig.cut || window.__camCut, RAINY && race.phase !== 'menu' ? [0, 0, 0.9, 0.55, 0, rig.onboard ? 1 : 0][rig.mode] : 0); }
  if (composer) composer.render(); else renderer.render(scene, camera);
  const t3 = performance.now();

  updateHud(dt);
  perf.frame(now, t0, t1, t2, t3, performance.now());
  Input.endFrame();
}

// ------------------------------------------------------------ 介面
function showScreen(name) {
  for (const id of ['menu', 'hud', 'pause', 'results']) $('#' + id).classList.toggle('show', id === name || (name === 'pause' && id === 'hud'));
  $('#touch').classList.toggle('show', isTouch && (name === 'hud'));
  if (name === 'menu') menu.show();
}

function togglePause() {
  paused = !paused;
  showScreen(paused ? 'pause' : 'hud');
  if (paused) audioCtx.suspend(); else audioCtx.resume();
}

function flash(text, cls = '') {
  const m = $('#message');
  m.textContent = text;
  m.className = 'show ' + cls;
  msgTimer = 2.6;
}

function setupUI() {
  menu = new Menu({
    settings, tracks: TRACKS, trackId: TRACK.id, pickTrack: changeTrack, save: saveSettings, changed: onSettingChanged,
    weather: RAINY ? 'rain' : 'sun', pickWeather: (w) => changeTrack(TRACK.id, w),
    start: (timeTrial) => {
      if (watching || settings.timeTrial !== timeTrial) { watching = false; settings.timeTrial = timeTrial; saveSettings(); buildRace(); }
      startRace();
    },
    watch: () => {
      watching = true;
      const kept = settings.timeTrial; settings.timeTrial = false; buildRace(); settings.timeTrial = kept; // 看轉播一定是比賽，不改玩家的選擇
      startRace();
    },
    volume: (v) => gameAudio.setVolume(v),
    pad: (key, v) => { Input.pad[key] = v; },
    touch: isTouch,
    tilt: (v) => { if (Input.tilt) Input.tilt.sens = v; },
    best: () => (records.best ? formatTime(records.best) : ''),
  });

  $('#btn-resume').addEventListener('click', () => { tiltForRace(); togglePause(); });
  $('#btn-restart').addEventListener('click', () => { paused = false; audioCtx.resume(); buildRace(); startRace(); });
  $('#btn-menu').addEventListener('click', () => { paused = false; audioCtx.resume(); watching = false; buildRace(); showScreen('menu'); });
  $('#btn-again').addEventListener('click', () => { buildRace(); startRace(); });
  $('#btn-results-menu').addEventListener('click', () => { watching = false; buildRace(); showScreen('menu'); });

  // 觸控按鈕
  for (const b of document.querySelectorAll('#touch [data-t]')) {
    const k = b.dataset.t;
    const on = (e) => { e.preventDefault(); Input.touch[k] = true; b.classList.add('on'); };
    const off = (e) => { e.preventDefault(); Input.touch[k] = false; b.classList.remove('on'); };
    b.addEventListener('pointerdown', on);
    b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off);
    b.addEventListener('pointerleave', off);
  }
  $('#touch-pause').addEventListener('click', () => togglePause());
  $('#touch-cam').addEventListener('click', () => { rig.next(); if (!watching) { settings.cameraMode = rig.mode; saveSettings(); } flash(CAMERA_MODES[rig.mode]); });
  $('#hud-cam').textContent = CAMERA_MODES[rig.mode];
}

function onSettingChanged(key) {
  if (key === 'touchSteer') { chooseSteer(); return; }
  if (key === 'quality') { applyQuality(); warmHidden(); return; } // 在選單就把新畫質要用的東西準備好
  buildRace();
}

// ---- HUD
// 只在數值真的改變時才碰 DOM：每次改 DOM 都可能觸發樣式重算與重排，累積起來會造成卡頓。
const ledCount = 15;
const setText = (el, v) => { v = String(v); if (el._t !== v) { el._t = v; el.textContent = v; } };
const setClass = (el, v) => { if (el._c !== v) { el._c = v; el.className = v; } };
const setStyle = (el, prop, v) => { const k = '_s_' + prop; if (el[k] !== v) { el[k] = v; el.style[prop] = v; } };
let H = null;
function hudRefs() {
  const tyres = [...$('#tyres').children].map((d) => ({ d, b: d.querySelector('b'), i: d.querySelector('i'), s: d.querySelector('span') }));
  return {
    msg: $('#message'), leds: [...$('#leds').children], speed: $('#speed'), gear: $('#gear'), ers: $('#ers'), drs: $('#drs'), tc: $('#tc'), abs: $('#abs'),
    pedT: $('#pedal-t'), pedB: $('#pedal-b'), pos: $('#pos'), lap: $('#lap'), laptime: $('#laptime'), lastlap: $('#lastlap'), bestlap: $('#bestlap'),
    delta: $('#delta'), sectors: [...$('#sectors').children], tyres, standings: $('#standings'), rows: [], cam: $('#hud-cam'), countdown: $('#countdown'),
  };
}
function standingsRows(n) {
  // 名次表的列只建立一次，之後只改文字
  H.standings.textContent = '';
  H.rows = [];
  for (let i = 0; i < n; i++) {
    const li = document.createElement('li');
    const p = document.createElement('span'); p.className = 'p';
    const t = document.createElement('span'); t.className = 't';
    const nm = document.createElement('span'); nm.className = 'n';
    const g = document.createElement('span'); g.className = 'g';
    li.append(p, t, nm, g);
    H.standings.append(li);
    H.rows.push({ li, p, t, nm, g });
  }
}
function updateHud(dt) {
  if (!H) H = hudRefs();
  msgTimer -= dt;
  if (msgTimer <= 0) H.msg.classList.remove('show');
  if (race.phase === 'menu') return;
  const c = race.player, pt = c.powertrain, st = race.playerState;

  // 每個畫面：轉速燈、速度、檔位
  const lit = Math.round(invLerp(9000, 12100, pt.rpm) * ledCount);
  const blink = pt.rpm > 12000 && Math.floor(c.time * 12) % 2 ? ' blink' : '';
  for (let i = 0; i < ledCount; i++) setClass(H.leds[i], i < lit ? (i < 5 ? 'g' : i < 10 ? 'r' : 'b') + blink : '');
  setText(H.speed, Math.round(c.speedKmh));
  setText(H.gear, pt.gear < 0 ? 'R' : pt.gear === 0 ? 'N' : pt.gear);
  setStyle(H.ers, 'transform', `scaleX(${c.ersFraction.toFixed(3)})`);
  setClass(H.ers, pt.ersDeploying ? 'deploy' : pt.ersHarvesting ? 'harvest' : '');
  setClass(H.drs, c.drsOpen ? 'open' : c.drsAvailable ? 'avail' : '');
  setClass(H.tc, c.tcActivity > 0.05 || c.escActivity > 0.05 ? 'on' : '');
  setClass(H.abs, c.absActivity > 0.05 ? 'on' : '');
  setStyle(H.pedT, 'transform', `scaleY(${c.throttle.toFixed(2)})`);
  setStyle(H.pedB, 'transform', `scaleY(${c.brakeInput.toFixed(2)})`);
  drawMinimap();

  hudTimer -= dt;
  if (hudTimer > 0) return;
  hudTimer = 0.1;
  const n = race.states.length;
  if (race.mode === 'timetrial') setText(H.pos, '計時賽');
  else if (H.pos._t !== `P${st.position}/${n}`) { H.pos._t = `P${st.position}/${n}`; H.pos.innerHTML = `P${st.position}<small>/${n}</small>`; }
  setText(H.lap, race.mode === 'timetrial' ? `第 ${Math.max(1, st.lap)} 圈` : `第 ${Math.min(Math.max(1, st.lap), race.laps)} / ${race.laps} 圈`);
  const lapNow = race.phase === 'racing' && st.lap >= 1 ? race.time - st.lapStart : 0;
  setText(H.laptime, formatTime(lapNow));
  setText(H.lastlap, formatTime(st.lastLap));
  setText(H.bestlap, formatTime(st.bestLap));
  if (race.hasDelta) {
    setText(H.delta, (race.liveDelta >= 0 ? '+' : '−') + Math.abs(race.liveDelta).toFixed(2));
    setClass(H.delta, race.liveDelta >= 0 ? 'slow' : 'fast');
  } else { setText(H.delta, ''); setClass(H.delta, ''); }
  for (let i = 0; i < 3; i++) {
    const t = st.lastSectors[i];
    setText(H.sectors[i], t > 0 ? t.toFixed(3) : `S${i + 1}`);
    setClass(H.sectors[i], t > 0 && t <= st.bestSectors[i] + 1e-4 ? 'best' : t > 0 ? 'done' : '');
  }
  // 輪胎與煞車溫度（顏色以 2 度為單位變化就好）
  for (let i = 0; i < 4; i++) {
    const w = c.wheels[i], cell = H.tyres[i];
    const temp = Math.round(w.tire.temperature);
    setStyle(cell.d, 'background', tempColor(temp - (temp % 2), 70, 100, 130));
    setText(cell.b, temp + '°');
    const bt = Math.round(w.brakeTemp / 20) * 20;
    setStyle(cell.i, 'background', tempColor(bt, 200, 600, 1000));
    setText(cell.s, `${Math.round((1 - w.tire.wear) * 100)}%`);
  }
  // 名次塔：名次、隊色細條、3 字母代碼、與前車差距（比賽）或最快圈（計時賽）；列只建一次
  const rowsN = race.mode === 'race' ? n : 1;
  if (H.rows.length !== rowsN) standingsRows(rowsN);
  for (let i = 0; i < rowsN; i++) {
    const s = race.mode === 'race' ? race.states[i] : st, r = H.rows[i];
    const team = TEAMS[s.car.team];
    setClass(r.li, s.car.isPlayer ? 'me' : '');
    setText(r.p, race.mode === 'race' ? s.position : 1);
    setStyle(r.t, 'background', team.css || (team.css = `rgb(${team.primary.map((x) => Math.round(Math.pow(x, 1 / 2.2) * 255)).join(',')})`));
    setText(r.nm, team.code);
    setText(r.g, race.mode === 'race' ? intervalText(i) : formatTime(s.bestLap));
  }
  setText(H.cam, CAMERA_MODES[rig.mode]);
  setText(H.countdown, race.phase === 'countdown' && race.lightsOn <= 0 ? '準備' : '');
}

/** 與前一名的差距（名次塔用）；領先者顯示「領先」，完賽顯示總時間 */
function intervalText(i) {
  const s = race.states[i];
  if (s.finished) return formatTime(s.totalTime);
  if (i === 0) return '領先';
  const dp = race.states[0].progress - s.progress;
  if (dp > track.length) return `+${Math.floor(dp / track.length)} 圈`;
  const g = race.gapAhead(s); // 與前車的距離 ÷ 自己的速度
  return Number.isFinite(g) ? `+${g.toFixed(1)}` : '';
}

function tempColor(t, cold, ok, hot) {
  if (t < ok) { const k = invLerp(cold, ok, t); return `hsl(${210 - k * 90} 70% ${38 + k * 4}%)`; }
  const k = invLerp(ok, hot, t);
  return `hsl(${120 - k * 120} 70% 40%)`;
}

// ---- 小地圖
let mapScale, mapOff, mapBase;
function drawMinimapBase() {
  const cv = $('#minimap');
  const size = 180 * Math.min(2, devicePixelRatio || 1);
  cv.width = cv.height = size;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of track.center) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  mapScale = (size * 0.86) / Math.max(maxX - minX, maxZ - minZ);
  mapOff = { x: size / 2 - ((minX + maxX) / 2) * mapScale, z: size / 2 - ((minZ + maxZ) / 2) * mapScale };
  const off = document.createElement('canvas');
  off.width = off.height = size;
  const g = off.getContext('2d');
  g.lineJoin = 'round';
  const path = () => { g.beginPath(); track.center.forEach((p, i) => { const x = p.x * mapScale + mapOff.x, y = p.z * mapScale + mapOff.z; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); };
  path(); g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = size * 0.045; g.stroke();
  path(); g.strokeStyle = 'rgba(235,238,242,0.9)'; g.lineWidth = size * 0.018; g.stroke();
  // DRS 區
  g.strokeStyle = '#2fd16f'; g.lineWidth = size * 0.018;
  for (const [a, b] of track.drsZones) {
    g.beginPath();
    for (let i = a, k = 0; k < track.count; i = track.wrap(i + 1), k++) {
      const p = track.center[i];
      const x = p.x * mapScale + mapOff.x, y = p.z * mapScale + mapOff.z;
      k ? g.lineTo(x, y) : g.moveTo(x, y);
      if (i === b) break;
    }
    g.stroke();
  }
  // 起點
  const s = track.center[track.startIndex];
  g.fillStyle = '#fff';
  g.fillRect(s.x * mapScale + mapOff.x - 3, s.z * mapScale + mapOff.z - 6, 6, 12);
  mapBase = off;
}

function drawMinimap() {
  const cv = $('#minimap');
  const g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height);
  g.drawImage(mapBase, 0, 0);
  const r = cv.width * 0.022;
  for (const c of race.cars) {
    if (c.isPlayer) continue;
    const t = TEAMS[c.team];
    g.fillStyle = `rgb(${t.primary.map((x) => Math.round(Math.pow(x, 1 / 2.2) * 255)).join(',')})`;
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5;
    g.beginPath(); g.arc(c.rootPos.x * mapScale + mapOff.x, c.rootPos.z * mapScale + mapOff.z, r, 0, 7); g.fill(); g.stroke();
  }
  const p = race.player.rootPos;
  g.fillStyle = '#ff5a1f'; g.strokeStyle = '#fff'; g.lineWidth = 2;
  g.beginPath(); g.arc(p.x * mapScale + mapOff.x, p.z * mapScale + mapOff.z, r * 1.5, 0, 7); g.fill(); g.stroke();
}

// ---- 結果
function showResults() {
  resultsShown = true;
  const rows = race.states.map((s) => {
    let t;
    if (s.finished) t = s.position === 1 ? formatTime(s.totalTime) : `+${(s.totalTime - race.states[0].totalTime).toFixed(3)}`;
    else t = '未完賽';
    return `<tr class="${s.car.isPlayer ? 'me' : ''}"><td>${s.position}</td><td>${esc(s.car.driverName)}</td><td>${esc(TEAMS[s.car.team].name)}</td><td>${t}</td><td>${formatTime(s.bestLap)}</td></tr>`;
  }).join('');
  $('#results-body').innerHTML = rows;
  $('#results-title').textContent = race.playerState.position === 1 ? '冠軍！' : `第 ${race.playerState.position} 名完賽`;
  showScreen('results');
}

boot().catch((e) => {
  console.error(e);
  $('#load-label').textContent = '啟動失敗：' + e.message;
});
