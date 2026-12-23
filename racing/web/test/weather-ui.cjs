// 天氣與看轉播（真的瀏覽器）：切雨夜會重新載入並記住、看轉播由電腦開車、回選單後恢復、晴天沒有雨夜的東西。需要本機伺服器。
//   node racing/web/test/weather-ui.cjs [網址]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 640, height: 400 } }), errors = [];
  page.setDefaultTimeout(90000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)); });
  await page.addInitScript(() => { if (!localStorage.getItem('apex-formula-settings')) localStorage.setItem('apex-formula-settings', JSON.stringify({ quality: 0, cameraMode: 0 })); });
  const ready = () => page.waitForFunction(() => window.__apex && document.querySelector('#menu.show'));
  const has = (n) => page.evaluate((k) => { let r = false; __apex.scene.traverse((o) => { if (o.name === k) r = true; }); return r; }, n);
  await page.goto(url); await ready();
  assert.equal(await has('Rain'), false); assert.equal(await has('Lamps'), false); assert.equal(await has('NoseLight'), false); console.log('ok 晴天沒有雨夜的東西');
  await page.evaluate(() => { window.__old = 1; document.querySelector('[data-weather=rain]').click(); });
  await page.waitForFunction(() => !window.__old && window.__apex && document.querySelector('#menu.show'));
  assert.equal(await page.getAttribute('[data-weather=rain]', 'aria-pressed'), 'true');
  for (const n of ['Rain', 'Lamps', 'NoseLight', 'Spray']) assert.equal(await has(n), true, n);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('apex-formula-settings')).weather), 'rain'); console.log('ok 切到雨夜並記住');
  await page.evaluate(() => document.querySelector('#btn-watch').click());
  await page.waitForFunction(() => __apex.race.phase === 'racing' && __apex.race.player.speed > 15);
  const w = await page.evaluate(() => ({ mode: __apex.rig.mode, saved: JSON.parse(localStorage.getItem('apex-formula-settings')).cameraMode, hud: getComputedStyle(document.querySelector('.cluster')).display, n: __apex.race.cars.length }));
  assert.deepEqual(w, { mode: 5, saved: 0, hud: 'none', n: 10 }); console.log('ok 看轉播：電腦開車、導播鏡頭、儀表收起');
  await page.keyboard.press('Escape'); await page.waitForSelector('#pause.show');
  await page.evaluate(() => document.querySelector('#btn-menu').click()); await ready();
  await page.evaluate(() => document.querySelector('#btn-start').click());
  await page.waitForFunction(() => __apex.race.phase !== 'menu');
  const s = await page.evaluate(() => ({ mode: __apex.rig.mode, watching: document.body.classList.contains('watching') }));
  assert.deepEqual(s, { mode: 0, watching: false }); console.log('ok 之後自己開車，視角與儀表恢復');
  assert.deepEqual(errors, []); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
