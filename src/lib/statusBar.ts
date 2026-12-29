import { isDark, night, PAGE } from './theme'

/** 手機最上面狀態列的顏色，還有拉過頭時露出來的底色。畫面變深時會跟著換，dark 不給就都一樣。回傳的函式會還原 */
export function paintBar(light: string, dark = light): () => void {
  const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  const paint = (top: string, under: string) => {
    if (bar) bar.content = top
    // iPhone 看的可能是 theme-color，也可能是 body 的底色。body 上面另外蓋一層底色，看起來不變
    document.documentElement.style.background = document.body.style.backgroundColor = under
  }
  const now = () => {
    const color = isDark() ? dark : light
    paint(color, color)
  }
  now()
  window.addEventListener('theme', now)
  return () => {
    window.removeEventListener('theme', now)
    paint(isDark() ? PAGE.dark : PAGE.light, '')
  }
}

/** 旅程頁用的：晚上換成夜空的顏色 */
export const paintSky = (sky: string) => paintBar(sky, night(sky))
