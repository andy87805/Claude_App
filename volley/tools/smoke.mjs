// 瀏覽器煙霧測試：開遊戲、操作、截圖、收集 console error。
// 用法：node tools/smoke.mjs [截圖路徑] [--play|--menu]；不給路徑就存到系統暫存資料夾
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const mode = args.includes('--play') ? 'play' : args.includes('--menu') ? 'menu' : 'basic';
const shot = args.find((a) => !a.startsWith('--')) ?? path.join(os.tmpdir(), `volley-smoke-${mode}.png`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
let browser, failed = false;

function check(cond, msg) {
  if (!cond) { failed = true; console.error('檢查失敗：' + msg); }
}

const srv = await serve();
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  const query = mode === 'menu' ? '' : mode === 'play' ? '&quickstart' : '&demo';
  await page.goto(`${srv.url}/index.html?debug&quality=low${query}`);
  await page.waitForFunction(() => window.__volleyReady || document.querySelector('#boot.failed'), null, { timeout: 60000 });
  check(await page.evaluate(() => !!window.__volleyReady), '遊戲沒有啟動：' + await page.textContent('#boot p'));
  console.log('後端：' + await page.evaluate(() => document.getElementById('ui').dataset.backend));

  if (mode === 'basic') {
    // 無頭瀏覽器用軟體繪圖，模擬比真實時間慢：最多等 60 秒
    await page.waitForFunction(() => window.__volleyMatch.score.points.some((p) => p > 0), null, { timeout: 60000 })
      .catch(() => check(false, '60 秒內沒有人得分（AI 沒在打球？）'));
    console.log(await page.evaluate(() => `比分 ${window.__volleyMatch.score.points}，比賽時間 ${window.__volleyMatch.time.toFixed(1)} 秒`));
    await page.waitForSelector('.pt.show', { timeout: 5000 }).catch(() => check(false, '得分後沒有出現得分卡'));
  }

  if (mode === 'play') {
    const me = () => page.evaluate(() => { const m = window.__volleyMatch; return { ...m.players.find((p) => p.id === m.humanId).pos }; });
    await page.waitForFunction(() => window.__volleyMatch.phase === 'serving', null, { timeout: 15000 });
    check(await page.evaluate(() => window.__volleyMatch.serverId === window.__volleyMatch.humanId), 'quickstart 應由人類先發球');
    check((await page.textContent('.keys')).includes('toss'), '輪到自己發球時沒有顯示發球的操作提示');
    const p0 = await me();
    await page.mouse.move(480, 220);
    await page.keyboard.down('d'); await sleep(1000); await page.keyboard.up('d');
    const p1 = await me();
    check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.2, '按 D 一秒後人類球員沒有移動');
    await page.mouse.move(480, 400); // 指在自己前面，球才會拋在身邊
    // 按住左鍵蓄力拋球，拋出後再按住左鍵：球掉下來時低手發球
    await page.mouse.down(); await sleep(700);
    check(await page.isVisible('.dial.show'), '蓄力拋球時沒有顯示量表');
    await page.mouse.up();
    await page.waitForFunction(() => window.__volleyMatch.phase === 'toss', null, { timeout: 10000 }).catch(() => check(false, '放開左鍵後沒有拋球'));
    await page.mouse.move(480, 200);
    await page.mouse.down();
    await page.waitForFunction(() => window.__volleyEvents.some((e) => e.type === 'hit' && e.kind === 'serve'), null, { timeout: 20000 })
      .catch(() => check(false, '拋球後沒有發出球'));
    await page.mouse.up();
    for (const mode of ['action', 'broadcast', 'static', 'dynamic']) {
      await page.keyboard.press('c');
      check(await page.evaluate(() => window.__volleyDebug.director.mode) === mode, `按 C 沒有換到 ${mode} 視角`);
    }
    check(await page.evaluate(() => window.__volleyDebug.audio.running), '操作過後音效沒有啟動');
    await page.screenshot({ path: shot.replace(/\.png$/, '') + '-rally.png' });
    // Esc 暫停時比賽時間要停住，回選單後不能再被拉回比賽
    await page.keyboard.press('Escape');
    await page.waitForSelector('.pause', { timeout: 5000 });
    const t0 = await page.evaluate(() => window.__volleyMatch.time);
    await sleep(600);
    check(await page.evaluate(() => window.__volleyMatch.time) === t0, '暫停時比賽還在跑');
    await page.click('text=main menu');
    await page.waitForSelector('.menu', { timeout: 5000 });
  }

  if (mode === 'menu') {
    // 換場地要能即時套用
    await page.click('.nav:has-text("locker")');
    await page.click('text=紫電');
    await page.click('text=早川 紬希');
    await page.click('.nav:has-text("play")');
    await page.click('.big-item:has-text("local")');
    await page.click('text=1v1');
    await page.click('text=hard');
    await page.click('text=park');
    await page.waitForFunction(() => window.__volleyDebug.stage.id === 'park', null, { timeout: 5000 });
    await page.click('.primary');
    await page.waitForFunction(() => window.__volleyMatch, null, { timeout: 10000 });
    const cfg = await page.evaluate(() => ({ ...window.__volleyMatch.config, number: window.__volleyMatch.players.find((p) => p.isHuman).number }));
    check(cfg.mode === '1v1' && cfg.difficulty === 'hard' && cfg.humanTeam === 1 && cfg.number === 15, '選單設定沒有傳到比賽：' + JSON.stringify(cfg));
    const win = async () => {
      await page.evaluate(() => window.__volleyDebug.setMatchPoint(1));
      await page.waitForSelector('text=play again', { timeout: 40000 });
    };
    await win();
    const before = await page.evaluate(() => window.__volleyDebug.info());
    await page.screenshot({ path: shot.replace(/\.png$/, '') + '-result.png' });
    await page.click('text=play again');
    await sleep(800);
    await win();
    const after = await page.evaluate(() => window.__volleyDebug.info());
    check(after.geometries <= before.geometries && after.textures <= before.textures, `重開比賽後顯示資源變多：${JSON.stringify([before, after])}`);
  }

  await page.screenshot({ path: shot });
  console.log('截圖：' + shot);
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser?.close();
  srv.close();
}

if (errors.length) {
  console.error('console error：\n' + errors.join('\n'));
  failed = true;
}
console.log(failed ? `${mode}：失敗` : `${mode}：通過`);
process.exit(failed ? 1 : 0);
