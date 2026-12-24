/** 一塊顏色。plain 表示不描黑框（貼在別塊上面的細節） */
export type Shape = { d: string; fill: string; plain?: boolean }

export const INK = '#14161d'
export const ORANGE = '#ff6a2b'
export const YELLOW = '#ffc93a'
export const BLUE = '#2f8fe8'
export const SKY = '#8fd0ff'
export const PINK = '#ff8fb3'
export const GREEN = '#3dbb83'
export const RED = '#e8452f'
export const CREAM = '#fff1d6'
export const WHITE = '#fff'

/** 圓角長方形 */
export const rect = (x: number, y: number, w: number, h: number, r = 0): string =>
  r
    ? `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`
    : `M${x} ${y}h${w}v${h}h${-w}z`

/** 圓形；給第四個數字就是橢圓 */
export const oval = (x: number, y: number, r: number, s = r): string => `M${x - r} ${y}a${r} ${s} 0 1 0 ${2 * r} 0a${r} ${s} 0 1 0 ${-2 * r} 0z`

/** 中式屋頂，c 是中心，y 是屋簷 */
export const roof = (c: number, y: number, w: number, h: number): string =>
  `M${c - w / 2} ${y - 4}Q${c - w / 3.2} ${y - h * 0.25} ${c - w / 4.5} ${y - h}H${c + w / 4.5}Q${c + w / 3.2} ${y - h * 0.25} ${c + w / 2} ${y - 4}L${c + w / 2 - 5} ${y + 3}H${c - w / 2 + 5}z`

/** 上面是半圓的門窗 */
export const arch = (x: number, y: number, w: number, h: number): string => `M${x} ${y + h}v${-(h - w / 2)}a${w / 2} ${w / 2} 0 0 1 ${w} 0v${h - w / 2}z`

export const repeat = (n: number, f: (i: number) => string): string => Array.from({ length: n }, (_, i) => f(i)).join('')

/** 一般的色塊、不描邊的細節、只有線條 */
export const s = (fill: string, d: string): Shape => ({ fill, d })
export const flat = (fill: string, d: string): Shape => ({ fill, d, plain: true })
export const line = (d: string): Shape => ({ fill: 'none', d })
