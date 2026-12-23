// 預覽圖層疊起來的樣子：node tools/peek.mjs out.png [x,y,w,h] [倍率] [要略過的圖層,...]
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(import.meta.dirname, '..'), [out, box = '0,0,864,1152', scale = '1', skip = ''] = process.argv.slice(2);
const type = { '.js': 'text/javascript', '.html': 'text/html' };
const srv = http.createServer((q, r) => { const f = path.join(root, path.normalize(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': type[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f)); }).listen(0);
const b = await chromium.launch(), p = await b.newPage();
p.on('pageerror', (e) => console.log('錯誤', e.message)); p.on('console', (m) => m.type() === 'error' && console.log(m.text()));
await p.goto(`http://localhost:${srv.address().port}/art/page.html`); await p.waitForFunction('window.ready', null, { timeout: 10000 });
const [x, y, w, h] = box.split(',').map(Number), t = Date.now();
const url = await p.evaluate(([s, b, k]) => { window.sheet(s, b, k); return document.querySelector('canvas').toDataURL('image/png'); }, [+scale, { x, y, w, h }, skip.split(',')]);
fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64')); console.log(out, Date.now() - t, 'ms');
await b.close(); srv.close();
