// 主畫面不應該播放引擎聲；開始比賽後玩家引擎聲要回來。需要本機伺服器：cd racing/web && python3 -m http.server 8765
//   node racing/web/test/menu-audio.cjs [網址]
const { chromium } = require('playwright');

const url = process.argv[2] || 'http://localhost:8765/index.html';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.addInitScript(() => localStorage.setItem('apex-formula-settings', JSON.stringify({ quality: 0 })));
  await page.goto(url);
  await page.waitForSelector('#menu.show', { timeout: 240000 });
  const loudest = () => page.evaluate(() => {
    let max = 0;
    for (const e of __apex.audio.cars) for (const s of [...e.on, ...e.off, e.squeal, e.wind]) if (s) max = Math.max(max, s.g.gain.value);
    return { max, ctx: __apex.audio.ctx.state };
  });
  await page.waitForTimeout(1500);
  const menu = await loudest();
  await page.click('#btn-start');
  await page.waitForTimeout(2500);
  const race = await loudest();
  let fails = 0;
  const check = (ok, msg) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
  check(menu.ctx === 'running', `聲音環境在跑（${menu.ctx}），測得到選單時的音量`);
  check(menu.max < 0.01, `主畫面時引擎、胎噪、風切的音量都是 0（最大 ${menu.max.toFixed(3)}）`);
  check(race.max > 0.1, `開始比賽後玩家引擎聲恢復（最大 ${race.max.toFixed(3)}）`);
  console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
