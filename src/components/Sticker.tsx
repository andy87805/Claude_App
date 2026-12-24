import { memo } from 'react'
import type { Shape } from '@/art/shapes'
import { ART } from '@/art/stickers'

export const Shapes = ({ shapes }: { shapes: Shape[] }) => shapes.map((p, i) => <path key={i} d={p.d} fill={p.fill} className={p.plain ? 'plain' : undefined} />)

/** 影子、白邊、本體疊三層 */
export const Cutout = ({ shapes }: { shapes: Shape[] }) => (
  <svg viewBox="-8 -8 116 118">
    <g className="sh"><Shapes shapes={shapes} /></g>
    <g className="bk"><Shapes shapes={shapes} /></g>
    <g><Shapes shapes={shapes} /></g>
  </svg>
)

type Props = { id: string; size?: number; className?: string }

/** 貼紙。名稱會寫在旁邊，所以圖本身不念出來 */
export const Sticker = memo(function Sticker({ id, size, className = '' }: Props) {
  return (
    <span className={`stk ${className}`} style={size ? { width: size, height: size } : undefined} aria-hidden="true">
      <Cutout shapes={ART[id] ?? ART.pin!} />
    </span>
  )
})
