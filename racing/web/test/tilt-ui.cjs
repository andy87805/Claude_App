// 手機操作介面測試（模擬觸控裝置與感應器）：選項、按鈕位置、轉向、斷線與權限。需要本機伺服器。
//   node racing/web/test/tilt-ui.cjs [網址]
const { chromium } = require('playwright');

const url = process.argv[2] || 'http://localhost:8765/index.html';
let fails = 0;
const check = (ok, msg) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
const errors = [];

async function open(browser, opt, init) {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...opt }), page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    if (!localStorage.getItem('apex-formula-settings')) localStorage.setItem('apex-formula-settings', JSON.stringify({ quality: 0, aiCount: 3 }));
    // 模擬感應器：window.__deg = 向右轉幾度（null = 沒有資料）
    window.__deg = null;
    setInterval(() => {
      if (window.__deg === null) return;
      const a = screen.orientation.angle, d = window.__deg;
      const [beta, gamma] = a === 90 ? [d, -90] : a === 270 ? [-d, 90] : [0, d];
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta, gamma, alpha: 0 }));
    }, 20);
  });
  if (init) await page.addInitScript(init);
  page.boot = async () => {
    await page.waitForFunction(() => window.__apex && document.querySelector('#menu.show') && document.querySelector('#loading').hidden);
    await page.evaluate(() => { __apex.renderer.render = () => {}; });
  };
  page.setting = () => page.evaluate(() => JSON.parse(localStorage.getItem('apex-formula-settings')).touchSteer);
  page.pressed = () => page.evaluate(() => document.querySelector('#opt-touchSteer [aria-pressed=true]').dataset.v);
  page.layout = () => page.evaluate(() => {
    const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom, cx: r.x + r.width / 2, w: r.width }; };
    const names = ['left', 'right', 'drs', 'brake', 'gas'], all = Object.fromEntries(names.map((n) => [n, box(`#touch [data-t=${n}]`)]));
    all.cam = box('#touch-cam'); all.pause = box('#touch-pause'); all.cluster = box('.cluster');
    const seen = Object.entries(all).filter(([, q]) => q.w > 0), hit = [];
    for (let i = 0; i < seen.length; i++) for (let k = i + 1; k < seen.length; k++) { const a = seen[i][1], b = seen[k][1]; if (a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b) hit.push(seen[i][0] + '+' + seen[k][0]); }
    return { ...all, W: innerWidth, hit, out: seen.filter(([, q]) => q.x < 0 || q.y < 0 || q.r > innerWidth || q.b > innerHeight).map((s) => s[0]) };
  });
  await page.goto(url); await page.boot();
  return page;
}
const PHONE = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true };

async function desktop(browser) {
  const p = await open(browser, { viewport: { width: 1280, height: 720 } });
  await p.click('[data-open=settings]');
  check(!(await p.isVisible('#group-phone')), '電腦上沒有「手機」這組設定');
}

async function noSensor(browser) {
  const p = await open(browser, PHONE);
  await p.tap('[data-open=settings]');
  check(await p.isVisible('#group-phone') && await p.pressed() === 'buttons' && !(await p.isVisible('#phone-note')), '手機上有這組設定，預設是按鈕');
  await p.tap('#opt-touchSteer [data-v=tilt]');
  await p.waitForSelector('#phone-note:visible');
  check(/讀不到手機的感應器/.test(await p.textContent('#phone-note')) && await p.pressed() === 'buttons' && await p.setting() === 'buttons', '沒有感應器：說明原因並改回按鈕');
  const over = await p.evaluate(() => { const b = document.querySelector('.slab'); return b.scrollWidth - b.clientWidth; });
  check(over <= 0, '設定頁沒有左右超出');
}

async function denied(browser) {
  const p = await open(browser, PHONE, () => { DeviceMotionEvent.requestPermission = DeviceOrientationEvent.requestPermission = () => Promise.resolve('denied'); });
  await p.tap('[data-open=settings]'); await p.tap('#opt-touchSteer [data-v=tilt]');
  await p.waitForSelector('#phone-note:visible');
  check(/沒有取得感應器權限/.test(await p.textContent('#phone-note')) && await p.setting() === 'buttons', '拒絕權限：說明原因並改回按鈕');
}

