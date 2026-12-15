// 遊戲進入點（第 1 步：確認渲染器能啟動）
import * as THREE from 'three';

const canvas = document.getElementById('game');
const ui = document.getElementById('ui');

const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
await renderer.init();

const scene = new THREE.Scene();
scene.background = new THREE.Color('#ffe9b0');
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 1.5, 4);
camera.lookAt(0, 0, 0);
scene.add(new THREE.HemisphereLight('#ffffff', '#c08a4a', 1.2));
const sun = new THREE.DirectionalLight('#ffffff', 2);
sun.position.set(3, 5, 2);
scene.add(sun);
const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshToonMaterial({ color: '#2f9e6b' }));
scene.add(cube);

const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
ui.dataset.backend = backend;
ui.textContent = `繪圖後端：${backend}`;

renderer.setAnimationLoop((t) => {
  cube.rotation.set(t / 1000, t / 1400, 0);
  renderer.render(scene, camera);
  window.__volleyReady = true;
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
