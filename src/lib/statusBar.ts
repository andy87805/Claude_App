/** 手機最上面狀態列的顏色，還有拉過頭時露出來的底色。回傳的函式會還原 */
export function paintBar(color: string): () => void {
  const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  const paint = (top: string, under: string) => {
    if (bar) bar.content = top
    // iPhone 看的可能是 theme-color，也可能是 body 的底色。body 上面另外蓋一層白，看起來不變
    document.documentElement.style.background = document.body.style.backgroundColor = under
  }
  paint(color, color)
  return () => paint('#ffffff', '')
}
