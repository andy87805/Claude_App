// 固定機位截圖與繪圖量檢查。node tools/shots.mjs 輸出資料夾 [low|medium|high] [畫面名,畫面名…] [球員順位 0–4]
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { serve } from './serve.mjs';
import { STAGES } from '../src/data/stages.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const [out, quality = 'high', only, who = '0'] = process.argv.slice(2);
if (!out) { console.error('用法：node tools/shots.mjs 輸出資料夾 [畫質] [畫面名]'); process.exit(2); }
const BUDGET = { calls: 250, tris: 1000000 };

const SHOTS = {
  menu: { query: '' },
  wide: { query: 'demo&mode=3v3', hold: { pos: { x: -9, y: 5.2, z: 9.5 }, look: { x: 0.5, y: 1.4, z: -0.5 }, fov: 55 } },
  play: { query: 'quickstart', run: 2.2 },
  free: { query: 'free', run: 1.2 },
  ...Object.fromEntries(STAGES.map(({ id }) => [`stage-${id}`, { query: `demo&mode=3v3&stage=${id}`, run: 1, hold: { pos: { x: -10.5, y: 3.4, z: 1.5 }, look: { x: 0, y: 1, z: 0 }, fov: 62 } }])),
  serve: { query: 'quickstart', run: 1.3, hold: { pos: { x: -5.4, y: 1.2, z: 3.2 }, look: { x: -7, y: 0.8, z: 1.2 }, fov: 42 } },
  faces: { query: 'quickstart', run: 1, hold: { pos: { x: -4.6, y: 1.2, z: 2.1 }, look: { x: -6.9, y: 1.0, z: 1.2 }, fov: 30 } },
  spike: { query: 'demo&mode=3v3', until: 'spike', hold: null },
  // 直接擺出關鍵瞬間（真人球員 t0p0）
  jump: { query: 'quickstart', stage: { me: { x: -1.6, y: 1.2, z: 0.3 }, ball: { x: -1.4, y: 2.85, z: 0.35 }, possession: 0, hit: true }, frames: 6 },
  block: { query: 'quickstart', stage: { me: { x: -0.45, y: 1.1, z: 0.3 }, ball: { x: 0.6, y: 2.45, z: 0.3 }, vel: { x: -14, y: -1, z: 0 }, possession: 1, block: true }, frames: 3 },
  dive: { query: 'quickstart', stage: { me: { x: -5, y: 0, z: 0.3 }, mate: { x: -3.6, z: 0.3 }, ball: { x: -3, y: 3, z: -2 }, possession: 1, dive: true }, frames: 11 },
};

const srv = await serve();
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
let failed = false;
async function shoot(name) {
  const s = SHOTS[name];
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { if (m.type() === 'error') { failed = true; console.error(name, m.text()); } });
  page.on('pageerror', (e) => { failed = true; console.error(name, String(e)); });
  await page.addInitScript((c) => localStorage.setItem('aozora-volley:menu', JSON.stringify({ character: c })), Number(who));
  await page.goto(`${srv.url}/index.html?debug&quality=${quality}&pick=${who}&${s.query}`);
  await page.waitForFunction(() => window.__volleyReady || document.querySelector('#boot.failed'), null, { timeout: 60000 });
  if (!await page.evaluate(() => window.__volleyReady)) { failed = true; console.error(`${name}：遊戲沒有啟動`); return page.close(); }
  if (s.hold) await page.evaluate((h) => window.__volleyDebug.hold(h), s.hold);
  if (s.run) await page.waitForFunction((t) => window.__volleyMatch.time >= t, s.run, { timeout: 90000 });
  if (s.until) await page.waitForFunction((k) => window.__volleyEvents.some((e) => e.type === 'hit' && e.kind === k), s.until, { timeout: 90000 });
  if (s.stage) {
    await page.waitForFunction(() => window.__volleyMatch.phase === 'serving', null, { timeout: 30000 });
    await page.evaluate(({ me, mate, ball, vel, possession, hit, block, dive }) => {
      const m = window.__volleyMatch, p = m.players.find((q) => q.isHuman), o = m.players[1];
      m.phase = 'rally';
      Object.assign(m.rally, { possession, lastTeam: 1 - possession, touches: 2, lastToucherId: null, serveInFlight: false });
      Object.assign(p.pos, me); p.vel = { x: 0, y: 0, z: 0 }; p.onGround = me.y === 0; p.state = me.y > 0 ? 'jump' : 'idle';
      if (mate) Object.assign(o.pos, mate);
      Object.assign(m.ball.pos, ball); m.ball.vel = vel ?? { x: 0, y: 0, z: 0 };
      if (hit) p.spikeReady = { charge: 1, left: 0.2 };
      if (block) { p.blockTime = 0; m.time += 0.01; window.dispatchEvent(new MouseEvent('mousemove', { clientX: innerWidth / 2, clientY: innerHeight * 0.35 })); document.getElementById('game').dispatchEvent(new MouseEvent('mousedown', { button: 2, clientX: innerWidth / 2, clientY: innerHeight * 0.35 })); }
      if (dive) { p.state = 'dive'; p.stateTime = 0; p.vel.x = 15; p.downTime = 0.5; p.facing = 0; }
    }, s.stage);
    await page.evaluate((n) => new Promise((done) => {
      window.__volleyStep = 1 / 30;
      const f = () => (n-- > 0 ? requestAnimationFrame(f) : (window.__volleyDebug.freeze(), requestAnimationFrame(done)));
      f();
    }), s.frames);
  }
  if (!s.run && !s.until && !s.stage) await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  const i = await page.evaluate(() => window.__volleyDebug.info());
  const ok = i.calls > 0 && i.calls <= BUDGET.calls && i.tris <= BUDGET.tris;
  if (!ok) failed = true;
  console.log(`${name}：${i.calls} 次繪圖、${Math.round(i.tris / 1000)}k 三角形、${i.textures} 張貼圖${ok ? '' : '　← 超出預算'}`);
  await page.close();
}
// 無頭瀏覽器用 CPU 繪圖，一次最多開兩頁才不會互相拖到逾時
const queue = only ? only.split(',') : Object.keys(SHOTS);
await Promise.all([0, 1].map(async () => {
  for (let name; (name = queue.shift());) await shoot(name).catch((e) => { failed = true; console.error(`${name}：${e.message}`); });
}));
await browser.close();
srv.close();
process.exit(failed ? 1 : 0);
