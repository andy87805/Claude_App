import { memo, type ReactNode, useId } from 'react'
import { CREAM, flat, INK, line, ORANGE, oval, PINK, rect, RED, s, type Shape, SKY, WHITE, YELLOW } from '@/art/shapes'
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

/** 車頭和駕駛座。車門上緣 y=126，貓坐在裡面；後面接什麼（後車廂、巴士）由用的人給 */
export type Car = { behind: Shape[]; front: Shape[]; /** 後輪 */ wheel: number }
const FRONT_WHEEL = 146

const SEAT = s('#ffb84d', 'M30 128V110Q30 98 41 98Q51 98 51 110V128z')
const NOSE: Shape[] = [
  s('#d94f17', 'M118 178Q120 153 146 153Q172 153 174 178z'),
  line('M62 132V165Q62 170 67 170H107Q112 170 112 165V132M68 141H79'),
  s('#e4e6ec', rect(177, 165, 18, 9, 4)), s(YELLOW, oval(180, 146, 6.5, 8)),
]
const GLASS = 'M140 126L152 88Q153 85 157 86T160 91L149 126z'

const DRIVER: Box = [0, 0, 145.4, 162.7]
/** 方向盤穿過兩隻手的掌心 */
const RIM = 'M95.5 110A18.8 14.5 -10 1 1 132.5 104.500A18.8 14.5 -10 1 1 95.5 110z'
const Rim = () => (
  <>
    <path className="rim" fill="none" d={RIM} />
    <path fill="none" d="M97 111L114 108L131 105M114 108L136 128" />
  </>
)

/** 影子和白邊用的外形 */
export const CarBack = ({ behind, front }: Car) => (
  <>
    <Shapes shapes={[...behind, SEAT]} />
    <Picture name="tailw" box={DRIVER} className="tail" />
    <Picture name="bodyw" box={DRIVER} />
    <path fill={SKY} d={GLASS} />
    <Shapes shapes={[...front, ...NOSE]} />
  </>
)
export function CarFront({ behind, front }: Car) {
  const paws = useId()
  return (
    <>
      <Shapes shapes={[...behind, SEAT]} />
      <Picture name="tail" box={DRIVER} className="tail" />
      <Picture name="body" box={DRIVER} />
      <Picture name="eyes" box={DRIVER} className="blink" />
      <Rim />
      {/* 手指疊在方向盤上面，才是握著 */}
      <clipPath id={paws}><ellipse cx="96.3" cy="110.5" rx="7.6" ry="6.4" /><ellipse cx="132.3" cy="104.3" rx="7.2" ry="6.4" /></clipPath>
      <g clipPath={`url(#${paws})`}><Picture name="body" box={DRIVER} /></g>
      <path fill="rgb(191 227 255 / .6)" d={GLASS} />
      <Shapes shapes={[...front, ...NOSE]} />
    </>
  )
}

const Wheel = ({ x }: { x: number }) => (
  <g className="wheel" style={{ transformOrigin: `${x}px 183px` }}>
    <Shapes shapes={[s(INK, oval(x, 183, 18)), s(WHITE, oval(x, 183, 9.5))]} />
    <path className="thin" fill="none" d={`M${x - 9} 183H${x + 9}M${x} 174V192`} />
  </g>
)
export const Wheels = ({ wheel }: Pick<Car, 'wheel'>) => <><Wheel x={wheel} /><Wheel x={FRONT_WHEEL} /></>

/** 小敞篷車，後車廂放行李 */
const ROADSTER: Car = {
  behind: [
    line('M-19 82V76H-7V82'), s(PINK, rect(-28, 82, 30, 20, 4)), s(SKY, rect(-36, 101, 46, 28, 5)), flat(CREAM, rect(-29, 103, 4, 24) + rect(-1, 103, 4, 24)),
  ],
  front: [
    s(ORANGE, 'M-38 178Q-50 142 -30 132Q-14 125 22 125H32Q36 130 44 130H128Q134 130 138 125Q168 124 180 141Q191 154 188 178z'), flat(CREAM, 'M-39 162H187V167H-39z'),
    s('#d94f17', 'M-21 178Q-19 153 7 153Q33 153 35 178z'), s('#e4e6ec', rect(-49, 165, 16, 9, 4)), s(RED, rect(-41, 143, 7, 12, 3)),
  ],
  wheel: 7,
}

/** 布偶貓開車 */
export const CatDriver = memo(function CatDriver() {
  return (
    <Layers className="driver" box="-56 -6 258 212"
      back={<><CarBack {...ROADSTER} /><Wheels {...ROADSTER} /></>}
      front={<><CarFront {...ROADSTER} /><Wheels {...ROADSTER} /></>} />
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
