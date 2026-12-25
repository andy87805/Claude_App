import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings, DEFAULTS } from '../src/settings.js';
import { emptyStats, countEvent } from '../src/stats.js';
import { STAGES, validStage } from '../src/data/stages.js';
import { DICT } from '../src/ui/text.js';

test('設定：依有沒有 WebGPU 給預設畫質，壞掉的存檔退回預設', () => {
  assert.deepEqual(normalizeSettings({}, true), { quality: 'high', ...DEFAULTS });
  assert.deepEqual(normalizeSettings(null, false), { quality: 'medium', ...DEFAULTS });
  assert.deepEqual(normalizeSettings({ quality: 'ultra', volume: 'x', lang: 'fr', stage: 'mars', camera: 3, shake: 'no', fov: null }, false), { quality: 'medium', ...DEFAULTS });
  const s = normalizeSettings({ quality: 'low', volume: 3, fov: 10, stage: 'beach', lang: 'zh', shake: false, extra: 1 }, true);
  assert.deepEqual(s, { ...DEFAULTS, quality: 'low', volume: 1, fov: 50, stage: 'beach', lang: 'zh', shake: false });
  assert.equal(normalizeSettings({ volume: 0 }, true).volume, 0);
});

test('場地：每個場地兩種語言都有名字，認不得的退回第一個', () => {
  for (const s of STAGES) { assert.ok(DICT.en[s.id] && DICT.zh[s.id], s.id); assert.equal(validStage(s.id), s.id); }
  assert.equal(validStage('nowhere'), 'arena');
});

test('個人紀錄：只算自己的觸球與得分，失誤不算得分', () => {
  const s = emptyStats(), me = { id: 't0p0', team: 0 };
  countEvent(s, { type: 'hit', playerId: 't0p0', kind: 'spike' }, me, null);
  countEvent(s, { type: 'hit', playerId: 't0p1', kind: 'spike' }, me, null);
  countEvent(s, { type: 'point', team: 0 }, me, { id: 't0p0', tag: 'ace' });
  countEvent(s, { type: 'point', team: 1 }, me, { id: 't0p0', tag: 'error' });
  countEvent(s, { type: 'match-end', winner: 0 }, me, null);
  assert.deepEqual(s, { ...emptyStats(), spikes: 1, points: 1, aces: 1, matches: 1, wins: 1 });
});
