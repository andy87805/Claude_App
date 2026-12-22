import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings } from '../src/settings.js';

test('設定：依有沒有 WebGPU 給預設畫質，壞掉的存檔退回預設', () => {
  assert.deepEqual(normalizeSettings({}, true), { quality: 'high', volume: 0.8 });
  assert.deepEqual(normalizeSettings(null, false), { quality: 'medium', volume: 0.8 });
  assert.deepEqual(normalizeSettings({ quality: 'ultra', volume: 'x' }, false), { quality: 'medium', volume: 0.8 });
  assert.deepEqual(normalizeSettings({ quality: 'low', volume: 3 }, true), { quality: 'low', volume: 1 });
  assert.equal(normalizeSettings({ volume: 0 }, true).volume, 0);
});
