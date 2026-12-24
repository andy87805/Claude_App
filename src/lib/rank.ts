import { generateKeyBetween } from 'fractional-indexing'
import type { Stop } from './types'

/** 兩支手機同時插在同一處時鍵不能相同，所以取中點後再隨機往左右縮 */
export function rankBetween(a: string | null, b: string | null): string {
  let lo = a
  let hi = b
  let k = generateKeyBetween(lo, hi)
  for (let i = 0; i < 8; i++) {
    if (Math.random() < 0.5) lo = k
    else hi = k
    k = generateKeyBetween(lo, hi)
  }
  return k
}

/** stops：已排序、不含被移動的那一站。前後鍵相同時，會排到同鍵的最後面 */
export function rankAt(stops: Stop[], index: number): string {
  const lo = stops[index - 1]?.rank ?? null
  const hi = stops.slice(index).find((s) => lo === null || s.rank > lo)?.rank ?? null
  return rankBetween(lo, hi)
}
