import 'leaflet/dist/leaflet.css'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { askLocalNames, askMapsLink, placeStop } from '@/lib/api'
import { distanceKm, type Hit, needsLocal, norm, onlyPlace, plain, searchAround, searchLocal, searchPlaces, sureHit, unique } from '@/lib/geo'
import type { MapsPlace } from '@/lib/mapsLink'
import type { Spot } from '@/lib/places'
import { errorText } from '@/lib/text'
import { dayStops } from '@/lib/ops'
import type { At, Stop } from '@/lib/types'
import { spotOf, useNear } from '@/lib/useNear'
import { useLeaflet } from '@/lib/useLeaflet'
import { useTripContext } from './context'
import { LINK_WRONG, pastedLink } from './NameField'

/** 圖釘離選到的地點超過這麼遠（像素），就是自己拖的 */
const MOVED_PX = 12
/** 連結的大概位置附近這麼近就有同名的，兩邊對得起來，直接選它 */
const AGREE_KM = 0.3

type Props = {
  title: string
  name: string
  /** 貼 Google 地圖連結讀到的，直接用它的位置 */
  link?: MapsPlace | null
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
  onPick(at: At, placeId: string | null): Promise<string | void> | void
  /** 不選位置 */
  onSkip?(): void
  onClose(): void
}

const kmText = (km: number) => (km < 1 ? '不到 1 公里' : ` ${km < 10 ? km.toFixed(1) : Math.round(km)} 公里`)

