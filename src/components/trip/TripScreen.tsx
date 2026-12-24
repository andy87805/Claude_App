'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Avatar } from '@/components/Avatar'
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
import { StopList } from './StopList'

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

  if (!context) {
    return <main className="page"><p className="note" role="status">讀取中…</p></main>
  }
  return (
    <TripContext value={context}>
      <Loaded context={context} />
    </TripContext>
  )
}

function Loaded({ context }: { context: TripContextValue }) {
  const { view, dispatch, editable, avatars } = context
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
      <ul className="faces">
        {view.members.map((m) => (
          <li key={m.id}><Avatar memberId={m.id} name={m.name} src={avatars[m.id]} /><span>{m.name}</span></li>
        ))}
      </ul>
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
    </main>
  )
}
