// 雨夜緊跟前車時看不看得到賽道（真的瀏覽器）：把玩家固定在前車後方，比較有、沒有水霧時，路面還透出多少
//   node racing/web/test/follow-view.cjs <資料夾> [畫質] [視角] [車距] [最低保留%] [網址] [起跑後秒數]
const { chromium } = require('playwright');
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const [out = 'follow', q = '1', mode = '3', gap = '12', min = '60', url = 'http://localhost:8765/index.html', times = '6,9,13,18'] = process.argv.slice(2);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
  page.setDefaultTimeout(110000);
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 900)); });
  await page.addInitScript((quality) => {
    localStorage.setItem('apex-formula-settings', JSON.stringify({ quality, weather: 'rain', track: 'apex' }));
    let now = 0, cb = null; performance.now = () => now; window.requestAnimationFrame = (f) => { cb = f; return 1; };
    window.__step = (ms, draw) => { const r = __apex.renderer, real = r.render; if (!draw) r.render = () => {}; now += ms; const f = cb; cb = null; f(now); r.render = real; };
  }, +q);
  await page.goto(url);
  await page.waitForFunction(() => window.__apex && document.querySelector('#menu.show'), null, { polling: 300 });
  const r = await page.evaluate(async ([mode, gap, times]) => {
    document.querySelector('#btn-watch').click(); __apex.rig.mode = mode;
    const race = __apex.race, me = race.player, F = new __apex.THREE.Vector3(), res = [];
    const c = document.querySelector('#game'), g = document.createElement('canvas'); g.width = 320; g.height = 180; const x = g.getContext('2d', { willReadFrequently: true });
    // 只量地平線一帶：下一個彎、護欄、前面的車都在這裡，最容易被霧牆蓋掉
    const grab = () => { x.drawImage(c, 0, 0, 320, 180); const d = x.getImageData(105, mode === 3 ? 86 : 76, 110, 18).data, v = []; for (let i = 0; i < d.length; i += 4) v.push(d[i] * 0.21 + d[i + 1] * 0.72 + d[i + 2] * 0.07); return v; };
    let lead = null, t = 0;
    const glue = () => { const a = lead.body, m = me.body; F.set(0, 0, -1).applyQuaternion(a.q); for (const k of 'xyz') { m.pos[k] = a.pos[k] - F[k] * gap; m.v[k] = a.v[k]; } for (const k of 'xyzw') m.q[k] = a.q[k]; };
    while (race.phase !== 'racing') __step(16.667);
    for (const at of times) {
      for (; t < at; t += 1 / 60) {
        // 跟在第五名後面：前面有一整串車的水霧
        if (t > at - 3) { lead = lead || race.states.filter((s) => s.car !== me).sort((a, b) => a.position - b.position)[4].car; glue(); }
        __step(16.667);
      }
      const spray = __apex.spray, all = [spray.mesh, spray.strands && spray.strands.mesh].filter(Boolean);
      __step(0, true); const wet = grab(), url = c.toDataURL('image/jpeg', 0.9);
      all.forEach((m) => { m.visible = false; }); __step(0, true); const clear = grab(), url2 = c.toDataURL('image/jpeg', 0.9); all.forEach((m) => { m.visible = true; });
      // 保留率：有霧對無霧做直線擬合，斜率就是「路面本身還透出多少」，截距是霧蓋上去的亮度
      const n = wet.length, mw = wet.reduce((a, b) => a + b) / n, mc = clear.reduce((a, b) => a + b) / n;
      let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (wet[i] - mw) * (clear[i] - mc); sxx += (clear[i] - mc) ** 2; }
      res.push({ at, kmh: Math.round(me.speed * 3.6), keep: Math.round(100 * sxy / sxx), veil: Math.round(mw - mc), url, url2 });
    }
    return res;
  }, [+mode, +gap, times.split(',').map(Number)]);
  for (const f of r) for (const [n, u] of [['mist', f.url], ['clear', f.url2]]) fs.writeFileSync(path.join(out, `${n}${f.at}.jpg`), Buffer.from(u.split(',')[1], 'base64'));
  const worst = Math.min(...r.map((f) => f.keep));
  console.log(`${path.basename(out)} 畫質 ${q} 視角 ${mode} 車距 ${gap}：` + r.map((f) => `${f.at}s ${f.kmh}km/h 透出 ${f.keep}% 霧亮 +${f.veil}`).join('；'));
  assert.deepEqual([...new Set(errors)].slice(0, 2), []); assert.ok(worst >= +min, `路面最少只透出 ${worst}%`);
  await b.close();
})().catch((e) => { console.error(String(e.stack || e).slice(0, 900)); process.exit(1); });
