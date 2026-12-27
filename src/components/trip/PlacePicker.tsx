import 'leaflet/dist/leaflet.css'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { placeStop } from '@/lib/api'
import { distanceKm, type Hit, searchPlaces, unique } from '@/lib/geo'
import type { Spot } from '@/lib/places'
import { errorText } from '@/lib/text'
import { dayStops } from '@/lib/ops'
import type { At, Stop } from '@/lib/types'
import { spotOf, useNear } from '@/lib/useNear'
import { useLeaflet } from '@/lib/useLeaflet'
import { useTripContext } from './context'

/** 圖釘離選到的地點超過這麼遠（像素），就是自己拖的 */
const MOVED_PX = 12

type Props = {
  title: string
  name: string
  sticker: string
  /** 目前的位置 */
  start?: Pick<Spot, 'lat' | 'lon'> | null
  /** 在哪裡附近找 */
  near: Spot | null
  /** 不知道在旅程的哪一段：near 只用來擺地圖，搜尋整個國家 */
  wide?: boolean
  /** 前一站，用來寫每個結果離它多遠 */
  from?: Spot | null
  action: string
  /** 存起來。失敗時回傳要說的話 */
  onPick(at: At): Promise<string | void> | void
  /** 不選位置 */
  onSkip?(): void
  onClose(): void
}

const kmText = (km: number) => (km < 1 ? '不到 1 公里' : ` ${km < 10 ? km.toFixed(1) : Math.round(km)} 公里`)

/** 選地點：一打開就用名稱搜尋，挑一個，或拖動地圖讓圖釘對準 */
export function PlacePicker({ title, name, sticker, start, near, wide = false, from, action, onPick, onSkip, onClose }: Props) {
  const { view } = useTripContext()
  const box = useRef<HTMLDivElement>(null)
  const leaflet = useLeaflet(box, true)
  const ready = leaflet && leaflet !== 'failed' ? leaflet : null
  const [text, setText] = useState(name)
  const [hits, setHits] = useState<Hit[]>([])
  /** 搜尋的結果：找不到或查不到 */
  const [miss, setMiss] = useState('')
  const [problem, setProblem] = useState('')
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState(false)
  const [chosen, setChosen] = useState<Hit | null>(null)
  const [aimed, setAimed] = useState(false)
  const now = useRef(chosen)
  now.current = chosen
  const first = useRef(start ? { ...start, zoom: 16 } : near && { ...near, zoom: 12 })
  // 只認最後一次搜尋的結果
  const turn = useRef(0)

  useEffect(() => {
    if (!ready) return
    const { map } = ready
    const at = now.current ? { ...now.current, zoom: 16 } : first.current
    if (at) map.setView([at.lat, at.lon], at.zoom, { animate: false })
    const byHand = () => {
      setChosen(null)
      setAimed(true)
    }
    map.on('dragstart', byHand)
    map.on('moveend', () => {
      const hit = now.current
      if (hit && map.latLngToContainerPoint([hit.lat, hit.lon]).distanceTo(map.getSize().divideBy(2)) > MOVED_PX) byHand()
    })
  }, [ready])

  function choose(hit: Hit) {
    now.current = hit
    setChosen(hit)
    ready?.map.setView([hit.lat, hit.lon], 16, { animate: false })
  }

  async function search(q: string) {
    const mine = ++turn.current
    setSearching(true)
    setMiss('')
    setHits([])
    setChosen(null)
    setAimed(false)
    try {
      const list = await searchPlaces(q, view.trip.tz, wide ? null : near, (part) => mine === turn.current && setHits(part))
      if (mine !== turn.current) return
      setHits(list)
      if (list.length === 0) setMiss('找不到。換個寫法，或直接拖動地圖對準位置。')
    } catch {
      if (mine !== turn.current) return
      setMiss('現在查不到，等一下再試，或直接拖動地圖對準位置。')
    }
    setSearching(false)
  }
  const begin = useRef(() => void search(name))
  useEffect(() => {
    begin.current()
    return () => void turn.current++
  }, [])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (text.trim()) void search(text.trim())
  }

  async function save() {
    let at: At
    if (chosen) at = { lat: chosen.lat, lon: chosen.lon, pinned: !unique(hits, chosen) }
    else {
      const { lat, lng } = ready!.map.getCenter().wrap()
      at = { lat, lon: lng, pinned: true }
    }
    setBusy(true)
    setProblem('')
    const wrong = await onPick(at)
    if (!wrong) return
    setProblem(wrong)
    setBusy(false)
  }

  const picked = chosen ? '地圖上的位置對嗎？不對就選別的，或拖動地圖。' : aimed && '圖釘尖端就是要存的位置。'
  const alert = problem || (!picked && miss)
  return (
    <Sheet title={title} onClose={onClose}>
      <form className="add" onSubmit={submit}>
        <label className="field">
          <span>搜尋地點或地址</span>
          <input value={text} maxLength={80} enterKeyHint="search" onChange={(e) => setText(e.target.value)} />
        </label>
        <button className="btn dark" disabled={!text.trim()}>搜尋</button>
      </form>
      {hits.length > 0 && (
        <ul className="hits" aria-label="搜尋結果">
          {hits.map((h) => (
            <li key={`${h.lat},${h.lon}`}>
              <button type="button" aria-pressed={h === chosen} onClick={() => choose(h)}>
                <b>{h.name}</b>
                <small>{h.where}{from && `，離${from.name}${kmText(distanceKm(from, h))}`}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className={alert ? 'note warn' : 'note'}>
        {alert || picked || (searching ? '正在找…' : '點一個，看看在地圖上對不對。')}
      </p>
      <div className="map-box aim">
        <div className="map" ref={box} role="group" aria-label="地圖，拖動讓圖釘對準位置" />
        {(chosen || aimed || start) && <Sticker id={sticker} size={58} />}
      </div>
      <div className="row">
        {onSkip && <button type="button" className="btn" disabled={busy} onClick={onSkip}>只加名稱</button>}
        <button type="button" className="btn main" disabled={busy || !(chosen || (aimed && ready))} onClick={save}>{action}</button>
      </div>
    </Sheet>
  )
}

/** 替已經在行程裡的地點標位置 */
export function StopPlacer({ stop, onClose }: { stop: Stop; onClose(): void }) {
  const { view, notify, refresh } = useTripContext()
  const others = dayStops(view, stop.dayId).filter((s) => s.id !== stop.id)
  const near = useNear(stop.dayId, others)
  const from = others.filter((s) => s.rank < stop.rank).map(spotOf).findLast(Boolean)
  async function save(at: At) {
    try {
      if (await placeStop(view.trip.id, stop, at, true)) notify(`「${stop.name}」的位置標好了`)
      else notify('這個地點剛被家人改過，請再標一次')
      refresh()
      onClose()
    } catch (e) {
      return errorText(e)
    }
  }
  if (near === undefined) return null
  return (
    <PlacePicker title={`「${stop.name}」在哪裡？`} name={stop.stay?.alt || stop.name} sticker={stop.sticker} near={near} from={from}
      start={stop.lat != null && stop.lon != null ? { lat: stop.lat, lon: stop.lon } : null} action="放在這裡" onPick={save} onClose={onClose} />
  )
}
