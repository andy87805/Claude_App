import { memo } from 'react'
import { repeat } from '@/art/shapes'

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

/** 貓騎車時往後退的風景：雲、兩層山、海、馬路 */
export const Scene = memo(function Scene() {
  return (
    <svg className="scene" viewBox="0 0 400 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <g className="clouds" fill="#fff">
        <path d="M70 62a13 13 0 0 1 3-26a19 19 0 0 1 35-5a14 14 0 0 1 9 31z" />
        <path d="M290 88a10 10 0 0 1 2-20a15 15 0 0 1 28-3a11 11 0 0 1 6 23z" />
      </g>
      <path className="hills far" fill="#8fd9b4" d={BACK} />
      <path className="hills" fill="#3dbb83" d={FRONT} />
      <rect y="172" width="400" height="22" fill="#2f8fe8" />
      <path className="waves" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" d={WAVES} />
      <rect y="194" width="400" height="26" fill="#4a5063" />
      <path className="road" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeDasharray="26 34" d="M0 207H840" />
    </svg>
  )
})
