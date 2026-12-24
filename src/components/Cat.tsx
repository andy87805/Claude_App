import { memo, type ReactNode } from 'react'
import { CREAM, INK, line, ORANGE, oval, rect, s, SKY, WHITE, YELLOW } from '@/art/shapes'
import { Shapes } from './Sticker'

/** 圖片在畫面上的位置：x、y、寬、高 */
type Box = [number, number, number, number]
const Picture = ({ name, box: [x, y, width, height], className }: { name: string; box: Box; className?: string }) => (
  <image href={`/cat/${name}.webp`} x={x} y={y} width={width} height={height} className={className} />
)

/** 影子和白邊共用同一個外形（back），上面才是本體（front） */
const Layers = ({ box, className, back, front }: { box: string; className: string; back: ReactNode; front: ReactNode }) => (
  <span className={`stk cat-art ${className}`} aria-hidden="true">
    <svg viewBox={box}>
      <g className="sh">{back}</g>
      <g className="bk">{back}</g>
      <g>{front}</g>
    </svg>
  </span>
)

const SCOOTER = [
  s(ORANGE, 'M22 130Q20 98 54 94H94Q102 95 105 110L108 122H128L138 72L152 69L163 124Q152 118 141 127Q134 134 130 142H80Q76 122 54 122Q38 122 32 138Q22 138 22 130z'),
  s(INK, rect(34, 85, 66, 12, 6)), s(YELLOW, oval(154, 84, 7)),
]
const Wheel = ({ x }: { x: number }) => (
  <g className="wheel" style={{ transformOrigin: `${x}px 144px` }}>
    <Shapes shapes={[s(INK, oval(x, 144, 16)), s(WHITE, oval(x, 144, 8))]} />
    <path className="thin" fill="none" d={`M${x - 7} 144H${x + 7}M${x} 137V151`} />
  </g>
)
const Scooter = () => (
  <>
    <Shapes shapes={SCOOTER} />
    <path fill="none" strokeWidth="6" d="M144 74L135 46" />
    <path fill="none" d="M142 43L124 48" />
    <Wheel x={54} />
    <Wheel x={148} />
  </>
)

const RIDER: Box = [-10, -59, 145.4, 162.7]

/** 布偶貓騎車 */
export const CatRider = memo(function CatRider() {
  return (
    <Layers className="rider" box="-10 -62 188 228"
      back={<><Scooter /><Picture name="tailw" box={RIDER} className="tail" /><Picture name="bodyw" box={RIDER} /></>}
      front={<><Scooter /><Picture name="tail" box={RIDER} className="tail" /><Picture name="body" box={RIDER} /><Picture name="eyes" box={RIDER} className="blink" /></>} />
  )
})

const SUITCASE = [
  s(SKY, rect(26, 2, 148, 110, 16)), s(CREAM, rect(38, 14, 124, 92, 9)), s(SKY, rect(14, 112, 172, 84, 16)),
  s(ORANGE, rect(38, 112, 17, 84) + rect(145, 112, 17, 84)), line('M84 160V150H116V160'), s(YELLOW, oval(100, 172, 11)),
]
const PEEK: Box = [21, -25, 162.1, 160.4]

/** 布偶貓趴在行李箱裡 */
export const CatInCase = memo(function CatInCase() {
  return (
    <Layers className="in-case" box="0 -34 200 244"
      back={<><Shapes shapes={SUITCASE} /><g className="peek"><Picture name="peekw" box={PEEK} /></g></>}
      front={<><Shapes shapes={SUITCASE} /><g className="peek"><Picture name="peek" box={PEEK} /></g></>} />
  )
})
