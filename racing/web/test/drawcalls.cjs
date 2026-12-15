// 量測發車格、追車視角的 draw calls（每格的繪圖指令數）。
// 用法：node test/drawcalls.cjs [quality=1] [上限=350] [url]
const { chromium } = require('playwright');

const [quality = '1', limit = '350', url = 'http://localhost:8765/index.html'] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((q) => { localStorage.setItem('apex-formula-settings', JSON.stringify({ quality: q })); }, +quality);
  await page.goto(url);
  await page.waitForSelector('#menu.show', { timeout: 240000 });
  await page.click('#btn-start');
  await page.waitForTimeout(3000);
  await page.evaluate(() => { window.__camOverride = false; __apex.rig.mode = 0; });
  await page.waitForTimeout(1500);
  const samples = [];
  for (let i = 0; i < 5; i++) {
    samples.push(await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(__apex.renderer.info.render.calls)))));
    await page.waitForTimeout(200);
  }
  await browser.close();
  const max = Math.max(...samples);
  console.log(`quality ${quality}：draw calls ${samples.join(', ')}（最多 ${max}，上限 ${limit}）`);
  if (errors.length) console.log('頁面錯誤：\n' + errors.join('\n'));
  const ok = max <= +limit && !errors.length;
  console.log(ok ? '全部通過' : '失敗');
  process.exit(ok ? 0 : 1);
})();
