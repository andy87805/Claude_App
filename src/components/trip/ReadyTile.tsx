import Link from 'next/link'
import { useEffect, useId, useState } from 'react'
import { Sticker } from '@/components/Sticker'
import { daysUntil } from '@/lib/next'
import { packOf } from '@/lib/pack'
import { any, pushState, readPush } from '@/lib/push'
import { type Check, readiness } from '@/lib/ready'
import { useToday } from '@/lib/useToday'
import { useTripContext } from './context'
import { EditStop } from './EditStop'
import { StopPlacer } from './PlacePicker'
import { StayForm } from './StayForm'

const ICON: Record<Check['id'] | 'pack', string> = { place: 'pin', pay: 'ticket', sleep: 'hotel', empty: 'memo', pack: 'shopping' }
const ARROW = <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>

/** 出發前還缺什麼，點了直接去補。出發那天就不再顯示 */
export function ReadyTile({ onDay, onPack }: { onDay(dayId: string): void; onPack(): void }) {
  const { view, connected } = useTripContext()
  const title = useId()
  const wait = daysUntil(view.trip.startDate, useToday(view.trip.tz))
  const [open, setOpen] = useState<Check['id'] | null>(null)
  const [fix, setFix] = useState<{ what: Check['id']; id: string } | null>(null)
  if (wait <= 0) return null

  const checks = readiness(view)
  const left = view.members.some((m) => m.id === view.me) ? packOf(view, view.me).filter((p) => !p.done).length : 0
  const count = checks.length + (left ? 1 : 0)
  const stop = fix && view.stops.find((s) => s.id === fix.id && !s.deleted)
  const close = () => setFix(null)
  return (
    <section className="tile ready" aria-labelledby={title}>
      <header className="tile-head">
        <h2 id={title}>出發前檢查<small>還有 {wait} 天出發</small></h2>
        {count > 0 && <span className="pill">還有 {count} 項</span>}
      </header>
      {count === 0 && <p className="all-set"><Sticker id="airport" size={52} />都準備好了，放心出發吧！</p>}
      {count > 0 && (
        <ul>
          {checks.map((c) => (
            <li key={c.id}>
              <button type="button" className="check" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
                <Sticker id={ICON[c.id]} size={36} /><span>{c.text}</span>{ARROW}
              </button>
              {open === c.id && (
                <div className="fixes">
                  {c.id === 'place' && <p className="note">標好位置，才有天氣和路線。</p>}
                  {c.items.map((i) => (
                    <button type="button" key={i.id} className="btn" disabled={c.id === 'place' && !connected} aria-label={`${i.label}，${{ place: '標位置', pay: '改付款', sleep: '加住宿', empty: '排行程' }[c.id]}`}
                      onClick={() => (c.id === 'empty' ? onDay(i.id) : setFix({ what: c.id, id: i.id }))}>{i.label}</button>
                  ))}
                </div>
              )}
            </li>
          ))}
          {left > 0 && <li><button type="button" className="check go" onClick={onPack}><Sticker id={ICON.pack} size={36} /><span>我的行李還有 {left} 樣沒裝</span>{ARROW}</button></li>}
        </ul>
      )}
      <PushHint />
      {fix?.what === 'place' && stop && <StopPlacer key={stop.id} stop={stop} onClose={close} />}
      {fix?.what === 'pay' && stop && <EditStop key={stop.id} id={stop.id} onClose={close} />}
      {fix?.what === 'sleep' && <StayForm dayId={fix.id} onClose={close} />}
    </section>
  )
}

/** 這支手機一種通知都沒開時，提一下在哪裡開 */
function PushHint() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const state = pushState()
    if (state === 'install') setShow(true)
    else if (state === 'ready') void readPush().then((on) => setShow(!any(on)), () => {})
  }, [])
  return show && <p className="note">想在前一晚收到明天的行程？<Link href="/settings">打開手機通知</Link></p>
}
