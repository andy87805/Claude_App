// 駕駛的手臂（跟著方向盤）與會動的後視鏡：只有玩家車
import * as THREE from 'three';
import { setSolidShadow } from '../scene.js';

const cache = {}; // 手套與衣袖的材質：每場比賽重複使用，換場時才不用重新編譯

export class DriverRig {
  constructor(scene, view, renderer) {
    const wheel = view.steering; this.view = view; this.wheel = wheel; this.arms = [];
    const M = { GloveBack: [0x14181f, 0.82], GlovePalm: [0x5b574f, 0.9], GloveTrim: [0xb8480a, 0.75], Suit: [0x0c1420, 0.95] };
    const mk = (n) => { const [c, r] = M[n.split('.')[0]] || M.Suit; const m = new THREE.MeshPhysicalMaterial({ color: c, roughness: r, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.12, 0.13, 0.15) });
      weave(m, n.startsWith('Suit') ? 700 : 900); return m; };
    const src = scene.clone(true);
    src.traverse((o) => { if (o.isMesh) { const n = o.material.name.split('.')[0]; o.material = cache[n] || (cache[n] = mk(n)); o.castShadow = false; o.receiveShadow = true; } });
    setSolidShadow(src);
    for (const side of [1, -1]) {
      const g = src.getObjectByName(side > 0 ? 'Glove_R' : 'Glove_L'); g.removeFromParent(); wheel.add(g);
      const a = src.getObjectByName('Forearm').clone(true); view.root.add(a);
      this.arms.push({ side, a, g, elbow: new THREE.Vector3(0.265 * side, 0.36, -0.42) });
    }
    // 後視鏡：兩面各畫一次車後的畫面（小解析度、兩邊輪流更新）
    this.renderer = renderer; this.k = 0; this.mir = [];
    const ctx = (sx) => {
      const rt = new THREE.WebGLRenderTarget(320, 124, { type: THREE.HalfFloatType });
      const cam = new THREE.PerspectiveCamera(17, 320 / 124, 1.5, 1500);
      const g = new THREE.PlaneGeometry(0.128, 0.0495); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: rt.texture, color: 0xc4ccd4, fog: false }));
      m.position.set(0.50 * sx, 0.73, -0.8795); view.root.add(m);
      return { rt, cam, m, sx };
    };
    for (const sx of [1, -1]) this.mir.push(ctx(sx));
  }

  /** 畫後視鏡（座艙視角才需要） */
  mirrors(scene) {
    const { rt, cam, m, sx } = this.mir[this.k++ % 2], r = this.renderer, root = this.view.root;
    cam.position.copy(root.localToWorld(new THREE.Vector3(0.62 * sx, 0.8, 0.2)));
    cam.up.set(0, 1, 0).applyQuaternion(root.quaternion);
    cam.lookAt(root.localToWorld(new THREE.Vector3(1.9 * sx, 0.9, 20)));
    const au = r.shadowMap.autoUpdate, old = r.getRenderTarget(); r.shadowMap.autoUpdate = false; m.visible = false;
    if (!this.skip) { this.skip = []; scene.traverse((o) => { if (o.name === 'Prop_FencePanel') this.skip.push(o); }); } // 鏡子裡看不清楚的圍網不畫
    for (const o of this.skip) o.visible = false;
    r.setRenderTarget(rt); r.clear(); r.render(scene, cam); r.setRenderTarget(old); r.shadowMap.autoUpdate = au; m.visible = true;
    for (const o of this.skip) o.visible = true;
  }

  dispose() { for (const { rt } of this.mir) rt.dispose(); }


  /** close：鏡頭近到看得出手指。不是的話換成簡單的手臂，少畫 10 萬面 */
  update(close = true) {
    if (this.low === undefined) this.low = this.view.root.getObjectByName('DriverArms') || null;
    if (this.low) this.low.visible = !close;
    for (const { a, g } of this.arms) a.visible = g.visible = close || !this.low;
    if (!close && this.low) return;
    const v = this.w || (this.w = new THREE.Vector3()), r = this.view.root;
    r.updateMatrixWorld();
    for (const { side, a, elbow } of this.arms) {
      v.set(0.186 * side, -0.100, 0.160); this.wheel.localToWorld(v); r.worldToLocal(v);
      a.position.copy(v); const d = v.clone().sub(elbow); a.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
    }
  }
}
function weave(m, f) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;')
      .replace('#include <map_fragment>', `float wv = sin( ( vO.x + vO.z ) * ${f}.0 * 2.0 ) * sin( ( vO.y + vO.z * 0.7 - vO.x * 0.7 ) * ${f}.0 * 2.0 ); wv *= 1.0 - smoothstep( 0.6, 2.0, fwidth( vO.x + vO.y + vO.z ) * ${f}.0 * 2.0 ); diffuseColor.rgb *= 1.0 + 0.28 * wv;`);
  };
  m.customProgramCacheKey = () => 'weave' + f;
}
