// 在引擎裡擺姿勢並截圖：node tools/pose.mjs out.png '[{"ParamAngleX":30},...]' [每列幾格] [zoom,panX,panY] [格寬,格高] [覆寫 rig] [render 設定]
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path'; import { buildSync } from 'esbuild';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(import.meta.dirname, '..'), [out, poses, cols = '4', view = '1,0,0', cell = '432,576', patch = '{}', render = '{}'] = process.argv.slice(2);
const js = buildSync({ stdin: { contents: "export { createPlayer, parseRigManifest } from 'banana-live2d-player'", resolveDir: root }, bundle: true, format: 'esm', write: false, platform: 'browser' }).outputFiles[0].text;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/') return r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><body style="margin:0;background:#cfe0ea">');
  if (u === '/player.js') return r.writeHead(200, { 'content-type': 'text/javascript' }).end(js);
  const f = path.join(root, path.normalize(u)); if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end(); r.writeHead(200).end(fs.readFileSync(f));
}).listen(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage();
let bad = 0; p.on('pageerror', (e) => { bad++; console.log('錯誤', e.message); }); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text()) && console.log(m.type(), m.text().slice(0, 300)));
await p.goto(`http://localhost:${srv.address().port}/`);
const [cw, ch] = cell.split(',').map(Number), [zoom, panX, panY] = view.split(',').map(Number);
const url = await p.evaluate(async ({ poses, cols, cw, ch, zoom, panX, panY, patch, render }) => {
  const { createPlayer, parseRigManifest } = await import('/player.js');
  const rig = { ...await (await fetch('/character/mione/rig.json')).json(), ...patch }; for (const q of rig.parts) q.src = q.src.replace('./', '/character/mione/');
  const c = document.createElement('canvas'); c.style.cssText = `width:${cw}px;height:${ch}px;display:block`; c.width = cw; c.height = ch; document.body.append(c);
  const pl = await createPlayer(c, { manifest: parseRigManifest(rig, 'mione'), ...(Object.keys(render).length ? { renderConfig: render } : {}), autoPlay: false, autoBlink: false, autoBreath: false, cursorFollow: false, view: { zoom, panX, panY }, renderOptions: { backgroundStyle: 'transparent' } });
  const o = document.createElement('canvas'); o.width = cols * cw; o.height = Math.ceil(poses.length / cols) * ch; const g = o.getContext('2d'); g.fillStyle = '#cfe0ea'; g.fillRect(0, 0, o.width, o.height);
  poses.forEach((q, i) => { const { expression, settle = 90, ...prm } = q; pl.clearParamOverrides(); pl.setExpression(expression ?? null); pl.setParams(prm); for (let k = 0; k < settle; k++) pl.step(1 / 30, (i * 200 + k) / 30); g.drawImage(c, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch); });
  return o.toDataURL('image/png');
}, { poses: JSON.parse(poses), cols: +cols, cw, ch, zoom, panX, panY, patch: JSON.parse(patch), render: JSON.parse(render) });
fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64')); await b.close(); srv.close(); if (bad) process.exitCode = 1;
