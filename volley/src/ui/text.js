// 介面文字。原作只有英文，所以預設英文；設定裡可以換成中文
const EN = {
  home: 'home', away: 'away', set: 'set', to: 'to',
  play: 'play', locker: 'locker', profile: 'profile', settings: 'settings',
  local: 'local', localSub: 'play a match with bots', practice: 'practice', practiceSub: 'freeplay, no score', system: 'system settings', systemSub: 'configure video, audio, etc',
  help: 'how to play', helpSub: 'controls and gauges', start: 'start match', back: 'back', freeplay: 'freeplay', stage: 'stage', player: 'player',
  mode: 'players', difficulty: 'bots', format: 'match', easy: 'easy', normal: 'normal', hard: 'hard', quick: 'one set to 7', standard: 'best of 3 to 14',
  gameplay: 'gameplay', crosshair: 'crosshair', cameras: 'cameras', controls: 'controls',
  touchOutline: 'last-touch outline', touchOutlineSub: 'outline the last player who touched the ball', reach: 'reach marker', reachSub: 'ball landing and reach helpers',
  controlHints: 'control hints', controlHintsSub: 'show keys in the bottom right', names: 'name tags', namesSub: 'show names above players', sprintToggle: 'sprint toggle', sprintToggleSub: 'press once to keep sprinting', doubleTap: 'double-tap sprint', doubleTapSub: 'tap a direction twice to sprint',
  shape: 'shape', color: 'color', auto: 'auto', size: 'size', floorRing: 'floor ring', floorRingSub: 'circle on the ground where you aim',
  camera: 'preferred camera', fov: 'field of view', shake: 'camera shake', shakeSub: 'shake on heavy hits', dynamic: 'dynamic', action: 'action', broadcast: 'broadcast', static: 'static',
  video: 'system', quality: 'quality', low: 'low', medium: 'medium', high: 'high', quit: 'quit', quitSub: 'close the game', slowGpu: 'Running on the integrated GPU. Open the game with AozoraVolley.exe to use your graphics card.', fps: 'show FPS', fpsSub: 'frames per second, slowest frame, resolution (F3)', volume: 'volume', language: 'language', resetAll: 'reset all',
  resume: 'resume', paused: 'paused', menu: 'main menu', again: 'play again', victory: 'victory!', defeat: 'defeat',
  point: 'point!', spike: 'spike!', ace: 'ace!', block: 'block!', error: 'error', in: 'in', out: 'out', onTheLine: 'on the line!', game: 'game!', matchWon: 'match!', setPoint: 'set point', matchPoint: 'match point', replay: 'instant replay', replaySkip: 'space to skip',
  'under-net': 'under the net', 'foot-fault': 'foot fault', 'serve-drop': 'missed serve', antenna: 'outside the antenna', 'double-contact': 'double touch', 'four-hits': 'four touches', 'serve-touch': 'serve touched',
  kMove: 'move', kToss: 'toss', kServe: 'serve', kReset: 'reset ball', kTouch: 'touch', kSpike: 'spike', kSet: 'set', kDive: 'dive', kBlock: 'block', kJump: 'jump', kStrafe: 'strafe', kSprint: 'sprint', kCamera: 'camera', kPause: 'pause', kTalk: 'callouts', kZoom: 'zoom', kTop: 'topspin / float', kCurve: 'curve',
  kForward: 'forward', kForwardSub: 'hold while serving or spiking for topspin', kBack: 'backward', kBackSub: 'hold while serving for a float', kLeft: 'left', kRight: 'right', kCurveSub: 'hold while hitting to curve, while blocking to reach', kStrafeSub: 'face the cursor; cancels a jump', kJumpSub: 'hold to charge, release to jump',
  kHit: 'touch / spike / toss', kHitSub: 'hold to charge while serving or in the air', kSetSub: 'hold to charge', kDiveBlock: 'dive / block', kDiveBlockSub: 'on the ground / in the air', kFull: 'fullscreen / window', wheel: 'mouse wheel',
  keysMove: 'movement', keysBall: 'ball and camera', keysTalk: 'callouts', keysFixedTitle: 'fixed keys', keysReset: 'reset keys', keysPress: 'press a key…', keysHelp: 'Click a box, then press a key or mouse button. Esc cancels, Backspace clears. A key already in use swaps places.', keysFixed: 'That key is reserved. Pick another one.',
  display: 'display', displaySub: 'F11 switches to a window and back', d_fullscreen: 'fullscreen', d_borderless: 'borderless', d_window: 'window',
  matches: 'matches', wins: 'wins', losses: 'losses', winrate: 'winrate', points: 'points', spikes: 'spikes', blocks: 'blocks', receives: 'receives', sets: 'sets', aces: 'aces', jumps: 'jumps', playtime: 'playtime',
  groggy: 'GROGGY', stamina: 'infinite stamina', hints: 'ball hints', on: 'on', off: 'off', hold: 'hold', hour: 'h', minute: 'm',
  bootDraw: 'starting graphics…', bootPlayers: 'loading players…', bootStage: 'building stage…', bootFaces: 'taking portraits…', bootCompile: 'compiling shaders… (slower the first time)', bootDone: 'ready',
  arena: 'nationals arena', gym: 'gym red', gymBlue: 'gym blue', gymGreen: 'gym green', gymGold: 'gym gold', park: 'park', beach: 'beach', sky: 'sky', moon: 'moon', void: 'void', night: 'blue void',
};
const ZH = {
  home: '我方', away: '對手', set: '局', to: '先得',
  play: '開始', locker: '選角', profile: '紀錄', settings: '設定',
  local: '單機比賽', localSub: '和電腦打一場', practice: '練習', practiceSub: '自由練球，不計分', system: '系統設定', systemSub: '畫質、音量、語言',
  help: '操作說明', helpSub: '按鍵與量表', start: '開始比賽', back: '返回', freeplay: '自由練習', stage: '場地', player: '球員',
  mode: '人數', difficulty: '電腦', format: '賽制', easy: '簡單', normal: '普通', hard: '困難', quick: '一局 7 分', standard: '三戰兩勝 14 分',
  gameplay: '遊玩', crosshair: '準星', cameras: '鏡頭', controls: '按鍵',
  touchOutline: '最後觸球描邊', touchOutlineSub: '標出最後碰到球的人', reach: '落點與可觸提示', reachSub: '球的落點、球上的準星',
  controlHints: '按鍵提示', controlHintsSub: '在右下角顯示按鍵', names: '名牌', namesSub: '在球員頭上顯示名字', sprintToggle: '衝刺切換', sprintToggleSub: '按一下就持續衝刺', doubleTap: '連按衝刺', doubleTapSub: '同方向連按兩下衝刺',
  shape: '形狀', color: '顏色', auto: '自動', size: '大小', floorRing: '地面圓環', floorRingSub: '在瞄準的地面上畫圈',
  camera: '預設鏡頭', fov: '視野角度', shake: '鏡頭晃動', shakeSub: '重擊時晃動', dynamic: '動態', action: '近身', broadcast: '轉播', static: '固定',
  video: '系統', quality: '畫質', low: '低', medium: '中', high: '高', quit: '離開遊戲', quitSub: '關閉視窗', slowGpu: '目前用的是內建顯示卡，畫面會比較慢。用 AozoraVolley.exe 開啟就會改用獨立顯示卡。', fps: '顯示 FPS', fpsSub: '每秒張數、最慢一格、實際解析度（F3）', volume: '音量', language: '語言', resetAll: '全部重設',
  resume: '繼續', paused: '暫停', menu: '回主選單', again: '再來一場', victory: '勝利！', defeat: '落敗',
  point: '得分！', spike: '扣球！', ace: '發球得分！', block: '攔網！', error: '失誤', in: '界內', out: '界外', onTheLine: '壓線！', game: '拿下這局！', matchWon: '比賽結束！', setPoint: '局點', matchPoint: '賽末點', replay: '即時重播', replaySkip: '按空白鍵跳過',
  'under-net': '球從網下過', 'foot-fault': '發球踩線', 'serve-drop': '發球沒打到', antenna: '標誌桿外過網', 'double-contact': '連擊', 'four-hits': '四次擊球', 'serve-touch': '發球未過網觸球',
  kMove: '移動', kToss: '拋球', kServe: '發球', kReset: '重新拿球', kTouch: '接球', kSpike: '扣球', kSet: '舉球', kDive: '魚躍', kBlock: '攔網', kJump: '跳躍', kStrafe: '側移', kSprint: '衝刺', kCamera: '鏡頭', kPause: '暫停', kTalk: '喊話', kZoom: '縮放', kTop: '上旋／飄球', kCurve: '彎球',
  kForward: '往前', kForwardSub: '發球、扣球時按住＝上旋', kBack: '往後', kBackSub: '發球時按住＝飄球', kLeft: '往左', kRight: '往右', kCurveSub: '擊球時按住＝彎球，攔網時移手', kStrafeSub: '身體面向準星；蓄力跳時按＝取消', kJumpSub: '按住蓄力，放開起跳',
  kHit: '接球／扣球／拋球', kHitSub: '發球和空中按住蓄力', kSetSub: '按住蓄力', kDiveBlock: '魚躍／攔網', kDiveBlockSub: '在地上／在空中', kFull: '全螢幕／視窗', wheel: '滑鼠滾輪',
  keysMove: '移動', keysBall: '擊球與鏡頭', keysTalk: '喊話', keysFixedTitle: '固定按鍵', keysReset: '重設按鍵', keysPress: '請按鍵…', keysHelp: '點一格，再按想要的按鍵或滑鼠鍵。Esc 取消，Backspace 清空；按到別的動作在用的鍵會互換。', keysFixed: '這個鍵是保留的，請換一個。',
  display: '顯示方式', displaySub: 'F11 可以在視窗和全螢幕之間切換', d_fullscreen: '全螢幕', d_borderless: '無邊框', d_window: '視窗',
  matches: '場數', wins: '勝', losses: '敗', winrate: '勝率', points: '得分', spikes: '扣球', blocks: '攔網', receives: '接球', sets: '舉球', aces: '發球得分', jumps: '跳躍', playtime: '遊玩時間',
  groggy: '累倒了', stamina: '無限體力', hints: '球路提示', on: '開', off: '關', hold: '按住', hour: '時', minute: '分',
  bootDraw: '準備繪圖…', bootPlayers: '載入球員…', bootStage: '布置場地…', bootFaces: '拍大頭照…', bootCompile: '編譯畫面…（第一次開會久一點）', bootDone: '準備完成',
  arena: '全國競技場', gym: '體育館紅', gymBlue: '體育館藍', gymGreen: '體育館綠', gymGold: '體育館黃', park: '公園', beach: '沙灘', sky: '天空', moon: '月球', void: '白色虛空', night: '藍色虛空',
};
export const DICT = { en: EN, zh: ZH };
export const LANGS = [['en', 'english'], ['zh', '中文']];
let lang = 'en';
export function setLang(v) { lang = DICT[v] ? v : 'en'; }
export const getLang = () => lang;
export const t = (k) => DICT[lang][k] ?? k;
