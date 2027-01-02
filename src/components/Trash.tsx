'use client'
import { useEffect, useState } from 'react'
import { api, explain } from '@/lib/client'
import { dayOfMonth } from '@/lib/dates'
import { repeatLabel, timeRange, type CalEvent } from '@/lib/events'
import { usePaint } from './prefs'

/** 30 天內刪掉的行程 */
export function Trash({ onRestore }: { onRestore: (e: CalEvent) => Promise<void> }) {
  const fill = usePaint()
  const [list, setList] = useState<CalEvent[] | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { api.deleted().then(setList).catch((e) => setError(explain(e))) }, [])
  const restore = async (e: CalEvent) => {
    setBusy(e.id)
    setError('')
    try {
      await onRestore(e)
      setList((l) => l!.filter((x) => x.id !== e.id))
    } catch (x) { setError(explain(x)) }
    setBusy('')
  }
  return (
    <>
      <p>刪掉的行程會留 30 天。</p>
      {error && <p className="error" role="alert">{error}</p>}
      {list?.length === 0 && <p className="note">沒有刪掉的行程。</p>}
      <div className="items day">
        {list?.map((e) => (
          <div key={e.id} className="item tone" style={fill(e.category)}>
            <span className="name">{e.title}<small>{e.start_date.slice(0, 4)}年{Number(e.start_date.slice(5, 7))}月{dayOfMonth(e.start_date)}日・{timeRange(e).join('–')}{e.repeat && `・${repeatLabel(e)}`}</small></span>
            <button type="button" disabled={!!busy} onClick={() => restore(e)}>{busy === e.id ? '請稍候' : '救回'}</button>
          </div>
        ))}
      </div>
    </>
  )
}
