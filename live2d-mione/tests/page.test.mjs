import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import { createServer } from 'node:http'; import { after, before, describe, test } from 'node:test'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const site = new URL('../dist/site/', import.meta.url), shots = process.env.SHOTS, kinds = { html: 'text/html', js: 'text/javascript', json: 'application/json', webp: 'image/webp', txt: 'text/plain' };
let server, browser, base;
before(async () => {
  server = createServer(async (q, r) => { const f = q.url === '/' ? 'index.html' : q.url.slice(1); try { const b = await readFile(new URL(f, site)); r.setHeader('content-type', kinds[f.split('.').pop()] ?? ''); r.end(b); } catch { r.statusCode = 404; r.end(); } });
  await new Promise((ok) => server.listen(0, ok)); base = `http://localhost:${server.address().port}/`; browser = await chromium.launch();
});
after(async () => { await browser.close(); server.close(); });
const open = async (opt) => {
  const page = await (await browser.newContext(opt)).newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route(/googleapis|jsdelivr/, (r) => r.abort());
  await page.goto(base); await page.waitForFunction(() => self.mione, null, { timeout: 60000 }); return { page, errors };
};
const shot = (page, name, full) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: full });
describe('展示頁', { concurrency: 2 }, () => { for (const [name, opt] of [['desktop', { viewport: { width: 1280, height: 800 }, colorScheme: 'light' }], ['phone', { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, colorScheme: 'dark' }]]) {
  test(`${name}：表情、說話、圖層、滑桿都能用`, { timeout: 170000 }, async () => {
    const { page, errors } = await open(opt); await page.waitForTimeout(1200); await shot(page, name);
    const box = await page.evaluate(() => mione.view()); assert.ok(box.head >= 0 && box.lamp <= box.dock, '頭頂和提燈都在畫面裡：' + JSON.stringify(box));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '不能左右捲動');
    await page.getByRole('button', { name: '近看' }).click(); await page.waitForTimeout(700); const near = await page.evaluate(() => mione.view());
    assert.ok(near.scale > box.scale * 1.3 && near.head >= 0 && near.chin < near.dock, '近看時整張臉都在畫面裡：' + JSON.stringify(near)); await shot(page, name + '-near'); await page.getByRole('button', { name: '看全身' }).click();
    await page.getByRole('button', { name: '開心' }).click(); assert.equal(await page.evaluate(() => mione.player.getActiveExpression()), 'happy');
    await page.click('#talk'); assert.ok(await page.isVisible('#say'));
    await page.waitForFunction(() => mione.player.getParams().ParamMouthOpenY > 0.2, null, { timeout: 15000 }); await shot(page, name + '-talk');
    const was = await page.getAttribute('#night', 'aria-pressed'); await page.click('#night'); assert.notEqual(await page.getAttribute('#night', 'aria-pressed'), was);
    await shot(page, name + '-night');
    await page.locator('#s-ParamAngleX').fill('24'); await page.waitForTimeout(1500);
    assert.ok(await page.evaluate(() => mione.player.getParams().ParamAngleX > 15), '滑桿帶動轉頭'); await page.click('#reset');
    await page.getByRole('button', { name: '拿掉前髮' }).click(); await page.waitForTimeout(900); await shot(page, name + '-layers');
    assert.equal(await page.getAttribute('#p-bangs', 'aria-pressed').catch(() => 'false'), 'false');
    await page.getByRole('button', { name: '全部放回' }).click(); await shot(page, name + '-full', true);
    assert.deepEqual(errors, []);
  });
} });
