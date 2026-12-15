// 瀏覽器煙霧測試：起本機伺服器、開遊戲、截圖、收集 console error。
// 用法：node tools/smoke.mjs [截圖路徑] [--play|--menu]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const shot = args.find((a) => !a.startsWith('--')) ?? path.join(root, 'smoke.png');
const mode = args.includes('--play') ? 'play' : args.includes('--menu') ? 'menu' : 'basic';
const port = 8800 + Math.floor(Math.random() * 100);

const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
let browser;
let failed = false;

function check(cond, msg) {
  if (!cond) { failed = true; console.error('檢查失敗：' + msg); }
}

try {
  await sleep(600);
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  const query = mode === 'menu' ? '?debug' : mode === 'play' ? '?quickstart' : '?demo';
  await page.goto(`http://127.0.0.1:${port}/index.html${query}`);
  await page.waitForFunction(() => window.__volleyReady === true, null, { timeout: 30000 });
  const backend = await page.evaluate(() => document.getElementById('ui').dataset.backend ?? '');
  console.log('後端：' + (backend || '（未標示）'));

  if (mode === 'basic') {
    const hasMatch = await page.evaluate(() => !!window.__volleyMatch);
    if (hasMatch) {
      const read = () => page.evaluate(() => JSON.stringify([window.__volleyMatch.score.points, window.__volleyMatch.score.sets]));
      const before = await read();
      const t0 = await page.evaluate(() => window.__volleyMatch.time);
      // 無頭瀏覽器用軟體繪圖，模擬比真實時間慢：最多等 60 秒
      let after = before;
      for (let i = 0; i < 60 && after === before; i++) { await sleep(1000); after = await read(); }
      const t1 = await page.evaluate(() => window.__volleyMatch.time);
      console.log(`比分 ${before} → ${after}（比賽時間 ${t0.toFixed(1)}s → ${t1.toFixed(1)}s）`);
      check(before !== after, '60 秒內比分沒有變化（AI 沒在打球？）');
    } else {
      await sleep(1000);
    }
  }

  if (mode === 'play') {
    const id = await page.evaluate(() => window.__volleyMatch.humanId);
    // 等到輪到人類發球（quickstart 讓人類先發）；發球前可沿底線移動
    await page.waitForFunction(() => window.__volleyMatch.phase === 'serving', null, { timeout: 15000 });
    check(await page.evaluate(() => window.__volleyMatch.serverId === window.__volleyMatch.humanId), 'quickstart 應由人類先發球');
    const p0 = await page.evaluate((i) => ({ ...window.__volleyMatch.players.find((p) => p.id === i).pos }), id);
    await page.mouse.move(640, 300);
    await page.keyboard.down('d'); await sleep(1000); await page.keyboard.up('d');
    const p1 = await page.evaluate((i) => ({ ...window.__volleyMatch.players.find((p) => p.id === i).pos }), id);
    check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.2, '按 D 一秒後人類球員沒有移動');
    await page.mouse.move(640, 260);
    await page.mouse.down(); await sleep(900); await page.mouse.up();
    await sleep(300);
    await page.screenshot({ path: shot.replace(/\.png$/, '') + '-rally.png' });
    await sleep(300);
    const hits = await page.evaluate(() => window.__volleyEvents.filter((e) => e.type === 'hit').length);
    check(hits > 0, '發球後沒有 hit 事件');
    await sleep(1500);
  }

  if (mode === 'menu') {
    await page.click('text=1v1');
    await page.click('text=困難');
    await page.click('text=開始比賽');
    await page.waitForFunction(() => window.__volleyMatch && window.__volleyMatch.phase !== undefined, null, { timeout: 10000 });
    const cfg = await page.evaluate(() => window.__volleyMatch.config);
    check(cfg.mode === '1v1' && cfg.difficulty === 'hard', '選單設定沒有傳到比賽：' + JSON.stringify(cfg));
    await page.evaluate(() => window.__volleyDebug.setMatchPoint(0));
    await page.waitForSelector('text=再來一場', { timeout: 60000 });
  }

  await page.screenshot({ path: shot });
  console.log('截圖：' + shot);
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser?.close();
  server.kill();
}

if (errors.length) {
  console.error('console error：\n' + errors.join('\n'));
  failed = true;
}
process.exit(failed ? 1 : 0);
