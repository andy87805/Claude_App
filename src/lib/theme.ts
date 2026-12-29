/** 畫面深淺：跟手機、淺色、深色。存在這支手機 */
export type Theme = 'auto' | 'light' | 'dark'

export const PAGE = { light: '#ffffff', dark: '#12151f' }

export const savedTheme = (): Theme => {
  try {
    const t = localStorage.getItem('theme')
    return t === 'light' || t === 'dark' ? t : 'auto'
  } catch {
    return 'auto'
  }
}

export function setTheme(theme: Theme) {
  try {
    if (theme === 'auto') localStorage.removeItem('theme')
    else localStorage.setItem('theme', theme)
  } catch { /* 存不了就只有這次有效 */ }
  window.dispatchEvent(new CustomEvent('theme', { detail: theme }))
}

export const isDark = () => document.documentElement.dataset.theme === 'dark'

/** 白天的顏色換成晚上的：留一點原本的色調，其他是夜空 */
export function night(hex: string): string {
  const [day, sky] = [hex, '#141826'].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)))
  return `#${day!.map((v, i) => Math.round(v * 0.16 + sky![i]! * 0.84).toString(16).padStart(2, '0')).join('')}`
}

/** 畫面出來之前就先決定深淺，才不會先閃一下白的。手機的設定改了、設定頁按了，都會走這裡 */
export const EARLY_THEME = `(function(){var m=matchMedia('(prefers-color-scheme: dark)'),e=document.documentElement;function f(t){if(!t)try{t=localStorage.getItem('theme')}catch(_){}e.dataset.theme=t==='dark'||(t!=='light'&&m.matches)?'dark':'light'}f();addEventListener('theme',function(x){f(x.detail)});m.addEventListener('change',function(){dispatchEvent(new CustomEvent('theme'))})})()`
