import { kindOf } from './kinds'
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
export function news({ op, memberName: who, label, sameDay, undoOf }: Change, { days, stops }: Snapshot): string {
  /** 改日期後，那一天可能已經不在 */
  const dayNo = (id: string) => {
    const index = days.findIndex((d) => d.id === id)
    return index < 0 ? null : `第${index + 1}天`
  }
  if (undoOf) return `${who}復原了修改`

  switch (op.t) {
    case 'stop.add':
      return `${who}加了${label}`
    case 'stop.move': {
      const day = dayNo(op.dayId)
      const full = `${who}把${label}移到${day}`
      return sameDay || !day || split(full).length > NEWS_CELLS ? `${who}移動${label}` : full
    }
    case 'stop.remove':
      return `${who}刪了${label}`
    case 'stop.restore':
      return `${who}救回${label}`
    case 'stop.update':
      return op.patch.stamped ? `${who}${stops.some((s) => s.id === op.id && kindOf(s) === 'todo') ? '做完' : '蓋章'}${label}` : `${who}改了${label}`
    case 'day.update':
      return `${who}改了${dayNo(op.id) ?? '行程'}`
    case 'trip.update': {
      const { name, tz, place, startDate } = op.patch
      const [only, more] = [name && '旅程名稱', startDate && '日期', place ? '目的地' : tz && '時區'].filter(Boolean)
      return `${who}改了${more ? '旅程設定' : only}`
    }
    case 'leg.set':
      return `${who}改了路上時間`
  }
}
