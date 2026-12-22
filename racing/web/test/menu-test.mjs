// 主選單配色測試：選單會漆成所選車隊的顏色，十隊都要看得清楚。
//   node racing/web/test/menu-test.mjs
import { readFileSync } from 'node:fs';
import { TEAMS } from '../js/race.js';
import { teamTheme, contrast } from '../js/menutheme.js';

let fails = 0;
const check = (ok, msg) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
for (const t of TEAMS) {
  const c = teamTheme(t);
  const r = { 文字: contrast(c.ink, c.paint), 說明字: contrast(c.dim, c.paint), 車號: contrast(c.mark, c.paint), 按鈕字: contrast(c.markInk, c.mark) };
  check(r.文字 >= 4.5 && r.說明字 >= 4.5 && r.車號 >= 3 && r.按鈕字 >= 4.5,
    `${t.name}：${Object.entries(r).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  ')}`);
}
// 首頁只留入口：設定項目全部在設定頁裡
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const home = html.slice(html.indexOf('id="view-home"'), html.indexOf('id="view-settings"'));
const set = html.slice(html.indexOf('id="view-settings"'), html.indexOf('id="view-controls"'));
const OPTS = ['laps', 'ai', 'skill', 'tc', 'abs', 'autoGears', 'steerAssist', 'ghost', 'quality', 'volume', 'padsens', 'paddz', 'touchSteer', 'tiltsens'];
check(!/id="opt-/.test(home), '首頁沒有任何設定項目');
check(OPTS.every((o) => set.includes(`id="opt-${o}"`)), `${OPTS.length} 項設定都在設定頁`);
console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
process.exit(fails ? 1 : 0);
