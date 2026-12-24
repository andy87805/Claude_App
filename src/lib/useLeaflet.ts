import type { Map as LeafletMap } from 'leaflet'
import { type RefObject, useEffect, useState } from 'react'

export type Leaflet = { L: typeof import('leaflet'); map: LeafletMap }

/** 換地圖服務時只要改這裡。規定要標出處，也不能預先下載：https://operations.osmfoundation.org/policies/tiles/ */
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const CREDIT = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'

/** 在 box 裡放一張地圖。lively 才能拖動和縮放；離線時載不到程式，回傳 'failed' */
export function useLeaflet(box: RefObject<HTMLElement | null>, lively: boolean): Leaflet | 'failed' | null {
  const [ready, setReady] = useState<Leaflet | 'failed' | null>(null)
  const [visit, setVisit] = useState(0)

  useEffect(() => {
    let map: LeafletMap | null = null
    let on = true
    import('leaflet').then(({ default: L }) => {
      if (!on) return
      map = L.map(box.current!, {
        zoomControl: false, dragging: lively, touchZoom: lively, doubleClickZoom: lively, scrollWheelZoom: lively, boxZoom: false, keyboard: lively,
        minZoom: 3, zoomSnap: 0.5, center: [23.7, 121], zoom: 7,
      })
      map.attributionControl.setPrefix(false)
      L.tileLayer(TILES, { maxZoom: 19, attribution: CREDIT }).addTo(map)
      if (lively) L.control.zoom({ position: 'topright', zoomInTitle: '放大', zoomOutTitle: '縮小' }).addTo(map)
      setReady({ L, map })
    }, () => on && setReady('failed'))
    const size = new ResizeObserver(() => map?.invalidateSize({ animate: false }))
    size.observe(box.current!)
    return () => {
      on = false
      size.disconnect()
      map?.remove()
      setReady(null)
    }
  }, [box, lively, visit])

  // 離線時打開的，連上網路後再載一次
  useEffect(() => {
    if (ready !== 'failed') return
    const retry = () => setVisit((n) => n + 1)
    addEventListener('online', retry)
    return () => removeEventListener('online', retry)
  }, [ready])

  return ready
}
