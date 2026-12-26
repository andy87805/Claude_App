// 遊戲視窗：全螢幕／無邊框／視窗，以及遊玩中不讓按鍵漏給瀏覽器和系統。
// 用 AozoraVolley.exe 開時，視窗是 exe 自己的（tools/launcher.cs），這裡只負責傳話；
// 直接用瀏覽器開時沒有自己的視窗：進遊戲就用瀏覽器的全螢幕並鎖住快速鍵，沒鎖到的 Ctrl+W 會先跳確認，不會直接關掉
const LETTERS = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', (c) => `Key${c}`);
const LOCK = [...LETTERS, ...Array.from({ length: 10 }, (_, i) => `Digit${i}`), 'Escape', 'MetaLeft', 'MetaRight', 'F4', 'F5', 'Space'];

/**
 * @param exe 是不是由 exe 開的（決定要不要有「離開遊戲」）
 * @param auto 瀏覽器版進遊戲時要不要自動全螢幕
 * @param mode 目前的顯示方式 () => 'fullscreen' | 'borderless' | 'window'
 */
export function createAppWindow({ exe, auto = true, mode }) {
  const host = window.chrome?.webview ?? null;
  const tell = (text) => host.postMessage(text);
  let playing = false;
  if (host) {
    tell(`display:${mode()}`);
    // Alt+空白鍵被 Windows 拿去當視窗選單，exe 攔下來再轉成一般的按鍵
    host.addEventListener('message', (e) => {
      const m = /^space:([01])$/.exec(e.data);
      if (m) window.dispatchEvent(new KeyboardEvent(m[1] === '1' ? 'keydown' : 'keyup', { code: 'Space', key: ' ', altKey: true, cancelable: true }));
    });
    return {
      modes: ['fullscreen', 'borderless', 'window'],
      show: () => tell(`display:${mode()}`),
      enter() {},
      playing(on) { if (on !== playing) { playing = on; tell(`playing:${on ? 1 : 0}`); } },
      /** exe 要遊戲暫停：切走視窗，或遊玩中按到 Ctrl+Esc、Alt+F4 */
      onPause(fn) { host.addEventListener('message', (e) => { if (e.data === 'pause') fn(); }); },
      quit: () => tell('quit'),
    };
  }

  let asking = false, declined = false; // 玩家自己離開全螢幕就尊重他，回選單再開始才會再問
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) { declined = true; navigator.keyboard?.unlock?.(); } });
  window.addEventListener('beforeunload', (e) => { if (playing) e.preventDefault(); });
  return {
    modes: ['fullscreen', 'window'],
    show() { if (mode() === 'window') { if (document.fullscreenElement) document.exitFullscreen(); } else this.enter(true, true); },
    /** 要在按下按鈕的當下呼叫，瀏覽器才准 */
    async enter(again = false, asked = false) {
      if (!(auto || asked) || mode() === 'window' || asking || document.fullscreenElement || (declined && !again)) return;
      asking = true;
      try {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        declined = false;
        await navigator.keyboard?.lock?.(LOCK);
      } catch { /* 不准就用視窗玩 */ } finally { asking = false; }
    },
    playing(on) { playing = on; },
    onPause() {},
    quit: exe ? () => { playing = false; fetch('/quit', { method: 'POST' }).catch(() => {}); } : null,
  };
}
