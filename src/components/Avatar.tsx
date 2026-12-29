const COLORS = ['#ffc93a', '#bfe3ff', '#ff9ebc', '#8fe0bb', '#ffb08a', '#d5c6ff']

export function colorOf(id: string): string {
  let n = 0
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0
  return COLORS[n % COLORS.length]!
}

type Props = { memberId: string; name: string; src?: string | null | undefined; size?: number }

/** 大頭貼；沒有圖時用名字第一個字和固定的顏色。名字會寫在旁邊，所以圖本身不念出來 */
export function Avatar({ memberId, name, src, size = 44 }: Props) {
  const style = { width: size, height: size, background: src ? 'none' : colorOf(memberId), fontSize: size * 0.45 }
  return (
    <span className={`avatar ${src ? 'photo' : ''}`} style={style} aria-hidden="true">
      {src ? <img src={src} alt="" width={size} height={size} /> : ([...name.trim()][0] ?? '？')}
    </span>
  )
}
