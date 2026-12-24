import { memo } from 'react'
import { oval, repeat } from '@/art/shapes'
import type { Sky } from '@/lib/weather'

/** 每 12 座山重複一次，所以往左捲 480 就能接回開頭 */
const hills = (y: number, height: number, spread: number) =>
  `M0 220V${y}${repeat(24, (i) => {
    const x = i * 40
    const top = y - height * (i % 2 ? -0.4 : 1) * (0.6 + 0.4 * Math.sin((i % 12) * spread))
    return `Q${x + 20} ${top.toFixed(1)} ${x + 40} ${y}`
  })}V220z`

const BACK = hills(150, 46, 1.7)
const FRONT = hills(168, 26, 2.3)
const WAVES = repeat(14, (i) => `M${i * 60 + 6} ${179 + (i % 2) * 7}q8-5 16 0t16 0`)

/** 每一排往左下偏一點，落下一格（-20, 60）剛好接到下一排 */
const falling = (dot: (x: number, y: number) => string) =>
  repeat(6, (row) => repeat(16, (i) => dot(i * 32 - row * 20 + ((i * 17) % 13), row * 60 - 90 + ((i * 29) % 47))))
const RAIN = falling((x, y) => `M${x} ${y}l-6 18`)
const SNOW = falling((x, y) => oval(x, y, 3))

/** 貓騎車時往後退的風景：雲、兩層山、海、馬路 */
export const Scene = memo(function Scene({ sky = 'sun' }: { sky?: Sky }) {
  return (
    <svg className="scene" viewBox="0 0 400 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <g className="clouds" fill="#fff">
        <path d="M70 62a13 13 0 0 1 3-26a19 19 0 0 1 35-5a14 14 0 0 1 9 31z" />
        {sky !== 'sun' && <path d="M190 54a15 15 0 0 1 3-30a22 22 0 0 1 41-6a16 16 0 0 1 10 36z" />}
        <path d="M290 88a10 10 0 0 1 2-20a15 15 0 0 1 28-3a11 11 0 0 1 6 23z" />
      </g>
      <path className="hills far" fill="#8fd9b4" d={BACK} />
      <path className="hills" fill="#3dbb83" d={FRONT} />
      <rect y="172" width="400" height="22" fill="#2f8fe8" />
      <path className="waves" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" d={WAVES} />
      <rect y="194" width="400" height="26" fill="#4a5063" />
      <path className="road" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeDasharray="26 34" d="M0 207H840" />
      {(sky === 'rain' || sky === 'storm') && <path className="fall" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity=".85" d={RAIN} />}
      {sky === 'snow' && <path className="fall slow" fill="#fff" d={SNOW} />}
      {sky === 'fog' && <path className="mist" fill="none" stroke="#fff" strokeWidth="17" strokeLinecap="round" opacity=".6" d="M-40 104H130M190 92H440M20 138H300M350 146H470M-50 170H90M150 176H420" />}
    </svg>
  )
})