async function drive(browser) {
  const p = await open(browser, PHONE);
  await p.evaluate(() => { window.__deg = 0; });
  await p.tap('[data-open=settings]'); await p.tap('#opt-touchSteer [data-v=tilt]');
  await p.waitForTimeout(300);
  check(await p.pressed() === 'tilt' && await p.setting() === 'tilt' && !(await p.isVisible('#phone-note')), '有感應器：選得起來');
  await p.reload(); await p.boot();
  await p.evaluate(() => { window.__deg = 0; });
  check(await p.pressed() === 'tilt', '重新載入後選擇還在');
  await p.tap('#btn-start');
  await p.waitForSelector('#touch.tilt');
  let l = await p.layout();
  check(l.left.w === 0 && l.right.w === 0 && l.brake.cx < l.W / 2 && l.gas.cx > l.W / 2 && !l.hit.length && !l.out.length, `左右按鈕收起，煞車在左、油門在右，沒有重疊（${l.hit} ${l.out}）`);
  await p.waitForFunction(() => __apex.race.phase === 'racing', null, { timeout: 30000 });
  const car = () => p.evaluate(() => { const c = __apex.race.player; return { steer: c.steerInput, digital: c.digitalInput, gas: c.throttle, raw: c.driver.getInput(c, 1 / 240).steer }; });
  await p.evaluate(() => { window.__deg = 30; }); await p.waitForTimeout(700);
  let c = await car(); check(c.raw > 0.9 && c.digital === false, `右轉 30 度：轉向 ${c.raw.toFixed(2)}`);
  await p.evaluate(() => { window.__deg = -10; }); await p.waitForTimeout(700);
  c = await car(); check(c.raw < -0.2 && c.raw > -0.4, `左轉 10 度：微微轉（${c.raw.toFixed(2)}）`);
  await p.evaluate(() => { window.__deg = 0; }); await p.waitForTimeout(700);
  c = await car(); check(Math.abs(c.raw) < 0.01, '放平：直走');
  await p.dispatchEvent('#touch [data-t=gas]', 'pointerdown'); await p.waitForTimeout(700);
  c = await car(); check(c.gas > 0.99, '按住油門：全油門'); await p.dispatchEvent('#touch [data-t=gas]', 'pointerup');
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300);
  l = await p.layout();
  check(!l.hit.length && !l.out.length && l.brake.cx < 195 && l.gas.cx > 195, `直拿也不重疊（${l.hit} ${l.out}）`);
  await p.setViewportSize(PHONE.viewport);
  // 暫停很久不算斷線；中途斷線要回到按鈕，恢復後再接回來
  await p.tap('#touch-pause'); await p.evaluate(() => { window.__deg = null; }); await p.waitForTimeout(1500);
  await p.evaluate(() => { window.__deg = 0; }); await p.tap('#btn-resume'); await p.waitForTimeout(200);
  check(await p.isVisible('#touch.tilt'), '暫停後繼續仍是傾斜');
  await p.evaluate(() => { window.__deg = null; });
  await p.waitForSelector('#touch:not(.tilt)');
  l = await p.layout();
  check(l.left.w > 0 && l.right.w > 0 && !l.hit.length && /傾斜/.test(await p.textContent('#message')), `比賽中讀不到資料：按鈕回來並說明（${await p.textContent('#message')}）`);
  check(await p.setting() === 'tilt', '選擇仍保留');
  await p.evaluate(() => { window.__deg = 0; }); await p.waitForSelector('#touch.tilt');
  check(true, '資料恢復就接回來');
  await p.tap('#touch-pause'); await p.tap('#btn-menu'); await p.tap('[data-open=settings]'); await p.tap('#opt-touchSteer [data-v=buttons]'); await p.tap('[data-back]:visible'); await p.tap('#btn-start');
  l = await p.layout(); check(l.left.w > 0 && l.brake.cx > l.W / 2, '改回按鈕：跟以前一樣');
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  await Promise.all([desktop, noSensor, denied, drive].map((f) => f(browser)));
  check(!errors.length, `沒有程式錯誤${errors.length ? '：' + errors.join(' | ') : ''}`);
  console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
