// 組出可以直接放上網的展示頁：dist/site（引擎原檔照抄，圖層轉成 WebP）
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { render } from '../art/rig.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url), out = new URL('dist/site/', root), engine = new URL('node_modules/banana-live2d-player/', root);
await rm(out, { recursive: true, force: true });
await mkdir(new URL('mione/parts/', out), { recursive: true }); await mkdir(new URL('player/', out), { recursive: true });
for (const f of ['index.html', 'app.js']) await cp(new URL('viewer/' + f, root), new URL(f, out));
const seen = new Set(), take = async (f) => {
  if (seen.has(f)) return; seen.add(f);
  const code = await readFile(new URL('dist/' + f, engine), 'utf8'); await writeFile(new URL('player/' + f, out), code);
  for (const m of code.matchAll(/from\s*"\.\/([^"]+\.js)"/g)) await take(m[1]);
};
await take('index.js'); await take('lipsync.js');
await writeFile(new URL('player/LICENSE.txt', out), await readFile(new URL('LICENSE.md', engine)));
const rig = JSON.parse(await readFile(new URL('character/mione/rig.json', root)));
const browser = await chromium.launch(), page = await browser.newPage(); let bytes = 0;
for (const p of rig.parts) {
  const png = await readFile(new URL('character/mione/' + p.src.slice(2), root));
  const webp = await page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/webp', 0.93).split(',')[1];
  }, png.toString('base64'));
  p.src = p.src.replace('.png', '.webp'); const data = Buffer.from(webp, 'base64'); bytes += data.length;
  await writeFile(new URL('mione/' + p.src.slice(2), out), data);
}
await browser.close();
await writeFile(new URL('mione/rig.json', out), JSON.stringify(rig, null, 1)); await writeFile(new URL('mione/render.json', out), JSON.stringify(render));
console.log(`dist/site：${rig.parts.length} 張圖層 ${(bytes / 1e6).toFixed(1)} MB，引擎檔 ${[...seen].join(', ')}`);
