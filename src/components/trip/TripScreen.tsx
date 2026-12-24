'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { resendDrafts } from '@/lib/drafts'
import { dayUrls } from '@/lib/gmaps'
import { dayStops } from '@/lib/ops'
import { rankAt } from '@/lib/rank'
import { guessSticker } from '@/lib/stickers'
import type { Member, Trip } from '@/lib/types'
import { useAvatars } from '@/lib/useAvatars'
import { useTrip } from '@/lib/useTrip'
import { AddStop } from './AddStop'
import { TripContext, type TripContextValue } from './context'
import { DayHeader } from './DayHeader'
import { DayTabs } from './DayTabs'
import { OnlineBar } from './OnlineBar'
import { RecentChanges } from './RecentChanges'
import { StatusBanner } from './StatusBanner'
import { StopList } from './StopList'
import { TripSettings } from './TripSettings'

const NOBODY: Member[] = []

/** 旅程期間打開時，先看今天 */
function today({ startDate, endDate, tz }: Trip): string {
  const now = new Intl.DateTimeFormat('sv-SE', { timeZone: tz }).format(new Date())
  return now >= startDate && now <= endDate ? now : startDate
}

export function TripScreen({ tripId }: { tripId: string }) {
  const trip = useTrip(tripId)
  const { view } = trip
  const avatars = useAvatars(tripId, view?.members ?? NOBODY)
  const editable = trip.status === 'live' || trip.status === 'loading'
  const context = useMemo<TripContextValue | null>(() => view && { ...trip, view, editable, avatars }, [trip, view, editable, avatars])

  const gone = trip.status === 'gone'
  useEffect(() => {
    if (gone) for (const kind of ['avatars', 'invite']) localStorage.removeItem(`${kind}:${tripId}`)
  }, [gone, tripId])

  if (gone) {
    return (
      <main className="page">
        <h1>你已經不在這趟旅程</h1>
        <p>旅程可能已經刪除，或建立旅程的人把你移出名單。</p>
        <p>如果你換了手機，或清掉過瀏覽器資料，再點一次家人傳的邀請連結，選自己的名字就能回來。建立旅程的人還要輸入救援碼。</p>
        <Link className="btn main" href="/">看我的旅程</Link>
      </main>
    )
  }
  if (!context) {
    if (trip.status === 'loading') return <main className="page"><p className="note" role="status">讀取中…</p></main>
    return (
      <main className="page">
        <h1>行程暫時打不開</h1>
        <p role="status">{trip.status === 'offline' ? '目前離線，這支手機也還沒存過這趟行程。連上網路後會自動打開。' : '現在連不上，會自動再試。'}</p>
        <button type="button" className="btn main" onClick={trip.refresh}>再試一次</button>
      </main>
    )
  }
  return (
    <TripContext value={context}>
      <Loaded context={context} />
    </TripContext>
  )
}

function Loaded({ context }: { context: TripContextValue }) {
  const { view, dispatch, notify, editable, savedAt } = context
  // 每次讀到新的行程，就把之前沒送成的字補送出去
  const latest = useRef(view)
  latest.current = view
  useEffect(() => {
    if (editable && savedAt) void resendDrafts({ tripId: latest.current.trip.id, view: latest.current, dispatch, notify })
  }, [editable, savedAt, dispatch, notify])
  const [settings, setSettings] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const day = view.days.find((d) => d.id === picked) ?? view.days.find((d) => d.date === today(view.trip)) ?? view.days[0]!
  const stops = dayStops(view, day.id)
  const routes = dayUrls(stops, day.mode)

  const add = (name: string) =>
    dispatch({
      t: 'stop.add',
      stop: {
        id: crypto.randomUUID(), dayId: day.id, rank: rankAt(stops, stops.length), name,
        placeId: null, stayMin: 60, fixedMin: null, sticker: guessSticker(name), note: '',
      },
    })

  return (
    <main className="page">
      <Link className="back" href="/">回到旅程列表</Link>
      <h1>{view.trip.name}</h1>
      <StatusBanner />
      <OnlineBar />
      <DayTabs days={view.days} current={day.id} onSelect={setPicked} />
      <DayHeader key={day.id} day={day} />
      <section className="tile stack">
        <h2>行程</h2>
        <StopList key={day.id} day={day} stops={stops} />
        <AddStop onAdd={add} disabled={!editable} />
      </section>
      {routes.length > 0 && (
        <div className="row">
          {routes.map((url, i) => (
            <a key={url} className="btn dark" href={url} target="_blank" rel="noopener noreferrer">
              用 Google 地圖看整天路線{routes.length > 1 && `（${i + 1}/${routes.length}）`}
            </a>
          ))}
        </div>
      )}
      {day.mode === 'transit' && stops.length > 1 && (
        <p className="note">大眾運輸要一段一段查，請按每一段的「導航」。</p>
      )}
      <RecentChanges />
      {settings ? <TripSettings /> : <button type="button" className="btn outline" onClick={() => setSettings(true)}>旅程設定</button>}
    </main>
  )
}
