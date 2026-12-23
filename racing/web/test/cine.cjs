// 照固定的時間步進跑「看轉播」，在指定秒數拍照（跟電腦快慢無關，軟體算圖也能看到正確的水霧與鏡頭）
//   node racing/web/test/cine.cjs <輸出資料夾> [畫質] [weather] [track] [秒數,秒數…] [網址] [視窗寬x高] [視角]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [out = 'cine', q = '2', weather = 'rain', track = 'apex', times = '14,18,23,27,32,37', url = 'http://localhost:8765/index.html', size = '1280x720', mode = ''] = process.argv.slice(2);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const [w, h] = size.split('x').map(Number);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: w, height: h } }), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || /THREE.*(Shader|Error)/.test(m.text())) errors.push(m.text().slice(0, 1500)); });
  await page.addInitScript(([quality, weather, track]) => {
    localStorage.setItem('apex-formula-settings', JSON.stringify({ quality, weather, track }));
    let now = 0, cb = null, sd = 777; window.__reseed = () => { sd = 777; }; performance.now = () => now; Math.random = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; }; // 亂數固定，改版前後的照片才能逐張比對
    window.requestAnimationFrame = (f) => { cb = f; return 1; };
    window.__tick = (n, ms, draw) => { const r = __apex.renderer, real = r.render;
      for (let i = 0; i < n; i++) { if (!draw || i < n - 1) r.render = () => {}; now += ms; const f = cb; cb = null; f(now); delete r.render; if (r.render !== real) r.render = real; } };
  }, [+q, weather, track]);
  await page.goto(url);
  await page.waitForFunction(() => window.__apex && document.querySelector('#menu.show'), null, { timeout: 400000, polling: 500 });
  await page.evaluate(() => window.__tick(2, 33, true));
  await page.screenshot({ path: path.join(out, 'menu.jpg'), type: 'jpeg', quality: 88 });
  await page.evaluate(() => { window.__reseed(); document.querySelector('#btn-watch').click(); });
  if (mode !== '') await page.evaluate((m) => { __apex.rig.mode = m; }, +mode); // 換成指定視角（0 追車、3 座艙…）
  let t = 0;
  for (const s of times.split(',').map(Number)) {
    await page.evaluate((n) => window.__tick(n, 16.667, false), Math.max(1, Math.round((s - t) * 60) - 6)); t = s;
    await page.evaluate(() => window.__tick(4, 16.667, false) || window.__tick(1, 16.667, true) || window.__tick(1, 16.667, true));
    await page.screenshot({ path: path.join(out, `t${String(s).padStart(3, '0')}.jpg`), type: 'jpeg', quality: 88 });
    console.log(s, await page.evaluate(() => `shot ${__apex.rig.shot} ${Math.round(__apex.race.player.speed * 3.6)} km/h`));
  }
  if (errors.length) console.log('ERRORS\n' + [...new Set(errors)].slice(0, 6).join('\n'));
  await b.close();
})();
