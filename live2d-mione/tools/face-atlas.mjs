// 把五官輸出成 3D 角色用的貼圖：node tools/face-atlas.mjs 臉.webp 遮罩.webp
// 臉（不透明）橫排：平常、眨眼、開心、專注、難過；直排：底層（膚色、腮紅、鼻、嘴、眼白）、上層（睫毛、眉）、完整的臉、虹膜（只有第一格）
// 遮罩橫排同上：R＝上層、G＝眼白、B＝虹膜
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path'; import { buildSync } from 'esbuild';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(import.meta.dirname, '..'), [out, maskOut] = process.argv.slice(2), SKIN = '#fddccb'; // 膚色與遊戲名單的 skin 相同
export const BOX = { x: 372, y: 138, size: 120 }, CELL = 512; // 取畫布上的哪一塊
const MOODS = [
  { expression: 'calm' },
  { expression: 'calm', ParamEyeLOpen: 0, ParamEyeROpen: 0 },
  { expression: 'laugh' },
  { expression: 'calm', ParamEyeLOpen: 0.88, ParamEyeROpen: 0.88, ParamBrowLY: -0.45, ParamBrowRY: -0.45, ParamBrowLAngle: 1, ParamBrowRAngle: 1, ParamBrowLForm: -0.3, ParamBrowRForm: -0.3, ParamMouthForm: -0.25, ParamCheek: 0.1 },
  { expression: 'sad' },
];
const LAYERS = [/^(blush|nose|mouth_.*|eye_[LR]_sclera)$/, /^(eye_[LR]_(lashes_.*|crease|closed)|brow_[LR])$/, /^eye_[LR]_sclera$/];
const js = buildSync({ stdin: { contents: "export { createPlayer, parseRigManifest } from 'banana-live2d-player'", resolveDir: root }, bundle: true, format: 'esm', write: false, platform: 'browser' }).outputFiles[0].text;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/') return r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><body style="margin:0">');
  if (u === '/player.js') return r.writeHead(200, { 'content-type': 'text/javascript' }).end(js);
  const f = path.join(root, path.normalize(u)); if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end(); r.writeHead(200).end(fs.readFileSync(f));
}).listen(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage();
p.on('pageerror', (e) => { process.exitCode = 1; console.log('錯誤', e.message); });
await p.goto(`http://localhost:${srv.address().port}/`);
const { render } = await import('../art/rig.js');
const [atlas, mask] = await p.evaluate(async ({ BOX, CELL, MOODS, LAYERS, SKIN, render }) => {
  const { createPlayer, parseRigManifest } = await import('/player.js');
  const rig = await (await fetch('/character/mione/rig.json')).json(); for (const q of rig.parts) q.src = q.src.replace('./', '/character/mione/');
  const s = CELL / BOX.size, N = 1280, fit = N / 1152; // 引擎最多放大 4 倍，所以用較大的畫布再裁
  const c = document.createElement('canvas'); c.style.cssText = `width:${N}px;height:${N}px;display:block`; c.width = c.height = N; document.body.append(c);
  const pl = await createPlayer(c, { manifest: parseRigManifest(rig, 'mione'), renderConfig: render, autoPlay: false, autoBlink: false, autoBreath: false, cursorFollow: false, renderOptions: { backgroundStyle: 'transparent' } });
  pl.setView({ zoom: s / fit, panX: (864 * s - 2 * BOX.x * s) / N - 1, panY: 1 - (1152 * s - 2 * BOX.y * s) / N });
  const mk = (w, h) => { const o = document.createElement('canvas'); o.width = w; o.height = h; return [o, o.getContext('2d')]; };
  const [o, g] = mk(CELL * MOODS.length, CELL * LAYERS.length);
  LAYERS.forEach((src, j) => {
    const re = new RegExp(src);
    for (const q of rig.parts) pl.setPartState(q.id, { visible: re.test(q.id) });
    MOODS.forEach(({ expression, ...prm }, i) => { pl.clearParamOverrides(); pl.setExpression(expression); pl.setParams(prm); for (let k = 0; k < 90; k++) pl.step(1 / 30, k / 30); g.drawImage(c, 0, 0, CELL, CELL, i * CELL, j * CELL, CELL, CELL); });
  });
  const [o2, h] = mk(CELL, CELL);
  for (const q of rig.parts) if (/^eye_[LR]_(iris|highlight_.*)$/.test(q.id)) { const im = new Image(); im.src = q.src; await im.decode(); h.drawImage(im, (q.bounds.x - BOX.x) * s, (q.bounds.y - BOX.y) * s, q.bounds.w * s, q.bounds.h * s); }
  const n = MOODS.length, [face, F] = mk(CELL * n, CELL * 4), [mask, M] = mk(CELL * n, CELL), cell = (i, j) => [i * CELL, j * CELL, CELL, CELL];
  F.fillStyle = SKIN; F.fillRect(0, 0, face.width, face.height); F.fillStyle = '#6a2a34'; F.fillRect(0, CELL, face.width, CELL); F.fillStyle = '#14263c'; F.fillRect(...cell(0, 3));
  F.drawImage(o2, ...cell(0, 3));
  const alpha = (src, ...r) => { const [t, c2] = mk(CELL, CELL); c2.drawImage(src, ...r, 0, 0, CELL, CELL); return c2.getImageData(0, 0, CELL, CELL).data; };
  for (let i = 0; i < n; i++) {
    F.drawImage(o, ...cell(i, 0), ...cell(i, 0)); F.drawImage(o, ...cell(i, 1), ...cell(i, 1));
    const m = M.createImageData(CELL, CELL), [R, G, B] = [alpha(o, ...cell(i, 1)), alpha(o, ...cell(i, 2)), alpha(o2, ...cell(0, 0))];
    for (let k = 0; k < m.data.length; k += 4) { m.data[k] = R[k + 3]; m.data[k + 1] = G[k + 3]; m.data[k + 2] = B[k + 3]; m.data[k + 3] = 255; }
    M.putImageData(m, i * CELL, 0);
    const [eye, e] = mk(CELL, CELL); e.drawImage(o2, 0, 0); e.globalCompositeOperation = 'destination-in'; e.drawImage(o, ...cell(i, 2), 0, 0, CELL, CELL);
    F.drawImage(o, ...cell(i, 0), ...cell(i, 2)); F.drawImage(eye, ...cell(i, 2)); F.drawImage(o, ...cell(i, 1), ...cell(i, 2));
  }
  return [face, mask].map((x) => x.toDataURL('image/webp', 1));
}, { BOX, CELL, MOODS, LAYERS: LAYERS.map((r) => r.source), SKIN, render });
for (const [f, u] of [[out, atlas], [maskOut, mask]]) fs.writeFileSync(f, Buffer.from(u.split(',')[1], 'base64'));
await b.close(); srv.close();
