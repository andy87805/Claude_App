// 量測發車格（全車最近、最忙的地方）追車與座艙視角的 draw calls，含陰影與後照鏡（每格的繪圖指令數）。
// 用法：node test/drawcalls.cjs [quality=1] [上限=560] [url]
const { chromium } = require('playwright');

const [quality = '1', limit = '560', url = 'http://localhost:8765/index.html'] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((q) => { localStorage.setItem('apex-formula-settings', JSON.stringify({ quality: q })); }, +quality);
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#menu.show'), null, { timeout: 90000, polling: 200 });
  // 自己控制時間（軟體繪圖很慢，等真實時間會逾時）；只有最後一格真的畫
  await page.evaluate(() => {
    let t = performance.now();
    const Q = [];
    window.requestAnimationFrame = (f) => Q.push(f);
    performance.now = () => t;
    window.__adv = (n) => { for (let i = 0; i < n; i++) { t += 16.7; Q.splice(0).forEach((f) => f(t)); } };
  });
  await page.waitForTimeout(1500);
  const samples = {};
  for (const [name, mode] of [['追車', 0], ['座艙', 3]]) {
    samples[name] = await page.evaluate((mode) => {
      if (__apex.race.phase === 'menu') document.querySelector('#btn-start').click();
      window.__camOverride = false; __apex.rig.mode = mode;
      window.__adv(4);
      return __apex.renderer.info.render.calls;
    }, mode);
  }
  // 各部分佔多少：把它藏起來，看少了幾次
  const parts = await page.evaluate(() => {
    const out = {}, total = __apex.renderer.info.render.calls;
    const G = {};
    for (const o of __apex.scene.children) { const k = o.name || o.type; (G[k] ??= []).push(o); }
    for (const [k, list] of Object.entries(G)) {
      const vis = list.map((o) => o.visible);
      if (/Light/.test(k)) continue;
      list.forEach((o) => { o.visible = false; });
      window.__adv(2);
      const d = total - __apex.renderer.info.render.calls;
      list.forEach((o, i) => { o.visible = vis[i]; });
      if (d > 3) out[k] = d;
    }
    return out;
  });
  await browser.close();
  const max = Math.max(...Object.values(samples));
  console.log(`quality ${quality}：draw calls ${JSON.stringify(samples)}（最多 ${max}，上限 ${limit}）`);
  console.log('各部分', JSON.stringify(parts));
  if (errors.length) console.log('頁面錯誤：\n' + errors.join('\n'));
  const ok = max <= +limit && !errors.length;
  console.log(ok ? '全部通過' : '失敗');
  process.exit(ok ? 0 : 1);
})();
