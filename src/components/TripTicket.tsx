import Link from 'next/link'
import { type FormEvent, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Flags } from './Flags'
import type { TripSummary } from '@/lib/api'
import { isComposingKey } from '@/lib/ime'
import { daysUntil } from '@/lib/next'
import { dayCount, errorText, rangeText } from '@/lib/text'

export type When = 'now' | 'next' | 'past'
export const whenOf = (t: TripSummary, today: string): When => (t.endDate < today ? 'past' : t.startDate <= today ? 'now' : 'next')

type Props = {
  trip: TripSummary
  today: string
  /** 最近的一趟，比較大張 */
  first?: boolean
  /** 改名稱；沒給就不能改（例如離線）。id 用來避免重送時改兩次 */
  onRename?(name: string, id: string): Promise<void>
}

/** 一趟旅程是一張車票，票根寫還有幾天。整張都能點，鉛筆可以直接改名稱 */
export function TripTicket({ trip, today, first = false, onRename }: Props) {
  const [editing, setEditing] = useState(false)
  const pencil = useRef<HTMLButtonElement>(null)
  const when = whenOf(trip, today)
  const [before, number, after] =
    when === 'now' ? ['第', dayCount(trip.startDate, today), '天'] : when === 'next' ? ['還有', daysUntil(trip.startDate, today), '天'] : ['玩了', dayCount(trip.startDate, trip.endDate), '天']
  const close = () => {
    // 先等畫面換回鉛筆，才找得到它
    flushSync(() => setEditing(false))
    pencil.current?.focus()
  }
  return (
    <div className={first ? 'ticket first' : 'ticket'} data-when={when}>
      <div className="ticket-main">
        {first && <small>{when === 'now' ? '正在玩' : '下一趟'}</small>}
        {editing && onRename ? <Rename name={trip.name} onRename={onRename} onClose={close} /> : (
          <>
            <div className="ticket-name">
              <Flags trip={trip} />
              <Link href={`/trip?id=${trip.id}`}>{trip.name}</Link>
              {onRename && (
                <button type="button" ref={pencil} aria-label={`改「${trip.name}」的名稱`} onClick={() => setEditing(true)}>
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19zM13.500 6.500l4 4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
              )}
            </div>
            <span>{rangeText(trip.startDate, trip.endDate)}</span>
          </>
        )}
      </div>
      <span className="stub"><small>{before}</small><b>{number}</b><small>{after}</small></span>
    </div>
  )
}

function Rename({ name, onRename, onClose }: { name: string; onRename(name: string, id: string): Promise<void>; onClose(): void }) {
  const [text, setText] = useState(name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // 沒收到回應再按一次時，用同一個編號，伺服器才知道是同一次修改
  const sent = useRef({ name: '', id: '' })

  async function submit(e: FormEvent) {
    e.preventDefault()
    const next = text.trim()
    if (!next || busy) return
    if (next === name) return onClose()
    if (sent.current.name !== next) sent.current = { name: next, id: crypto.randomUUID() }
    setBusy(true)
    setError('')
    try {
      await onRename(next, sent.current.id)
      onClose()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  return (
    <form className="rename" onSubmit={submit} onKeyDown={(e) => {
      if (isComposingKey(e)) {
        if (e.key === 'Enter') e.preventDefault()
      } else if (e.key === 'Escape') onClose()
    }}>
      <input aria-label="旅程名稱" value={text} maxLength={40} required autoFocus enterKeyHint="done" readOnly={busy}
        onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} />
      {error && <p role="alert">{error}</p>}
      <div>
        <button className="btn dark" disabled={busy || !text.trim()}>儲存</button>
        <button type="button" className="btn" disabled={busy} onClick={onClose}>取消</button>
      </div>
    </form>
  )
}
