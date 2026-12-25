// 從「青空排球.exe」開啟時（網址帶 ?app）：進遊戲就全螢幕，並鎖住瀏覽器快捷鍵。
// 衝刺是 Ctrl、前進是 W，沒鎖住的話 Ctrl+W 會把視窗關掉；只有全螢幕時瀏覽器才允許鎖
export function createAppWindow(on) {
  let asking = false, declined = false; // 玩家自己離開全螢幕就尊重他，下一場再說
  const keys = ['KeyW', 'KeyT', 'KeyN', 'Escape'];
  if (on) document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) { declined = true; navigator.keyboard?.unlock?.(); } });
  return {
    on,
    /** 要在按下按鈕的當下呼叫，瀏覽器才准 */
    async enter(again = false) {
      if (!on || asking || document.fullscreenElement || (declined && !again)) return;
      asking = true;
      try {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        declined = false;
        await navigator.keyboard?.lock?.(keys);
      } catch { /* 不准就用視窗玩 */ } finally { asking = false; }
    },
    quit() { fetch('/quit', { method: 'POST' }).catch(() => {}); },
  };
}
