import { type CSSProperties, memo, type ReactNode, useEffect } from 'react'
import { LANDMARKS } from '@/art/landmarks'
import { Cutout } from '@/components/Sticker'

const landOf = (tz: string) => LANDMARKS[tz] ?? LANDMARKS['Asia/Taipei']!

/** 旅程那個國家的三個代表物，排成一排 */
export const Landmarks = memo(function Landmarks({ tz }: { tz: string }) {
  return <div className="marks" aria-hidden="true">{landOf(tz).art.map((shapes, i) => <Cutout key={i} shapes={shapes} />)}</div>
})

/** 行程頁的背景：那個國家的天空、雲和站在山丘上的代表物 */
export function Backdrop({ tz, children }: { tz: string; children: ReactNode }) {
  const { sky, hill } = landOf(tz)
  // 手機最上面的狀態列、拉過頭時露出來的地方，也用同一個顏色
  useEffect(() => {
    const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    const before = bar?.content
    bar?.setAttribute('content', sky)
    document.documentElement.style.background = sky
    return () => {
      if (before) bar!.content = before
      document.documentElement.style.background = ''
    }
  }, [sky])
  return (
    <div className="world" style={{ '--sky': sky, '--hill': hill } as CSSProperties}>
      <div className="backdrop" aria-hidden="true">
        <svg className="puffs" viewBox="0 0 400 110" fill="#fff" preserveAspectRatio="xMidYMin slice">
          <path d="M150 44a11 11 0 0 1 2-22a17 17 0 0 1 32-4a12 12 0 0 1 8 26zM300 34a13 13 0 0 1 3-26a19 19 0 0 1 35-5a14 14 0 0 1 9 31zM18 98a9 9 0 0 1 2-18a14 14 0 0 1 26-3a10 10 0 0 1 6 21z" />
        </svg>
        <div className="land">
          <svg className="hill" viewBox="0 0 400 90" preserveAspectRatio="none"><path d="M0 90V40Q50 8 110 34T230 26T330 34T400 22V90z" /></svg>
          <Landmarks tz={tz} />
        </div>
      </div>
      {children}
    </div>
  )
}
