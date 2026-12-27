import { type FormEvent, useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { WhereFields } from '@/components/WhereFields'
import { cutDays, dateProblem, overlaps } from '@/lib/redate'
import { dateText, dayCount, dayLabel } from '@/lib/text'
import type { Keep, TripPatch } from '@/lib/types'
import { flagsOf, zoneName } from '@/lib/zones'
import { useTripContext } from './context'

/** 旅程的名稱、日期、去哪裡。每個成員都能改，按「儲存」才送出 */
export function TripBasics() {
  const { view, dispatch, notify, connected } = useTripContext()
  const { trip } = view
  // 只記改過的格子，沒改的會跟著家人的修改更新
  const [edit, setEdit] = useState<TripPatch>({})
  const [picked, setPicked] = useState<Keep | null>(null)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const locked = !connected || busy

  const { name, startDate, endDate, tz } = { ...trip, ...edit }
  // 舊的旅程沒寫過去哪裡，先放國家的名稱
  const was = trip.place || zoneName(trip.tz)
  const place = edit.place ?? was
  const country = edit.country ?? flagsOf(trip).join(' ')
  const newDates = startDate !== trip.startDate || endDate !== trip.endDate
  const dirty = name.trim() !== trip.name || newDates || tz !== trip.tz || place.trim() !== was
  const wrongDates = dateProblem(startDate, endDate)
  const canStay = !wrongDates && overlaps(trip, startDate, endDate)
  const sameLength = dayCount(startDate, endDate) === dayCount(trip.startDate, trip.endDate)
  const keep: Keep = canStay ? (picked ?? (sameLength ? 'order' : 'dates')) : 'order'
  const sample = startDate > trip.startDate ? startDate : trip.startDate
  const cuts = newDates && !wrongDates ? cutDays(view, startDate, endDate, keep) : []

  const set = (patch: TripPatch) => {
    setEdit((old) => ({ ...old, ...patch }))
    setError('')
  }

  async function save() {
    const patch: TripPatch = {
      ...(name.trim() !== trip.name && { name: name.trim() }),
      ...(newDates && { startDate, endDate }),
      ...(tz !== trip.tz && { tz }),
      ...(place.trim() !== was && { place: place.trim() }),
      ...((tz !== trip.tz || place.trim() !== was) && { country }),
    }
    setBusy(true)
    const result = await dispatch({
      t: 'trip.update', patch, ...(newDates && { keep, was: { startDate: trip.startDate, endDate: trip.endDate } }),
    })
    setBusy(false)
    if (result !== 'saved') return
    setEdit({})
    setPicked(null)
    notify('旅程改好了')
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (locked || !dirty) return
    const wrong = !name.trim() ? '請輸入旅程名稱' : !place.trim() ? '請填去哪裡' : wrongDates
    setError(wrong)
    if (wrong) return
    if (cuts.length > 0) setAsking(true)
    else void save()
  }

  return (
    <form className="stack" aria-label="名稱和日期" onSubmit={submit}>
      <label className="field">
        <span>旅程名稱</span>
        <input value={name} maxLength={40} required disabled={locked} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <div className="row">
        <label className="field">
          <span>開始日期</span>
          <input type="date" value={startDate} required disabled={locked} onChange={(e) => {
            const start = e.target.value
            // 往後延到超過結束日期時，天數不變、整趟往後
            const late = start > endDate
            const end = new Date(Date.parse(start) + (Date.parse(trip.endDate) - Date.parse(trip.startDate)))
            set({ startDate: start, ...(late && { endDate: end.toISOString().slice(0, 10) }) })
          }} />
        </label>
        <label className="field">
          <span>結束日期</span>
          <input type="date" value={endDate} required disabled={locked} onChange={(e) => set({ endDate: e.target.value })} />
        </label>
      </div>
      {canStay && startDate !== trip.startDate && (
        <fieldset className="options">
          <legend>原本排好的地點</legend>
          <label>
            <input type="radio" name="keep" checked={keep === 'order'} disabled={locked} onChange={() => setPicked('order')} />
            <span>整趟一起移<small>第 1 天還是第 1 天，改成 {dateText(startDate)}</small></span>
          </label>
          <label>
            <input type="radio" name="keep" checked={keep === 'dates'} disabled={locked} onChange={() => setPicked('dates')} />
            <span>留在原本的日期<small>{dateText(sample)}的地點還是在那一天</small></span>
          </label>
        </fieldset>
      )}
      <WhereFields place={place} tz={tz} country={country} disabled={locked} onChange={set} />
      {error && <p className="note warn" role="alert">{error}</p>}
      <button className="btn dark" disabled={locked || !dirty}>{busy ? '儲存中…' : '儲存'}</button>

      {asking && (
        <ConfirmDialog title={`會拿掉 ${cuts.length} 天，確定要改嗎？`} action="改日期" onClose={() => setAsking(false)} onConfirm={save}>
          <ul className="cuts">
            {cuts.map((c) => (
              <li key={c.date}>
                <b>{dayLabel(c.date, c.index)}</b>
                {c.stops > 0 ? `${c.stops} 個行程移到新的${dayLabel(c.to.date, c.to.index)}` : '沒有排行程'}
              </li>
            ))}
          </ul>
          <p>拿掉的那天，標題、城市和出發時間也會不見，沒辦法一鍵復原。</p>
        </ConfirmDialog>
      )}
    </form>
  )
}
