// 固定機位截圖（改前／改後對照用，輸出 JPG）。需要本機伺服器：cd racing/web && python3 -m http.server 8765
//   node racing/web/test/screenshots.cjs <畫質 0|1|2> <輸出資料夾> [網址]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const [quality = '1', outDir = 'shots', url = 'http://localhost:8765/index.html'] = process.argv.slice(2);

// 每個機位：在頁面裡算出 [攝影機位置, 注視點]（世界座標），或 null（用遊戲本身的攝影機模式）
const SHOTS = {
  car_front34: `(() => { const c = __apex.race.player.body, V = c.pos.constructor;
    const f = c.q.rotate(new V(0, 0, -1)), r = c.q.rotate(new V(1, 0, 0));
    const p = c.pos.addS(f, 3.5).addS(r, 3.5); return [[p.x, p.y + 0.9, p.z], [c.pos.x, c.pos.y + 0.2, c.pos.z]]; })()`,
  car_side: `(() => { const c = __apex.race.player.body, V = c.pos.constructor;
    const r = c.q.rotate(new V(1, 0, 0)); const p = c.pos.addS(r, 4); return [[p.x, p.y + 0.5, p.z], [c.pos.x, c.pos.y + 0.2, c.pos.z]]; })()`,
  car_rear: `(() => { const c = __apex.race.player.body, V = c.pos.constructor;
    const f = c.q.rotate(new V(0, 0, -1)); const p = c.pos.addS(f, -6); return [[p.x, p.y + 1.5, p.z], [c.pos.x, c.pos.y + 0.3, c.pos.z]]; })()`,
  cockpit: null,
  grandstand: `(() => { const t = __apex.track, i = t.startIndex, c = t.center[i], l = t.left[i];
    const p = c.addS(l, -6), q = c.addS(l, t.wallLeft[i] + 18); return [[p.x, p.y + 3, p.z], [q.x, q.y + 6, q.z]]; })()`,
  pit: `(() => { const t = __apex.track, i = t.wrap(t.startIndex - 10), c = t.center[i], l = t.left[i];
    const p = c.addS(l, 6), q = c.addS(l, -(t.wallRight[i] + 14)); return [[p.x, p.y + 3, p.z], [q.x, q.y + 4, q.z]]; })()`,
  corner: `(() => { const t = __apex.track, i = t.cornerIndices[0], c = t.center[i], l = t.left[i];
    const a = t.center[t.wrap(i - 10)], b = t.center[t.wrap(i + 10)];
    const turn = (c.x - a.x) * (b.z - c.z) - (c.z - a.z) * (b.x - c.x); // 轉彎方向
    const outer = turn > 0 ? -1 : 1; const d = outer * (t.halfWidth + 15);
    const p = c.addS(l, d), q = t.center[t.wrap(i - 25)]; return [[p.x, p.y + 4, p.z], [q.x, q.y + 0.5, q.z]]; })()`,
  approach: `(() => { const t = __apex.track, i = t.cornerIndices[1], p = t.center[t.wrap(i - 70)], q = t.center[t.wrap(i - 10)];
    return [[p.x, p.y + 2.2, p.z], [q.x, q.y + 0.8, q.z]]; })()`,
};

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript((q) => { localStorage.setItem('apex-formula-settings', JSON.stringify({ quality: q })); }, +quality);
  await page.goto(url);
  await page.waitForSelector('#menu.show', { timeout: 240000 });
  await page.click('#btn-start');
  await page.waitForTimeout(3000);
  await page.evaluate(() => { document.querySelector('#hud').style.display = 'none'; });
  for (const [name, expr] of Object.entries(SHOTS)) {
    if (expr) {
      await page.evaluate((e) => {
        const [p, q] = eval(e); const cam = __apex.camera;
        window.__camOverride = true; cam.position.set(...p); cam.lookAt(...q); cam.updateMatrixWorld();
      }, expr);
    } else {
      await page.evaluate(() => { window.__camOverride = false; __apex.rig.mode = 3; });
    }
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(outDir, name + '.jpg'), type: 'jpeg', quality: 85 });
    console.log('saved', name);
  }
  await page.evaluate(() => { window.__camOverride = false; __apex.rig.mode = 0; });
  if (errors.length) console.log('page errors:\n' + errors.slice(0, 10).join('\n'));
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})();
