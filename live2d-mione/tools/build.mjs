// 產生角色包：node tools/build.mjs [倍率] → character/mione/{rig.json,pack.json,parts/*.png,avatar.png}
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path';
import { parts as rig, zh, root as meta, expressions } from '../art/rig.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(import.meta.dirname, '..'), scale = +(process.argv[2] ?? 2.5), out = path.join(root, 'character/mione');
const type = { '.js': 'text/javascript', '.html': 'text/html' };
const srv = http.createServer((q, r) => { const f = path.join(root, path.normalize(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': type[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f)); }).listen(0);
const b = await chromium.launch(), p = await b.newPage();
p.on('pageerror', (e) => { console.error(e.message); process.exitCode = 1; });
await p.goto(`http://localhost:${srv.address().port}/art/page.html`); await p.waitForFunction('window.ready');
const drawn = await p.evaluate(async (s) => { const { layers } = await import('./layers.js'); return window.render(s).map((d, i) => ({ ...d, clip: layers()[i].clip })); }, scale);
const avatar = await p.evaluate(() => { window.sheet(1.6, { x: 272, y: 100, w: 320, h: 360 }, [], '#dfeaf0'); return document.querySelector('canvas').toDataURL('image/png'); });
await b.close(); srv.close();
const png = (u) => Buffer.from(u.split(',')[1], 'base64');
fs.mkdirSync(path.join(out, 'parts'), { recursive: true });
const missing = drawn.filter((d) => !rig[d.id]).map((d) => d.id).concat(Object.keys(rig).filter((k) => !drawn.some((d) => d.id === k)));
if (missing.length) throw new Error('圖層與綁定對不上：' + missing);
let bytes = 0;
const parts = drawn.map(({ id, bounds, png: u, clip }, zIndex) => {
  const { group, pivot, mesh, ...extra } = rig[id], buf = png(u); bytes += buf.length;
  fs.writeFileSync(path.join(out, 'parts', id + '.png'), buf);
  const r = (v) => Math.round(v * 100) / 100;
  return { id, name: id, nameZh: zh[id], group, zIndex, pivot, meshCols: mesh[0], meshRows: mesh[1], src: `./parts/${id}.png`, bounds: { x: r(bounds.x), y: r(bounds.y), w: r(bounds.w), h: r(bounds.h) }, visible: true, opacity: 1, ...(clip ? { clipBy: clip } : {}), ...extra };
});
fs.writeFileSync(path.join(out, 'rig.json'), JSON.stringify({ ...meta, expressions, parts }, null, 1));
fs.writeFileSync(path.join(out, 'avatar.png'), png(avatar));
console.log(`${parts.length} 個圖層，${(bytes / 1e6).toFixed(1)} MB`);
