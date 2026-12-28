import { KINDS, slotFor } from './kinds'
import { dayStops } from './ops'
import { rankAt } from './rank'
import { plain, type ReadPlan } from './reading'
import { guessSticker } from './stickers'
import type { Op, Snapshot, Stop } from './types'
import { wishesLeft } from './wishes'

/** to 是哪一天的編號，或放進想去清單 */
export type Pick = { item: ReadPlan; to: string }
export const WISH = 'wish'

/** 只用來決定排在誰前面，不會填進行程的時間 */
const ABOUT = { 早上: 540, 中午: 720, 下午: 840, 晚上: 1080, '': null }
const about = (p: ReadPlan) => p.start ?? ABOUT[p.part]

/** 一次加入很多個。同一天的照資料上的順序，有時間的插在比它晚的前面 */
export function planOps(view: Snapshot, picks: Pick[]): Extract<Op, { t: 'stop.add' | 'wish.add' }>[] {
  /** 每一天目前的順序；fixedMin 放大概的時間，剛加的也算進去 */
  const lists = new Map<string, Stop[]>()
  const last = new Map<string, string>()
  return picks.map(({ item, to }, i) => {
    const id = crypto.randomUUID()
    if (to === WISH) return { t: 'wish.add', id, name: item.name }
    const list = lists.get(to) ?? dayStops(view, to)
    const after = list.findIndex((s) => s.id === last.get(to))
    const min = about(item)
    // 沒寫時間的接在前一個後面；第一個就沒寫的，排在下一個有寫的前面
    const slot = min === null && after >= 0 ? after + 1 : slotFor(list, min ?? picks.slice(i).filter((p) => p.to === to).map((p) => about(p.item)).find((m) => m !== null) ?? null)
    const wish = item.kind === 'place' ? wishesLeft(view).find((w) => plain(w.name) === plain(item.name)) : undefined
    const stop = {
      id, dayId: to, rank: rankAt(list, slot), name: item.name, placeId: null, kind: item.kind, fixedMin: item.start,
      stayMin: item.kind === 'place' ? 60 : item.kind === 'ride' && item.start !== null && item.end !== null ? (item.end - item.start + 1440) % 1440 : 0,
      sticker: KINDS.find((k) => k.id === item.kind)!.sticker ?? guessSticker(item.name),
      note: [item.part, item.note].filter(Boolean).join('\n'),
    }
    lists.set(to, list.toSpliced(slot, 0, { ...stop, fixedMin: min, deleted: false }))
    last.set(to, id)
    return { t: 'stop.add', stop, ...(wish && { wish: wish.id, ...(wish.lat !== null && wish.lon !== null && { at: { lat: wish.lat, lon: wish.lon, pinned: wish.pinned } }) }) }
  })
}