/** 選地點：一打開就用名稱搜尋，挑一個，或拖動地圖讓圖釘對準 */
export function PlacePicker({ title, name, link = null, sticker, start, near, wide = false, from, action, onPick, onSkip, onClose }: Props) {
  const { view } = useTripContext()
  const box = useRef<HTMLDivElement>(null)
  const leaflet = useLeaflet(box, true)
  const ready = leaflet && leaflet !== 'failed' ? leaflet : null
  // 查詢等到一半地圖才載好，也要拿得到
  const shown = useRef(ready)
  shown.current = ready
  const [text, setText] = useState(name)
  const [hits, setHits] = useState<Hit[]>([])
  /** 搜尋的結果：找不到或查不到 */
  const [miss, setMiss] = useState('')
  const [problem, setProblem] = useState('')
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState(false)
  const [chosen, setChosen] = useState<Hit | null>(null)
  const [aimed, setAimed] = useState(false)
  /** 位置是從這個連結來的 */
  const [source, setSource] = useState<MapsPlace | null>(null)
  /** 找到之前就自己拖了地圖，不要再把它移走 */
  const moved = useRef(false)
  /** 地圖停在連結給的大概位置，還沒對準 */
  const [rough, setRough] = useState(false)
  /** 翻成當地的名稱才找到的，是哪個名稱；asking 是正在翻 */
  const [local, setLocal] = useState('')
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
      setRough(false)
      moved.current = true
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
    setRough(false)
    shown.current?.map.setView([hit.lat, hit.lon], 16, { animate: false })
  }

  function reset() {
    setSearching(true)
    setMiss('')
    setHits([])
    now.current = null
    setChosen(null)
    setAimed(false)
    setSource(null)
    setRough(false)
    setLocal('')
    moved.current = false
    return ++turn.current
  }

  /** 連結讀到的地點：位置準的直接選；只有大概位置的，先把地圖移過去，再用名稱在附近找 */
  async function locate(place: MapsPlace, called: string) {
    const { at } = place
    if (!at) return search(place.name)
    const mine = reset()
    setSource(place)
    if (place.exact) {
      const hit = { name: called, where: place.where, ...at, fame: 0 }
      setHits([hit])
      choose(hit)
      return setSearching(false)
    }
    first.current = { ...at, zoom: 15 }
    shown.current?.map.setView([at.lat, at.lon], 15, { animate: false })
    setAimed(true)
    setRough(true)
    const list = place.name ? await searchAround(place.name, view.trip.tz, at).catch(() => []) : []
    if (mine !== turn.current) return
    setHits(list)
    const agree = list.find((h) => norm(h.name) === norm(place.name) && distanceKm(h, at) < AGREE_KM)
    if (agree && !moved.current) choose(agree)
    setSearching(false)
  }

  async function open(pasted: string) {
    const mine = reset()
    const got = await askMapsLink(view.trip.id, pasted)
    if (mine !== turn.current) return
    if (got.ok) {
      setText(got.place.name)
      return locate(got.place, got.place.name || name)
    }
    setMiss(LINK_WRONG[got.why])
    setSearching(false)
  }

  async function search(q: string) {
    const mine = reset()
    try {
      let list = await searchPlaces(q, view.trip.tz, wide ? null : near, (part) => mine === turn.current && setHits(part))
      if (mine !== turn.current) return
      let sure = sureHit(list, q)
      if (needsLocal(list, q, view.trip.tz) && view.family) {
        setHits(list)
        setLocal('asking')
        const names = await askLocalNames(view.trip.id, plain(q))
        const found = await searchLocal(names, view.trip.tz, wide ? null : near).catch(() => ({ hits: [], by: '' }))
        if (mine !== turn.current) return
        // 等的時候已經自己選了，就不要換掉
        const free = !now.current && !moved.current
        setLocal(free ? found.by : '')
        if (free && found.hits.length) {
          list = found.hits
          sure = onlyPlace(list)
        }
      }
      setHits(list)
      if (sure && !now.current && !moved.current) choose(sure)
      if (list.length === 0) setMiss('找不到。換個寫法、貼 Google 地圖連結，或直接拖動地圖對準位置。')
    } catch {
      if (mine !== turn.current) return
      setMiss('現在查不到，等一下再試，或直接拖動地圖對準位置。')
    }
    setSearching(false)
  }
  const begin = useRef(() => void (link ? locate(link, name) : search(name)))
  useEffect(() => {
    begin.current()
    return () => void turn.current++
  }, [])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const pasted = pastedLink('', text)
    if (pasted) void open(pasted)
    else if (text.trim()) void search(text.trim())
  }

  async function save() {
    let at: At
    if (chosen) at = { lat: chosen.lat, lon: chosen.lon, pinned: Boolean(source) || !unique(hits, chosen) }
    else {
      const { lat, lng } = ready!.map.getCenter().wrap()
      at = { lat, lon: lng, pinned: true }
    }
    setBusy(true)
    setProblem('')
    const wrong = await onPick(at, source?.placeId ?? null)
    if (!wrong) return
    setProblem(wrong)
    setBusy(false)
  }

  const picked = chosen && local ? `用當地名稱「${local}」找到的，看一下對不對。不對就拖動地圖。` : chosen ? '地圖上的位置對嗎？不對就選別的，或拖動地圖。' : aimed && '圖釘尖端就是要存的位置。'
  const guess = rough && !searching && `這是連結給的大概位置，可能差幾公里。${hits.length ? '從上面選一個，或' : '請'}拖動地圖，讓圖釘對準。`
  const alert = problem || guess || (!picked && miss)
  return (
    <Sheet title={title} onClose={onClose}>
      <form className="add" onSubmit={submit}>
        <label className="field">
          <span>搜尋，或貼 Google 地圖連結</span>
          <input value={text} maxLength={2000} enterKeyHint="search" onChange={(e) => {
            const pasted = pastedLink(text, e.target.value)
            setText(e.target.value)
            if (pasted) void open(pasted)
          }} />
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
        {alert || (rough ? '正在附近找…' : picked) || (searching ? (local === 'asking' ? '用當地的名稱再找找看…' : '正在找…') : local ? `用當地名稱「${local}」找到這些，點一個看看對不對。` : '點一個，看看在地圖上對不對。')}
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
  const { view, dispatch, notify, refresh } = useTripContext()
  const others = dayStops(view, stop.dayId).filter((s) => s.id !== stop.id)
  const near = useNear(stop.dayId, others)
  const from = others.filter((s) => s.rank < stop.rank).map(spotOf).findLast(Boolean)
  async function save(at: At, placeId: string | null) {
    try {
      const saved = await placeStop(view.trip.id, stop, at, true)
      // 換了位置，原本的地點編號就不對了
      if (saved && placeId !== stop.placeId) void dispatch({ t: 'stop.update', id: stop.id, patch: { placeId } })
      if (saved) notify(`「${stop.name}」的位置標好了`)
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
