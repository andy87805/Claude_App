// 雨夜與導播：機位視線、水霧量、網址裡的天氣
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Track, clearView } from '../js/track.js';
import { TRACKS, trackFor } from '../js/tracks.js';
import { sprayAmount, capMist, MIST_CAP, finishTimeScale } from '../js/math.js';

assert.equal(sprayAmount(0), 0); assert.ok(sprayAmount(30) > 0.1 && sprayAmount(30) < 0.6); assert.equal(sprayAmount(90), 1);
assert.equal(trackFor({ track: 'apex' }, '#spielberg~rain').id, 'spielberg'); assert.equal(trackFor({ track: 'apex' }, '').id, 'apex');
console.log('ok 水霧量與網址');
// 水霧疊再多層也看得到路：開車時路面最多遮住四分之一；淡霧幾乎不受影響；越濃越遮（不會忽明忽暗）
for (const cap of [...MIST_CAP.drive, ...MIST_CAP.tv]) { let last = 0; for (let a = 0.02; a <= 1; a += 0.02) { const v = capMist(a, cap); assert.ok(v < cap && v > last); last = v; } assert.ok(capMist(0.02, cap) > 0.018); }
assert.ok(MIST_CAP.drive[0] <= 0.25 && MIST_CAP.drive[0] < MIST_CAP.drive[1] && MIST_CAP.drive[1] < MIST_CAP.tv[1]);
console.log('ok 水霧遮蔽上限');
assert.equal(finishTimeScale(-200), 1); assert.equal(finishTimeScale(200), 1); assert.ok(finishTimeScale(0) < 0.3 && finishTimeScale(0) > 0.2);
for (let d = -100; d < 120; d++) assert.ok(Math.abs(finishTimeScale(d + 1) - finishTimeScale(d)) < 0.06, `慢動作要漸變 ${d}`);
console.log('ok 衝線慢動作');
for (const t of TRACKS) {
  const track = new Track(JSON.parse(readFileSync(new URL('../' + t.data, import.meta.url))));
  let far = 0, bad = 0;
  for (let i = 0; i < track.count; i += 10) {
    if (clearView(track, i, Math.round(80 / track.step))) far++;
    if (!clearView(track, i, Math.round(20 / track.step))) bad++;
  }
  const n = Math.ceil(track.count / 10);
  assert.ok(bad < n * 0.02, `${t.id}：20 公尺內不該被擋 ${bad}/${n}`); assert.ok(far > n * 0.4 && far < n, `${t.id}：80 公尺 ${far}/${n}`);
  console.log(`ok ${t.id} 80 公尺外看得到車的位置 ${far}/${n}`);
}
