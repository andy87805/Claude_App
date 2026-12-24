import 'leaflet/dist/leaflet.css'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { placeStop } from '@/lib/api'
import { type Hit, searchPlaces } from '@/lib/geo'
import type { Spot } from '@/lib/places'
import { errorText } from '@/lib/text'
import type { Stop } from '@/lib/types'
import { useLeaflet } from '@/lib/useLeaflet'
import { useTripContext } from './context'

/** 自己標位置：搜尋後挑一個，或拖動地圖讓圖釘對準 */
export function PlacePicker({ stop, near, onClose }: { stop: Stop; near: Spot | null; onClose(): void }) {
  const { view, notify, refresh } = useTripContext()
  const box = useRef<HTMLDivElement>(null)
  const leaflet = useLeaflet(box, true)
  const ready = leaflet && leaflet !== 'failed' ? leaflet : null
  const [text, setText] = useState(stop.name)
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const first = useRef(stop.lat != null && stop.lon != null ? { lat: stop.lat, lon: stop.lon, zoom: 16 } : near && { ...near, zoom: 13 })

  useEffect(() => {
    if (ready && first.current) ready.map.setView([first.current.lat, first.current.lon], first.current.zoom, { animate: false })
  }, [ready])

  async function search(e: FormEvent) {
    e.preventDefault()
    if (!text.trim() || busy) return
    setBusy(true)
    setMessage('')
    try {
      const list = await searchPlaces(text.trim(), view.trip.tz, near)
      setHits(list)
      if (list.length === 0) setMessage('找不到。換個寫法，或直接拖動地圖。')
    } catch {
      setMessage('現在查不到，等一下再試，或直接拖動地圖。')
    }
    setBusy(false)
  }

  async function save() {
    const { lat, lng } = ready!.map.getCenter().wrap()
    setBusy(true)
    try {
      if (await placeStop(view.trip.id, stop, { lat, lon: lng }, true)) notify(`「${stop.name}」的位置標好了`)
      else notify('這個地點剛被家人改過，請再標一次')
      refresh()
      onClose()
    } catch (e) {
      setMessage(errorText(e))
      setBusy(false)
    }
  }

  return (
    <Sheet title={`「${stop.name}」在哪裡？`} onClose={onClose}>
      <form className="add" onSubmit={search}>
        <label className="field">
          <span>搜尋地點或地址</span>
          <input value={text} maxLength={80} enterKeyHint="search" onChange={(e) => setText(e.target.value)} />
        </label>
        <button className="btn dark" disabled={busy || !text.trim()}>搜尋</button>
      </form>
      {hits && hits.length > 0 && (
        <ul className="hits" aria-label="搜尋結果">
          {hits.map((h) => (
            <li key={`${h.lat},${h.lon}`}>
              <button type="button" onClick={() => {
                ready?.map.setView([h.lat, h.lon], 17, { animate: false })
                setHits(null)
              }}><b>{h.name}</b><small>{h.where}</small></button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className={message ? 'note warn' : 'sr'}>{message}</p>
      <div className="map-box aim">
        <div className="map" ref={box} role="group" aria-label="地圖，拖動讓圖釘對準位置" />
        <Sticker id={stop.sticker} size={58} />
      </div>
      <button type="button" className="btn main" disabled={!ready || busy} onClick={save}>放在這裡</button>
    </Sheet>
  )
}
