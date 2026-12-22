// 幽靈車畫面測試（真的瀏覽器）：什麼時候出現、位置、存檔、破紀錄、繪製次數。需要本機伺服器。
//   node racing/web/test/ghost-ui.cjs [網址]
const { chromium } = require('playwright');

const url = process.argv[2] || 'http://localhost:8765/index.html';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let fails = 0;
  const check = (ok, msg) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
  await page.addInitScript(() => { if (!localStorage.getItem('apex-formula-settings')) localStorage.setItem('apex-formula-settings', JSON.stringify({ quality: 1, aiCount: 3, timeTrial: true, cameraMode: 0, playerTeam: 0 })); });

  // 自己控制時間；平常不真的畫，要量繪製次數時才畫
  const boot = async (go) => {
    await go();
    await page.waitForFunction(() => window.__apex && document.querySelector('#menu.show'));
    await page.evaluate(async () => {
      let t = performance.now();
      const Q = [];
      window.requestAnimationFrame = (f) => Q.push(f);
      performance.now = () => t;
      const r = __apex.renderer, real = r.render;
      window.__adv = (n, draw) => { for (let i = 0; i < n; i++) { r.render = draw && i === n - 1 ? real : () => {}; t += 16.7; Q.splice(0).forEach((f) => f(t)); } };
      window.__G = await import(new URL('js/ghost.js', location.href));
      window.__ghosts = () => { const g = []; __apex.scene.traverse((o) => { if (o.name === 'Ghost') g.push(o); }); return g; };
      window.__on = () => { __adv(2); return __ghosts().filter((g) => g.visible).length; };
      // 讓電腦開玩家的車，快轉到計時開始後 sec 秒
      window.__run = (sec, lap = 1) => {
        const a = __apex.race; a.player.driver = new __apex.AIDriver(a, a.player, 0.95, 0.5);
        for (let i = 0; i < 240 * 200 && !(a.playerState.lap >= lap && a.ghostTime >= sec); i++) a.fixedStep();
        return a.ghostTime;
      };
    });
    await page.waitForTimeout(1200);
  };
  await boot(() => page.goto(url));

  check(await page.evaluate(() => { document.querySelector('#btn-trial').click(); __run(3); return __on(); }) === 0, '沒有紀錄時沒有幽靈車');
  // 做一份合成的紀錄：沿中心線、前面 40 公尺起跑、135 秒一圈（很慢，之後會被打破）
  await page.evaluate(() => {
    const T = __apex.track, time = 135, n = Math.floor(time * 20) + 2, data = new Float32Array(n * 7);
    for (let k = 0; k < n; k++) {
      const u = T.startIndex + ((k / 20 / time) * T.length) / T.step, i = T.wrap(Math.floor(u)), a = T.center[i], b = T.center[T.wrap(i + 1)], f = u % 1, yaw = Math.atan2(a.x - b.x, a.z - b.z);
      data.set([a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f, 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], k * 7);
    }
    localStorage.setItem('apex-formula-ghost-apex', __G.encodeGhost({ time, team: 4, n, data }));
    localStorage.setItem('apex-formula-best', '71.604');
    localStorage.removeItem('apex-formula-best-apex');
  });
  await boot(() => page.reload());

  check((await page.textContent('#trial-summary')).includes('1:11.604'), '選單仍顯示以前的最快圈');
  check(await page.evaluate(() => { document.querySelector('#btn-trial').click(); return __on(); }) === 0, '倒數、過線前不顯示');
  const r = await page.evaluate(() => {
    __run(4); __adv(2);
    const g = __ghosts(), o = { p: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, q: {} }, a = __apex.race;
    __G.poseAt(a.ghost, a.ghostTime, o);
    let shadow = 0, meshes = 0;
    g[0]?.traverse((m) => { if (m.isMesh) { meshes++; if (m.castShadow) shadow++; } });
    return { n: g.length, on: g.filter((x) => x.visible).length, d: g[0] && Math.hypot(g[0].position.x - o.p.x, g[0].position.y - o.p.y, g[0].position.z - o.p.z), shadow, meshes, cars: a.cars.length };
  });
  check(r.n === 1 && r.on === 1 && r.d < 0.5, `過線後出現，位置正確（差 ${r.d?.toFixed(3)} 公尺）`);
  check(r.meshes > 0 && r.shadow === 0 && r.cars === 1, '不投影子、不參加碰撞');
  const calls = await page.evaluate(() => {
    const a = __apex, g = __ghosts()[0];
    window.__camOverride = true;
    a.camera.position.set(g.position.x + 9, g.position.y + 4, g.position.z + 9); a.camera.lookAt(g.position.x, g.position.y, g.position.z);
    __adv(1, true); const on = a.renderer.info.render.calls, vis = g.visible;
    const lap = a.race.ghost; a.race.ghost = null; __adv(1, true); const off = a.renderer.info.render.calls;
    a.race.ghost = lap; window.__camOverride = false;
    return { on, off, vis };
  });
  check(calls.vis && calls.on - calls.off <= 4 && calls.on > calls.off, `多 ${calls.on - calls.off} 次繪製（上限 4）`);

  const lifecycle = await page.evaluate(() => {
    const out = [], click = (s) => document.querySelector(s).click(), count = () => `${__ghosts().length}/${__on()}`;
    click('#touch-pause'); click('#btn-restart'); out.push(count()); __run(4); out.push(count());
    click('#touch-pause'); click('#btn-menu'); out.push(count());
    click('#opt-team [data-i="2"]'); click('#btn-trial'); __run(4); out.push(count());
    click('#touch-pause'); click('#btn-menu');
    click('#opt-ghost [data-v=false]'); click('#btn-trial'); __run(4); out.push(count());
    click('#touch-pause'); click('#btn-menu'); click('#opt-ghost [data-v=true]');
    click('#btn-start'); __run(4); out.push(count());
    click('#touch-pause'); click('#btn-menu');
    return out.join(' ');
  });
  check(lifecycle === '1/0 1/1 1/0 1/1 1/0 1/0', `重新開始、回選單、換車隊、關掉設定、正式比賽（${lifecycle}）`);

  // 完整跑一圈：比幽靈車快 → 換成新的；正式比賽不留紀錄
  const rec = await page.evaluate(() => {
    document.querySelector('#btn-trial').click();
    const before = localStorage.getItem('apex-formula-ghost-apex'), t0 = Date.now();
    __run(1, 2); __adv(1);
    return { msg: document.querySelector('#message').textContent, changed: localStorage.getItem('apex-formula-ghost-apex') !== before, team: __apex.race.ghost.team, on: __on(), n: __ghosts().length, time: __apex.race.ghost.time, last: __apex.race.playerState.lastLap };
  });
  check(/新的幽靈車/.test(rec.msg) && rec.changed && rec.team === 2 && rec.on === 1 && rec.n === 1 && rec.time === rec.last, `跑出更快的一圈：${rec.msg}`);
  await boot(() => page.reload());
  check(await page.evaluate(() => { document.querySelector('#btn-trial').click(); return __apex.race.ghost?.time; }) === rec.time, '重新整理後還在'); // 這時玩家和幽靈車開得一模一樣會重疊，所以只看資料
  check(!errors.length, `沒有程式錯誤${errors.length ? '：' + errors.join(' | ') : ''}`);
  console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
