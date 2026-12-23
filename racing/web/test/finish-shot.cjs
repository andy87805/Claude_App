// 衝線畫面（真的瀏覽器、固定時間步進）：直接把看轉播的車放到最後一圈終點前，拍照並檢查流程
//   node racing/web/test/finish-shot.cjs <資料夾> [畫質] [weather] [track] [網址] [watch|drive]
const { chromium } = require('playwright');
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const [out = 'finish', q = '0', weather = 'rain', track = 'apex', url = 'http://localhost:8765/index.html', how = 'watch'] = process.argv.slice(2);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
  page.setDefaultTimeout(120000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 1200)); });
  await page.addInitScript(([quality, weather, track]) => {
    localStorage.setItem('apex-formula-settings', JSON.stringify({ quality, weather, track }));
    let now = 0, cb = null; performance.now = () => now; window.requestAnimationFrame = (f) => { cb = f; return 1; };
    window.__tick = (n, draw) => { const r = __apex.renderer, real = r.render; for (let i = 0; i < n; i++) { if (!draw || i < n - 1) r.render = () => {}; now += 16.667; const f = cb; cb = null; f(now); r.render = real; } };
  }, [+q, weather, track]);
  await page.goto(url);
  await page.waitForFunction(() => window.__apex && document.querySelector('#menu.show'), null, { polling: 300 });
  await page.evaluate((how) => {
    document.querySelector(how === 'watch' ? '#btn-watch' : '#btn-start').click();
    window.__tick(8 * 60); const r = __apex.race;
    if (how !== 'watch') r.player.driver = new __apex.AIDriver(r, r.player, 0.97, 0.6);
    // 跑到第一圈快結束，再改成「這是最後一圈」
    for (let k = 0; k < 200 && !(r.playerState.lap >= 1 && __apex.track.length - r.playerState.s < 430 && r.playerState.s > 1000); k++) window.__tick(30);
    r.laps = r.playerState.lap;
  }, how);
  const state = () => page.evaluate(() => ({ s: Math.round(__apex.race.playerState.s), phase: __apex.race.phase, cut: document.body.classList.contains('finishing'), title: document.querySelector('#finish.show')?.textContent || '', res: !!document.querySelector('#results.show') }));
  const L = await page.evaluate(() => __apex.track.length);
  let shots = 0, before = false, slow = 0, prev = null, st;
  for (let k = 0; k < 400; k++) {
    await page.evaluate(() => window.__tick(6)); st = await state();
    if (st.cut && st.phase === 'racing') before = true;
    if (prev && st.cut) { const v = (st.s - prev.s + L) % L / 0.1; if (st.phase === 'finished' && v < 40) slow++; }
    const d = st.s > L / 2 ? st.s - L : st.s, marks = [-70, -8, 14, 32, 44, 60];
    if (st.cut && shots < marks.length && d >= marks[shots]) { while (shots < marks.length && d >= marks[shots]) shots++; await page.evaluate(() => { window.__tick(3); window.__tick(2, true); window.__tick(1, true); }); await page.screenshot({ path: path.join(out, `f${shots}.jpg`), type: 'jpeg', quality: 88 }); }
    prev = st; if (st.title) assert.match(st.title, /第 \d+ 名|冠軍/); if (st.res) break;
  }
  assert.equal(st.res, true, '最後要出現結果'); assert.equal(st.cut, false); assert.equal(before, how === 'watch', '看轉播提早切，自己開車過線才切'); assert.ok(slow >= 5, `過線有慢動作 ${slow}`);
  assert.deepEqual([...new Set(errors)], []); console.log(`ok ${how} ${weather} ${track}：鏡頭、慢動作、名次、結果（拍了 ${shots} 張）`);
  await b.close();
})().catch((e) => { console.error(String(e.stack || e).slice(0, 1500)); process.exit(1); });
