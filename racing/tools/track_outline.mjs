// 印出選單用的賽道輪廓（貼進 web/js/tracks.js）：node racing/tools/track_outline.mjs [apex|spielberg]
import { loadTrack } from '../web/test/util.mjs';

for (const id of process.argv[2] ? [process.argv[2]] : ['apex', 'spielberg']) {
  const { center: C, startIndex: s, count: n, step } = loadTrack(id);
  const xs = C.map((p) => p.x), zs = C.map((p) => p.z), x0 = Math.min(...xs), z0 = Math.min(...zs);
  const w = Math.max(...xs) - x0, h = Math.max(...zs) - z0, k = 100 / Math.max(w, h);
  const at = (p) => [(p.x - x0) * k, (p.z - z0) * k];
  const f = (v) => +v.toFixed(1);
  const pts = C.filter((_, i) => i % 14 === 0).map((p) => at(p).map(f).join(' '));
  const [a, b] = [at(C[s]), at(C[(s + 3) % n])], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = -(b[1] - a[1]) / l * 5, dy = (b[0] - a[0]) / l * 5;
  const y = C.map((p) => p.y);
  console.log(id, `${(n * step / 1000).toFixed(2)} 公里，高低差 ${Math.round(Math.max(...y) - Math.min(...y))} 公尺`);
  console.log(`    size: [${f(w * k)}, ${f(h * k)}],\n    outline: 'M${pts.join('L')}Z',\n    start: 'M${f(a[0] - dx)} ${f(a[1] - dy)}L${f(a[0] + dx)} ${f(a[1] + dy)}',`);
}
