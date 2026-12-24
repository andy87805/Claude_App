import 'leaflet/dist/leaflet.css'
import type { LatLngTuple, Map as LeafletMap } from 'leaflet'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Sticker } from '@/components/Sticker'
import { calm, play } from '@/lib/motion'
import type { Spot } from '@/lib/places'
import { type Leaflet, useLeaflet } from '@/lib/useLeaflet'

export type Pin = { id: string; name: string; sticker: string; number: number; lat: number; lon: number; url: string }

const DRIVE_MS = 3000
const PIN = 54

type Props = { pins: Pin[]; near: Spot | null; lively?: boolean }

/** 按著圖釘拖地圖，不算點它。moved 沒寫在型別裡 */
const dragged = (map: LeafletMap) => (map.dragging as unknown as { moved(): boolean }).moved()

/** 當天的地點在地圖上的實際位置，依順序用虛線連起來，點一下用 Google 地圖打開。不能拖的那張會有小車開一趟 */
export function DayMap({ pins, near, lively = false }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const leaflet = useLeaflet(box, lively)
  // 地圖自己管每個圖釘的位置，裡面的貼紙由 React 畫
  const holders = useRef(new Map<string, HTMLElement>())
  const holder = (id: string) => {
    if (!holders.current.has(id)) holders.current.set(id, document.createElement('div'))
    return holders.current.get(id)!
  }
  const key = JSON.stringify(pins.map((p) => [p.id, p.lat, p.lon]))
  const ready = leaflet && leaflet !== 'failed' ? leaflet : null

  useEffect(() => {
    if (!ready) return
    const { L, map } = ready
    const at = pins.map((p): LatLngTuple => [p.lat, p.lon])
    const layer = L.layerGroup().addTo(map)
    // 圖釘畫在位置上方，所以上面多留一點
    const fit = () => {
      if (at.length > 0) map.fitBounds(L.latLngBounds(at), { paddingTopLeft: [40, 62], paddingBottomRight: [40, 34], maxZoom: 16, animate: false })
      else if (near) map.setView([near.lat, near.lon], 11, { animate: false })
    }
    fit()
    L.polyline(at, { color: '#fff', weight: 8, opacity: 0.9, interactive: false }).addTo(layer)
    L.polyline(at, { color: '#14161d', weight: 4, dashArray: '2 9', interactive: false }).addTo(layer)
    pins.forEach((p, i) => {
      L.marker(at[i]!, { icon: L.divIcon({ html: holder(p.id), className: 'spot', iconSize: [PIN, PIN], iconAnchor: [PIN / 2, PIN - 4] }), interactive: false, keyboard: false }).addTo(layer)
    })
    if (lively) return () => void layer.remove()
    const size = new ResizeObserver(fit)
    size.observe(box.current!)
    const stop = drive(ready, at, (i) => holder(pins[i]!.id).querySelector('.stk'))
    return () => {
      size.disconnect()
      stop()
      layer.remove()
    }
    // key 包含會影響位置和順序的資料
  }, [ready, key, near, lively])

  return (
    <>
      <div className="map" ref={box} role="group" aria-label="地圖" />
      {leaflet === 'failed' && <p className="note">連上網路後會顯示地圖。</p>}
      {ready && pins.map((p) => createPortal(
        <a href={p.url} target="_blank" rel="noopener noreferrer" draggable={false} aria-label={`第 ${p.number} 站 ${p.name}，用 Google 地圖打開`}
          onClick={(e) => e.detail > 0 && dragged(ready.map) && e.preventDefault()}>
          <Sticker id={p.sticker} /><b>{p.number}</b>{lively && <span>{p.name}</span>}
        </a>, holder(p.id), p.id))}
    </>
  )
}

/** 小車照順序開一趟，經過時貼紙跳一下，到終點後開走 */
function drive({ L, map }: Leaflet, at: LatLngTuple[], sticker: (index: number) => Element | null): () => void {
  if (calm() || at.length < 2) return () => {}
  const icon = document.createElement('i')
  icon.className = 'car'
  const art = document.querySelector('#car-art')
  if (art) icon.append(...[...art.children].map((c) => c.cloneNode(true)))
  const car = L.marker(at[0]!, { icon: L.divIcon({ html: icon, className: '', iconSize: [40, 40] }), interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(map)
  const points = at.map((p) => map.project(p))
  // 每一站在整條路上的什麼地方（0 到 1）
  const ends = points.map((p, i) => (i ? p.distanceTo(points[i - 1]!) : 0))
  ends.forEach((_, i) => i && (ends[i]! += ends[i - 1]!))
  const total = ends.at(-1) || 1
  const start = performance.now()
  let passed = 0
  let frame = requestAnimationFrame(function go(now) {
    const t = Math.min(1, Math.max(0, now - start) / DRIVE_MS)
    const gone = total * (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2)
    const next = Math.max(1, ends.findIndex((e) => e >= gone))
    const [a, b] = [points[next - 1]!, points[next]!]
    const part = (gone - ends[next - 1]!) / (ends[next]! - ends[next - 1]! || 1)
    car.setLatLng(map.unproject(a.add(b.subtract(a).multiplyBy(part))))
    // 往左開時翻面，車子才不會四輪朝天
    const angle = Math.atan2(b.y - a.y, b.x - a.x)
    const left = Math.abs(angle) > Math.PI / 2
    icon.style.transform = left ? `scaleX(-1) rotate(${Math.PI - angle}rad)` : `rotate(${angle}rad)`
    while (passed < ends.length && gone >= ends[passed]! - 1) {
      const el = sticker(passed++)
      if (el) play(el, [{ transform: 'none' }, { transform: 'translateY(-14px) rotate(-8deg) scale(1.15)' }, { transform: 'none' }], { duration: 460, easing: 'ease-out' })
    }
    if (t < 1) frame = requestAnimationFrame(go)
    else car.remove()
  })
  return () => {
    cancelAnimationFrame(frame)
    car.remove()
  }
}
