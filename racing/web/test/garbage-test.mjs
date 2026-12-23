// 物理計算不可以一直產生暫存物件：垃圾一多，瀏覽器就會在比賽中停下來回收，玩起來是不定時的小卡頓
//   node racing/web/test/garbage-test.mjs
// 把新生代記憶體固定成 1 MB，數「回收幾次」（heapUsed 不會算到還沒回收的暫存物件，量不準）
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PerformanceObserver } from 'node:perf_hooks';
import { loadTrack, trackGround, HUBS } from './util.mjs';
import { Race } from '../js/race.js';
import { AIDriver } from '../js/ai.js';

const LIMIT = 200; // KB／畫面（六台車、每個畫面 4 個物理步）；改善前約 680
if (process.argv[2] !== 'run') {
  const r = spawnSync(process.execPath, ['--max-semi-space-size=1', '--min-semi-space-size=1', fileURLToPath(import.meta.url), 'run'], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
const track = loadTrack('apex');
const race = new Race(track, trackGround(track), { timeTrial: false, laps: 9, aiCount: 5, aiSkill: 0.95, tc: true, abs: true, autoGears: true, steerAssist: true, playerTeam: 0 }, HUBS, { length: 5.5, width: 2 }, null);
race.player.driver = new AIDriver(race, race.player, 0.95, 0.5);
race.beginCountdown();
let gc = 0;
new PerformanceObserver((l) => { gc += l.getEntries().length; }).observe({ entryTypes: ['gc'] });
const run = async (frames) => { for (let i = 0; i < frames * 4; i++) race.fixedStep(); await new Promise((r) => setTimeout(r, 30)); };
await run(2400); // 先讓程式熱身
gc = 0;
await run(1800);
const kb = (gc * 1024) / 1800;
console.log(`物理每個畫面約產生 ${kb.toFixed(0)} KB 垃圾（上限 ${LIMIT}）`);
if (!(gc > 0) || kb > LIMIT) { console.log('FAIL'); process.exit(1); }
console.log('OK');
