// 共用雜訊貼圖（四個通道、可無縫重複）
import * as THREE from 'three';
let noiseTex = null;
export function noise() {
  if (noiseTex) return noiseTex;
  const n = 256, d = new Uint8Array(n * n * 4);
  let s = 12345;
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let ch = 0; ch < 4; ch++) {
    const out = new Float32Array(n * n);
    let amp = 1, tot = 0;
    for (const f of [8, 16, 32, 64, 128]) {
      const g = Float32Array.from({ length: f * f }, r);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = x * f / n, v = y * f / n, x0 = Math.floor(u), y0 = Math.floor(v);
        let a = u - x0, b = v - y0; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
        const G = (i, j) => g[(j % f) * f + (i % f)];
        out[y * n + x] += amp * ((G(x0, y0) * (1 - a) + G(x0 + 1, y0) * a) * (1 - b) + (G(x0, y0 + 1) * (1 - a) + G(x0 + 1, y0 + 1) * a) * b);
      }
      tot += amp; amp *= 0.55;
    }
    for (let i = 0; i < n * n; i++) d[i * 4 + ch] = Math.max(0, Math.min(255, ((out[i] / tot - 0.5) * 1.9 + 0.5) * 255));
  }
  noiseTex = new THREE.DataTexture(d, n, n);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true; noiseTex.needsUpdate = true;
  return noiseTex;
}
