import { useEffect, useState } from 'react'
import { flyTo, play } from '@/lib/motion'
import { type News, stopOf } from '@/lib/useNews'

export type Badge = { stopId: string; memberId: string; name: string }

const BADGE = 38
const FACE = 62

/**
 * 家人改了某一站：他的大頭貼從「誰在線上」飛過去，貼在那張卡上。
 * 卡片不在畫面上或在別天時直接貼好，不捲動畫面。又有新的修改時，前一次飛行立刻結束。
 */
export function useBadge(news: News | null, dayId: string): Badge | null {
  const [badge, setBadge] = useState<Badge | null>(null)
  useEffect(() => setBadge(null), [dayId])

  useEffect(() => {
    if (!news) return
    const { memberId, memberName, op } = news.change
    const stopId = stopOf(op)
    const next = stopId ? { stopId, memberId, name: memberName } : null
    const card = stopId ? document.querySelector<HTMLElement>(`[data-stop="${stopId}"] .card`) : null
    const goal = card && landing(card)
    const face = document.querySelector(`[data-member="${memberId}"] .avatar`)
    if (!next || !goal || !face || news.again) return setBadge(next)

    setBadge(null)
    const node = document.createElement('div')
    node.append(face.cloneNode(true))
    const start = face.getBoundingClientRect()
    const visible = start.bottom > 0 && start.top < innerHeight
    const from = visible ? start : new DOMRect(innerWidth / 2 - FACE / 2, -FACE, FACE, FACE)
    const cancel = flyTo(node, from, goal, {
      size: FACE, ms: 820, up: 120, spin: 360, pop: 0.9, end: BADGE / FACE,
      onLand: () => {
        setBadge(next)
        play(card, [{ transform: 'none' }, { transform: 'scale(.95) rotate(-1.2deg)' }, { transform: 'scale(1.03) rotate(.5deg)' }, { transform: 'none' }], { duration: 460 })
      },
    })
    return cancel
  }, [news])

  return badge
}

/** 大頭貼要貼的位置；卡片不在畫面上時為 null。卡片可能正在滑動或放大，所以用版面上的位置算 */
function landing(card: HTMLElement): DOMRect | null {
  const list = card.closest<HTMLElement>('.stops')!
  let { left, top } = list.getBoundingClientRect()
  for (let el: HTMLElement | null = card; el && el !== list; el = el.offsetParent as HTMLElement | null) {
    left += el.offsetLeft
    top += el.offsetTop
  }
  return top >= 0 && top + BADGE < innerHeight ? new DOMRect(left - 9, top - 13, BADGE, BADGE) : null
}
