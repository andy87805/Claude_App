// 按鍵設定：動作 → 兩個按鍵（主要、備用）。純資料，不碰畫面
// 按鍵用 KeyboardEvent.code（實體位置，不受輸入法影響）；滑鼠鍵寫成 Mouse0（左）、Mouse1（中）、Mouse2（右）、Mouse3／4（側鍵）
const SHOUT_KEYS = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`shout${i + 1}`, [`Digit${i + 1}`, `Numpad${i + 1}`]]));
export const DEFAULT_KEYS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  sprint: ['ControlLeft', 'ControlRight'], strafe: ['ShiftLeft', 'ShiftRight'], jump: ['Space', null],
  hit: ['Mouse0', null], set: ['KeyE', null], dive: ['Mouse2', null], reset: ['KeyR', null], camera: ['KeyC', null],
  ...SHOUT_KEYS,
};
export const ACTIONS = Object.keys(DEFAULT_KEYS);
export const MOVES = ['forward', 'back', 'left', 'right'];

/** 固定用途，不能拿來綁：暫停、FPS、全螢幕，還有 Windows 自己要用的 */
const FIXED = new Set(['Escape', 'F3', 'F11', 'MetaLeft', 'MetaRight', 'ContextMenu', 'PrintScreen', 'Unidentified', '']);
export const bindable = (code) => typeof code === 'string' && /^[A-Za-z0-9]{1,24}$/.test(code) && !FIXED.has(code);

/** 存檔讀回來：認不得的、重複的都拿掉；沒存過的動作用預設（預設鍵已經被別的動作用走就空著） */
export function normalizeKeys(raw) {
  const given = raw && typeof raw === 'object' ? raw : {}, used = new Set(), out = {};
  const take = (list) => [0, 1].map((i) => { const c = list[i]; if (!bindable(c) || used.has(c)) return null; used.add(c); return c; });
  const saved = ACTIONS.filter((a) => Array.isArray(given[a]));
  for (const a of saved) out[a] = take(given[a]);
  for (const a of ACTIONS) out[a] ??= take(DEFAULT_KEYS[a]);
  return Object.fromEntries(ACTIONS.map((a) => [a, out[a]]));
}

/** 把 code 綁到某個動作的第 slot 格。別的動作正在用這個鍵就互換，不會有兩個動作搶同一個鍵 */
export function rebind(keys, action, slot, code) {
  const out = Object.fromEntries(Object.entries(keys).map(([a, list]) => [a, [...list]]));
  const old = out[action][slot];
  if (code) for (const list of Object.values(out)) { const i = list.indexOf(code); if (i >= 0) list[i] = old; }
  out[action][slot] = code;
  return out;
}

export const has = (keys, action, code) => keys[action].includes(code);
export const isDown = (keys, action, codes) => keys[action].some((c) => c && codes.has(c));
/** 畫面上提示用的那一個鍵 */
export const mainKey = (keys, action) => keys[action][0] ?? keys[action][1];

const NAMES = {
  Space: ['Space', '空白鍵'], ControlLeft: ['L Ctrl', '左 Ctrl'], ControlRight: ['R Ctrl', '右 Ctrl'], ShiftLeft: ['L Shift', '左 Shift'], ShiftRight: ['R Shift', '右 Shift'], AltLeft: ['L Alt', '左 Alt'], AltRight: ['R Alt', '右 Alt'],
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
  CapsLock: 'Caps', PageUp: 'PgUp', PageDown: 'PgDn', Delete: 'Del', Insert: 'Ins',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
  Mouse0: ['left click', '左鍵'], Mouse1: ['middle click', '中鍵'], Mouse2: ['right click', '右鍵'], Mouse3: ['side button 1', '側鍵 1'], Mouse4: ['side button 2', '側鍵 2'],
};
export function keyName(code, lang = 'en') {
  const n = NAMES[code];
  if (n) return Array.isArray(n) ? n[lang === 'zh' ? 1 : 0] : n;
  return code.replace(/^(Key|Digit)(?=.$)/, '').replace(/^Numpad/, 'Num ').replace(/^Mouse/, 'M');
}
