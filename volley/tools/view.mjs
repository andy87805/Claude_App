// 開發用：把 viewer.html 的某個畫面存成圖。node tools/view.mjs 輸出.png "view=lineup" [寬x高]
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out, query, size = '1500x800'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const srv = await serve();
const b = await chromium.launch();
try {
  const page = await b.newPage({ viewport: { width, height } });
  page.on('console', (m) => { if (m.type() === 'error') console.error(m.text()); });
  page.on('pageerror', (e) => console.error(String(e)));
  await page.goto(`${srv.url}/tools/viewer.html?${query}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  console.log(await page.evaluate(() => JSON.stringify(window.__info)));
  await page.screenshot({ path: out });
} finally { await b.close(); srv.close(); }
