// 主選單操作測試（真的瀏覽器）：首頁入口、設定頁、鍵盤操作、換車隊、各種螢幕大小、計時賽與正式比賽。需要本機伺服器。
//   node racing/web/test/menu-ui.cjs [網址]
const { chromium } = require('playwright');

const url = process.argv[2] || 'http://localhost:8765/index.html';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { if (!localStorage.getItem('apex-formula-settings')) localStorage.setItem('apex-formula-settings', JSON.stringify({ quality: 0, aiCount: 3 })); });
  await page.goto(url);
  await page.waitForSelector('#menu.show');
  await page.waitForFunction(() => document.querySelector('#loading').hidden);
  // 這裡只測介面：不用真的畫 3D，軟體繪圖才不會拖慢
  await page.evaluate(() => { __apex.renderer.render = () => {}; });
  let fails = 0;
  const check = (ok, msg) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
  const view = () => page.evaluate(() => document.querySelector('#menu').dataset.view);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('apex-formula-settings')));
  const focused = () => page.evaluate(() => document.activeElement.id || document.activeElement.dataset.open || document.activeElement.closest('[id]')?.id);

  const pickable = () => page.evaluate(() => [...document.querySelectorAll('#track-pick button, #weather-pick button')].filter((b) => {
    const q = b.getBoundingClientRect(), at = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2);
    return q.height >= 30 && q.top >= 0 && q.bottom <= innerHeight && b.contains(at);
  }).length);
  // 首頁：每種螢幕不用捲動就看得到入口，而且沒有東西超出畫面
  for (const [w, h] of [[1920, 1080], [1280, 720], [1024, 600], [844, 390], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const slab = document.querySelector('.slab').getBoundingClientRect();
      const cut = [...document.querySelectorAll('nav button, #team-number, #team-name')].filter((b) => { const q = b.getBoundingClientRect(); return q.top < slab.top - 1 || q.bottom > innerHeight + 1 || q.right > slab.right + 17; }).map((b) => b.id || b.textContent);
      // 號碼牌：第一張捲得到、沒有被切在左邊外面
      const strip = document.querySelector('.numbers'); strip.scrollLeft = 0;
      if (strip.firstElementChild.getBoundingClientRect().left < strip.getBoundingClientRect().left) cut.push('號碼牌');
      return { cut, wide: document.documentElement.scrollWidth > innerWidth, opts: [...document.querySelectorAll('[id^=opt-]:not(#opt-team)')].filter((e) => e.offsetParent).length };
    });
    check(!r.cut.length && !r.wide && !r.opts, `${w}×${h} 首頁完整、不用捲動、沒有設定項目${r.cut.length ? '：被切到 ' + r.cut : ''}`);
    check(await pickable() === 4, `${w}×${h} 兩條賽道和兩種天氣都看得到、點得到`);
    await page.evaluate(() => document.querySelector('[data-open=settings]').click());
    await page.waitForTimeout(150);
    const s = await page.evaluate(() => { const b = document.querySelector('.slab'); return { over: b.scrollWidth - b.clientWidth, n: [...document.querySelectorAll('[id^=opt-]:not(#opt-team):not(output)')].filter((e) => e.offsetParent).length }; });
    check(s.over <= 0 && s.n === 12, `${w}×${h} 設定頁 12 項都在，沒有左右超出（${s.n}、${s.over}）`);
    await page.keyboard.press('Escape');
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  // 鍵盤：下、下 → 設定，Enter 進入，改圈數，Esc 回首頁且焦點回到「設定」
  await page.evaluate(() => document.querySelector('#btn-start').focus());
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  check(await focused() === 'settings', '方向鍵移到「設定」');
  await page.keyboard.press('Space');
  check(await view() === 'settings', '空白鍵打開設定');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight');
  check((await saved()).laps === 10, `左右鍵把圈數改成 10（${(await saved()).laps}）`);
  await page.click('#opt-tc [data-v=false]');
  check((await saved()).tc === false && await page.evaluate(() => __apex.race.player.tractionControl === false), '關掉循跡控制，立刻套用到車上');
  await page.focus('#opt-volume'); await page.keyboard.press('ArrowLeft');
  check(Math.abs((await saved()).volume - 0.75) < 1e-6, '方向鍵調整音量滑桿');
  await page.keyboard.press('Escape');
  check(await view() === 'home' && await focused() === 'settings', 'Esc 回首頁，焦點回到「設定」');
  check(/^10 圈，3 台對手/.test(await page.textContent('#race-summary')), `首頁摘要跟著更新（${await page.textContent('#race-summary')}）`);

  // 換車隊：選單顏色、車號、場景裡的車一起換
  const paint = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--team-paint'));
  const before = await paint();
  await page.click('#opt-team [data-i="4"]');
  check(await paint() !== before && await page.textContent('#team-number') === '36' && await page.evaluate(() => __apex.race.player.team === 4), '換車隊：配色、車號、場景裡的車都換了');

  // 計時賽 → 暫停 → 回主選單 → 正式比賽
  await page.click('#btn-trial');
  check(await page.evaluate(() => __apex.race.mode === 'timetrial' && __apex.race.cars.length === 1 && __apex.race.phase === 'countdown'), '計時賽：只有自己一台車，開始倒數');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#pause.show');
  await page.click('#btn-menu');
  check(await view() === 'home' && await focused() === 'btn-start', '回主選單');
  await page.keyboard.press('Enter');
  check(await page.evaluate(() => __apex.race.mode === 'race' && __apex.race.cars.length === 4 && __apex.race.laps === 10), '按 Enter 直接開始正式比賽（4 台車、10 圈）');

  // 跑完 → 再比一場 → 又跑完：每一場都要有結果畫面
  for (const n of [1, 2]) {
    await page.evaluate(() => { __apex.race.phase = 'finished'; });
    check(await page.waitForSelector('#results.show', { timeout: 8000 }).then(() => true, () => false), `第 ${n} 場跑完有結果畫面`);
    await page.evaluate(() => document.querySelector('#btn-again').click());
    await page.waitForFunction(() => __apex.race.phase !== 'finished' && document.querySelector('#hud.show'));
  }

  // 換賽道：重新載入、只下載選中的那條、其他設定保留；存不了設定也換得過去
  const boot = async () => { await page.waitForFunction(() => window.__apex && document.querySelector('#menu.show') && document.querySelector('#loading').hidden); await page.evaluate(() => { __apex.renderer.render = () => {}; }); };
  const now = () => page.evaluate(() => ({ len: __apex.track.length, info: document.querySelector('#track-info').textContent, on: document.querySelector('#track-pick [aria-pressed=true]').dataset.track, laps: JSON.parse(localStorage.getItem('apex-formula-settings') || '{}').laps }));
  let files = [];
  page.on('request', (q) => { if (/track/.test(q.url())) files.push(q.url().split('/').pop()); });
  await page.keyboard.press('Escape'); await page.waitForSelector('#pause.show'); await page.click('#btn-menu');
  await page.evaluate(() => { window.__old = true; });
  const swap = async (act) => { files = []; await act(); await page.waitForFunction(() => !window.__old); await boot(); };
  await page.focus('#track-pick [aria-pressed=true]'); await page.keyboard.press('ArrowRight');
  check(await page.evaluate(() => document.activeElement.dataset.track === 'spielberg' && window.__old), '方向鍵移到另一條賽道，還不會換');
  await swap(() => page.keyboard.press('Enter'));
  let t = await now();
  check(t.len > 4270 && t.len < 4350 && t.on === 'spielberg' && /^4\.30 公里，10 個彎/.test(t.info) && t.laps === 10, `換到 Spielberg，其他設定保留（${t.info}）`);
  check(files.length > 0 && files.filter((f) => /\.json$/.test(f)).every((f) => /^track_spielberg\./.test(f)), `只下載選中的賽道（${files.filter((f) => /json/.test(f))}）`);
  await page.evaluate(() => { window.__old = true; Storage.prototype.setItem = () => { throw new Error('滿了'); }; });
  await swap(() => page.click('#track-pick [data-track=apex]'));
  t = await now();
  check(t.on === 'apex' && t.len < 4200, '瀏覽器不能存檔時，照樣換得過去');
  check(!errors.length, `沒有程式錯誤${errors.length ? '：' + errors.join(' | ') : ''}`);
  console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
