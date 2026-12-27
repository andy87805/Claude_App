import { type CSSProperties, memo, type ReactNode } from 'react'
import { ELSEWHERE, LANDMARKS } from '@/art/landmarks'
import { oval, repeat } from '@/art/shapes'
import { Cutout } from '@/components/Sticker'
import { moonPath } from '@/lib/sky'

/** 一整條可以接起來的風景。len 是多長重複一次，畫三次才夠最寬的畫面 */
const WIDE = 1440
const Strip = ({ name, pace, len, tall, children }: { name: string; pace: number; len: number; tall: number; children: ReactNode }) => (
  <svg className={`strip ${name}`} data-loop={`${pace},${len}`} viewBox={`0 0 ${WIDE} ${tall}`} style={{ '--wide': WIDE, '--tall': tall } as CSSProperties}>
    {children}
  </svg>
)

/** 每 12 座山重複一次，也就是 480 */
const hills = (y: number, height: number, spread: number, tall: number) =>
  `M0 ${tall}V${y}${repeat(36, (i) => {
    const x = i * 40
    const top = y - height * (i % 2 ? -0.4 : 1) * (0.6 + 0.4 * Math.sin((i % 12) * spread))
    return `Q${x + 20} ${top.toFixed(1)} ${x + 40} ${y}`
  })}V${tall}z`
const FAR = hills(56, 50, 1.7, 100)
const NEAR = hills(30, 26, 2.3, 50)
const TREES = [30, 52, 150, 236, 258, 276, 388, 452]
const trees = (draw: (x: number, y: number, r: number) => string) => repeat(3, (n) => TREES.map((x, i) => draw(x + n * 480, 34 + ((i * 5) % 7), 8 + ((i * 3) % 4))).join(''))
const LEAVES = trees((x, y, r) => `M${x} ${y - r * 3}Q${x + r * 1.3} ${y - r} ${x + r} ${y}H${x - r}Q${x - r * 1.3} ${y - r} ${x} ${y - r * 3}z`)
const WAVES = repeat(24, (i) => `M${i * 60 + 6} ${9 + (i % 2) * 9}q8-5 16 0t16 0`)
const GRASS = `M0 26V14${repeat(144, (i) => `q2-${7 + ((i % 18) * 7) % 6} 5 0t5 0`)}V26z`
const FLOWERS = [22, 74, 96, 168, 210, 262, 318, 340]
const petals = (every: number) => repeat(4, (n) => FLOWERS.filter((_, i) => i % 3 === every).map((x, i) => oval(x + n * 360, 8 + (i % 3) * 3, 3.6)).join(''))
const RUSH = repeat(4, (n) => `M${20 + n * 360} 12h70M${150 + n * 360} 54h110M${290 + n * 360} 92h50M${70 + n * 360} 132h90M${250 + n * 360} 160h64`)

const CLOUDS = [
  'M20 46a13 13 0 0 1 3-26a19 19 0 0 1 35-5a14 14 0 0 1 9 31z',
  'M10 46a15 15 0 0 1 3-30a22 22 0 0 1 41-6a16 16 0 0 1 10 36z',
  'M16 40a10 10 0 0 1 2-20a15 15 0 0 1 28-3a11 11 0 0 1 6 23z',
]
/** 快慢、起點、多久出現一次、高度、大小 */
const SKY: [number, number, number, number, number][] = [[0.1, 40, 520, 112, 1], [0.16, 300, 640, 150, 0.8], [0.07, 190, 460, 66, 0.7], [0.13, 420, 580, 96, 1.2]]
const STARS = Array.from({ length: 34 }, (_, i) => ({ x: (i * 61.8) % 100, y: (i * 37.3) % 62, r: 1 + ((i * 7) % 3) * 0.5, late: (i % 5) * 0.7 }))

function ray(i: number): string {
  const at = (r: number, off: number) => {
    const a = ((i * 30 + off) * Math.PI) / 180
    return `${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`
  }
  return `M${at(43, 0)}L${at(32, 8)}L${at(32, -8)}z`
}
const RAYS = repeat(12, ray)

/** 天空和最遠的東西：漸層、星星、流星、太陽或月亮、雲 */
export const Heaven = memo(function Heaven({ age }: { age: number | null }) {
  return (
    <>
      <div className="stars">
        {STARS.map((s, i) => <i key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.r * 2, height: s.r * 2, animationDelay: `${-s.late}s` }} />)}
        <i className="shooting" />
      </div>
      <div className="orb">
        {age === null ? (
          <svg viewBox="-50 -50 100 100"><path className="rays" d={RAYS} /><circle r="25" /></svg>
        ) : (
          <svg viewBox="-50 -50 100 100"><circle className="dark" r="26" /><path d={moonPath(age, 26)} /><g className="craters"><circle cx="-8" cy="-7" r="5" /><circle cx="7" cy="8" r="6.5" /><circle cx="9" cy="-11" r="3" /></g></svg>
        )}
      </div>
      {SKY.map(([pace, from, every, top, size], i) => (
        <svg key={i} className="cloud" data-drift={`${pace},${from},${every}`} viewBox="0 0 80 50" style={{ '--top': top, '--w': 80 * size } as CSSProperties}><path d={CLOUDS[i % 3]} /></svg>
      ))}
    </>
  )
})

/** 山、代表物、海、馬路。tz 是下一趟要去的地方，沒有就用機場、小島、高山 */
export const Land = memo(function Land({ tz }: { tz: string | null }) {
  const art = tz === null ? [] : (LANDMARKS[tz] ?? ELSEWHERE).art
  return (
    <>
      <Strip name="far" pace={0.16} len={480} tall={100}><path d={FAR} /></Strip>
      {art.map((shapes, i) => (
        <span key={`${tz}${i}`} className="sight stk" data-drift={`0.3,${270 + i * 220},660`}><Cutout shapes={shapes} /></span>
      ))}
      <Strip name="near" pace={0.42} len={480} tall={50}><path className="leaves" d={LEAVES} /><path d={NEAR} /></Strip>
      <div className="sea"><i className="glitter" /></div>
      <Strip name="waves" pace={0.7} len={120} tall={30}><path d={WAVES} /></Strip>
      <div className="lane" />
      <Strip name="dashes" pace={1} len={60} tall={6}><path d={`M0 3H${WIDE}`} /></Strip>
    </>
  )
})

/** 比貓還近的東西：路邊的草和花，還有加速時的風 */
export const Front = memo(function Front() {
  return (
    <>
      <Strip name="rush" pace={3} len={360} tall={180}><path d={RUSH} /></Strip>
      <Strip name="verge" pace={1.5} len={360} tall={26}>
        <path d={GRASS} />
        <path fill="var(--pk)" d={petals(0)} /><path fill="var(--ye)" d={petals(1)} /><path fill="#fff" d={petals(2)} />
      </Strip>
    </>
  )
})
