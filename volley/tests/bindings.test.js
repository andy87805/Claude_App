import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, DEFAULT_KEYS, bindable, keyName, normalizeKeys, rebind } from '../src/input/bindings.js';
import { createSprint, isStrafe, moveAxes, shoutOf } from '../src/input/keys.js';
import { normalizeSettings } from '../src/settings.js';
import { HINTS } from '../src/ui/gauges.js';

const codes = (keys) => Object.values(keys).flat().filter(Boolean);

test('按鍵設定：預設沒有重複，提示用到的動作都存在', () => {
  assert.equal(new Set(codes(DEFAULT_KEYS)).size, codes(DEFAULT_KEYS).length);
  assert.ok(codes(DEFAULT_KEYS).every(bindable));
  for (const [, action] of HINTS) assert.ok(['pause', 'shout'].includes(action) || ACTIONS.includes(action), action);
});

test('改按鍵：跟別的動作互換，不會兩個動作搶同一個鍵，也不動到原本的設定', () => {
  const a = rebind(DEFAULT_KEYS, 'sprint', 0, 'KeyE');
  assert.deepEqual(a.sprint, ['KeyE', 'ControlRight']);
  assert.deepEqual(a.set, ['ControlLeft', null]);
  assert.deepEqual(DEFAULT_KEYS.sprint, ['ControlLeft', 'ControlRight']);
  assert.deepEqual(rebind(DEFAULT_KEYS, 'sprint', 1, 'ControlLeft').sprint, ['ControlRight', 'ControlLeft']); // 同一個動作的兩格對調
  assert.deepEqual(rebind(DEFAULT_KEYS, 'jump', 0, 'Space').jump, ['Space', null]);
  assert.deepEqual(rebind(DEFAULT_KEYS, 'sprint', 1, null).sprint, ['ControlLeft', null]);
  const b = rebind(DEFAULT_KEYS, 'jump', 1, 'KeyC');
  assert.deepEqual(b.jump, ['Space', 'KeyC']); assert.deepEqual(b.camera, [null, null]);
  for (const k of [a, b]) assert.equal(new Set(codes(k)).size, codes(k).length);
});

test('存檔的按鍵：保留玩家改的，壞掉或重複的拿掉，新動作補預設但不搶鍵', () => {
  const mine = rebind(rebind(DEFAULT_KEYS, 'sprint', 0, 'Mouse3'), 'camera', 0, null);
  assert.deepEqual(normalizeKeys(JSON.parse(JSON.stringify(mine))), mine);
  assert.deepEqual(normalizeKeys(null), DEFAULT_KEYS);
  assert.deepEqual(normalizeKeys({ sprint: 'x', jump: 3 }), DEFAULT_KEYS);
  const k = normalizeKeys({ sprint: ['KeyE', 'KeyE'], jump: ['Escape', '<b>'] });
  assert.deepEqual(k.sprint, ['KeyE', null]); assert.deepEqual(k.jump, [null, null]); assert.deepEqual(k.set, [null, null]);
  assert.deepEqual(normalizeSettings({ keys: mine, display: 'window' }, true).keys, mine);
  assert.equal(normalizeSettings({ display: 'tv' }, true).display, 'fullscreen');
});

test('改過的按鍵真的有用：移動、側移、連按衝刺、按住衝刺、喊話', () => {
  const options = { doubleTap: true, sprintToggle: false, keys: DEFAULT_KEYS };
  const s = createSprint(undefined, options);
  options.keys = rebind(rebind(rebind(rebind(DEFAULT_KEYS, 'forward', 0, 'KeyI'), 'sprint', 0, 'Mouse3'), 'strafe', 0, 'KeyQ'), 'shout2', 0, 'KeyZ');
  assert.equal(moveAxes(new Set(['KeyI']), options.keys).forward, 1);
  assert.equal(moveAxes(new Set(['KeyW']), options.keys).forward, 0);
  assert.equal(isStrafe(new Set(['KeyQ']), options.keys), true);
  assert.equal(shoutOf('KeyZ', options.keys), 2); assert.equal(shoutOf('Digit2', options.keys), 0);
  assert.equal(s.active(new Set(['KeyI', 'Mouse3'])), true);
  assert.equal(s.active(new Set(['KeyI', 'ControlLeft'])), false);
  s.press('KeyI', 1); s.press('KeyI', 1.1);
  assert.equal(s.active(new Set(['KeyI'])), true);
});

test('按鍵名稱：中英文都看得懂', () => {
  assert.equal(keyName('KeyW'), 'W'); assert.equal(keyName('Digit4'), '4'); assert.equal(keyName('Numpad4'), 'Num 4');
  assert.equal(keyName('ControlLeft', 'zh'), '左 Ctrl'); assert.equal(keyName('Mouse2', 'zh'), '右鍵'); assert.equal(keyName('F6'), 'F6');
});
