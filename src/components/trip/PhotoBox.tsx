import { type FormEvent, useEffect, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { askPage } from '@/lib/api'
import { kindOf } from '@/lib/kinds'
import { findPhotos, type Found } from '@/lib/photos'
import type { Photo, Stop } from '@/lib/types'
import { useTripContext } from './context'

/** 給 findPhotos 的條件。飯店用當地名稱找比較準 */
export const photoQuery = (stop: Pick<Stop, 'name' | 'kind' | 'stay' | 'sticker' | 'lat' | 'lon'>, tz: string) => ({
  name: stop.stay?.alt || stop.name, tz, hotel: kindOf(stop) === 'stay' || stop.sticker === 'hotel',
  at: stop.lat != null && stop.lon != null ? { lat: stop.lat, lon: stop.lon } : null,
})

/** 小照片，像拍立得一樣有白邊。沒有照片或載不到，就用貼紙 */
export function Snap({ stop, size }: { stop: Stop; size: number }) {
  const [broken, setBroken] = useState<string | null>(null)
  const { photo } = stop
  if (!photo || broken === photo.src) return <Sticker id={stop.sticker} size={size} />
  return <span className="snap" style={{ width: size, height: size }}><img src={photo.src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(photo.src)} /></span>
}

/** 大照片和出處，以及加照片、換照片 */
export function PhotoBox({ stop }: { stop: Stop }) {
  const { dispatch, editable } = useTripContext()
  const [picking, setPicking] = useState(false)
  const [broken, setBroken] = useState<string | null>(null)
  const { photo } = stop
  const put = (next: Photo | null) => dispatch({ t: 'stop.update', id: stop.id, patch: { photo: next } })
  return (
    <>
      {photo && (
        <figure className="photo">
          {broken === photo.src ? <p className="note">照片現在載不到。</p> : <img src={photo.src} alt={`${stop.name}的照片`} referrerPolicy="no-referrer" onError={() => setBroken(photo.src)} />}
          <figcaption><a href={photo.page} target="_blank" rel="noopener noreferrer">照片：{photo.by}</a></figcaption>
        </figure>
      )}
      <div className="row">
        <button type="button" className="btn" disabled={!editable} onClick={() => setPicking(true)}>{photo ? '換照片' : '加照片'}</button>
        {photo && <button type="button" className="btn" disabled={!editable} onClick={() => put(null)}>拿掉照片</button>}
      </div>
      {picking && <PhotoPicker stop={stop} onClose={() => setPicking(false)} onPick={({ src, page, by }) => {
        void put({ src, page, by })
        setPicking(false)
      }} />}
    </>
  )
}

const WHY = {
  denied: '這支手機不在這趟旅程裡。',
  bad: '這不像網址。請貼 https 開頭的網址。',
  maps: 'Google 地圖的網址抓不到照片。請貼訂房網頁或官網的網址。',
  none: '這個網頁裡找不到照片，換一個網頁試試。',
  failed: '這個網站不讓別人讀，換一個網頁試試。',
}

function PhotoPicker({ stop, onPick, onClose }: { stop: Stop; onPick(photo: Photo): void; onClose(): void }) {
  const { view } = useTripContext()
  const [found, setFound] = useState<Found[] | null>(null)
  const [say, setSay] = useState('正在找…')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [query] = useState(() => photoQuery(stop, view.trip.tz))
  useEffect(() => {
    let on = true
    findPhotos(query).then(
      (list) => on && (setFound(list), setSay(list.length ? '點一張放上去。' : '找不到照片。可以在下面貼網址。')),
      () => on && setSay('現在找不到，等一下再試，或在下面貼網址。'),
    )
    return () => {
      on = false
    }
  }, [query])

  async function read(e: FormEvent) {
    e.preventDefault()
    if (!url.trim()) return
    setBusy(true)
    setSay('正在讀網頁…')
    const answer = await askPage(view.trip.id, url)
    setBusy(false)
    if (!answer.ok) return setSay(WHY[answer.why])
    setFound((old) => [...answer.photos, ...(old ?? []).filter((f) => !answer.photos.some((p) => p.src === f.src))])
    setSay('點一張放上去。')
  }

  return (
    <Sheet title={`「${stop.name}」的照片`} onClose={onClose}>
      <p className="note" role="status">{say}</p>
      {found && found.length > 0 && (
        <ul className="finds" aria-label="找到的照片">
          {found.map((f) => <li key={f.src}><button type="button" onClick={() => onPick(f)}><img src={f.src} alt="" referrerPolicy="no-referrer" onError={() => setFound((old) => old!.filter((o) => o.src !== f.src))} /><span>{f.name}</span></button></li>)}
        </ul>
      )}
      <form className="add" onSubmit={read}>
        <label className="field">
          <span>貼網頁的網址</span>
          <input value={url} inputMode="url" autoCapitalize="none" placeholder="訂房網頁或官網" onChange={(e) => setUrl(e.target.value)} />
        </label>
        <button className="btn dark" disabled={busy || !url.trim()}>讀照片</button>
      </form>
    </Sheet>
  )
}
