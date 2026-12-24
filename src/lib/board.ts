import type { Change, Day, Snapshot } from './types'

/** 看板的格數：放得下就用最少的格數，字最大 */
export const TITLE_CELLS = [7, 10] as const
export const NEWS_CELLS = 13

const segmenter = new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' })
const split = (text: string) => [...segmenter.segment(text)].map((s) => s.segment)

/** 把字分到格子裡。表情符號算一格；太長時最後一格是「…」 */
export function cells(text: string, min: number, max: number): string[] {
  const letters = split(text)
  if (letters.length > max) return [...letters.slice(0, max - 1), '…']
  return [...letters, ...Array<string>(Math.max(0, min - letters.length)).fill(' ')]
}

export const dayTitle = (day: Pick<Day, 'title' | 'city'>, index: number): string =>
  day.title || [`第 ${index + 1} 天`, day.city].filter(Boolean).join(' ')

/** 家人改了什麼，寫成看板放得下的短句。完整的說明見 describe.ts */
export function news({ op, memberName: who, label, sameDay, undoOf }: Change, { days }: Snapshot): string {
  const dayNo = (id: string) => `第${days.findIndex((d) => d.id === id) + 1}天`
  if (undoOf) return `${who}復原了修改`

  switch (op.t) {
    case 'stop.add':
      return `${who}加了${label}`
    case 'stop.move': {
      const full = `${who}把${label}移到${dayNo(op.dayId)}`
      return sameDay || split(full).length > NEWS_CELLS ? `${who}移動${label}` : full
    }
    case 'stop.remove':
      return `${who}刪了${label}`
    case 'stop.restore':
      return `${who}救回${label}`
    case 'stop.update':
      return op.patch.stamped ? `${who}蓋章${label}` : `${who}改了${label}`
    case 'day.update':
      return `${who}改了${dayNo(op.id)}`
    case 'leg.set':
      return `${who}改了路上時間`
  }
}
