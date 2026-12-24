'use client'

import Link from 'next/link'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { FlipBoard } from '@/components/FlipBoard'
import { dayTitle, news as shortNews } from '@/lib/board'
import { describe } from '@/lib/describe'
import { resendDrafts } from '@/lib/drafts'
import { calm } from '@/lib/motion'
import { localDate } from '@/lib/next'
import { dayStops } from '@/lib/ops'
import { packBoard, packOf } from '@/lib/pack'
import { rankAt } from '@/lib/rank'
import { schedule } from '@/lib/schedule'
import { guessSticker } from '@/lib/stickers'
import { dateText, toTime } from '@/lib/text'
import type { Member, Trip } from '@/lib/types'
import { useAvatars } from '@/lib/useAvatars'
import { useNews } from '@/lib/useNews'
import { useTrip } from '@/lib/useTrip'
import { useTurn } from '@/lib/useTurn'
import { useWeather } from '@/lib/useWeather'
import { AddField } from './AddField'
import { TripContext, type TripContextValue } from './context'
import { DayHeader } from './DayHeader'
import { DayTabs } from './DayTabs'
import { HeroTile } from './HeroTile'
import { PackPage } from './PackPage'
import { PassportTile } from './PassportTile'
import { RecentChanges } from './RecentChanges'
import { RouteTile } from './RouteTile'
import { StatusBanner } from './StatusBanner'
import { StopList } from './StopList'
import { TripSettings } from './TripSettings'
import { useBadge } from './useBadge'
import { WeatherTile } from './WeatherTile'
import { WhoTile } from './WhoTile'

const NOBODY: Member[] = []

/** 旅程期間打開時，先看今天 */
function today({ startDate, endDate, tz }: Trip): string {
  const date = localDate(tz)
  return date >= startDate && date <= endDate ? date : startDate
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
  const { view, dispatch, notify, editable, savedAt, status } = context
  // 每次讀到新的行程，就把之前沒送成的字補送出去
  const latest = useRef(view)
  latest.current = view
  useEffect(() => {
    if (editable && savedAt) void resendDrafts({ tripId: latest.current.trip.id, view: latest.current, dispatch, notify })
  }, [editable, savedAt, dispatch, notify])
  const [settings, setSettings] = useState(false)
  const [recovery, setRecovery] = useState<string | null>(null)
  const [editDay, setEditDay] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const dayPanel = useId()
  const [picked, setPicked] = useState<string | null>(null)
  const day = view.days.find((d) => d.id === picked) ?? view.days.find((d) => d.date === today(view.trip)) ?? view.days[0]!
  const dayIndex = view.days.indexOf(day)
  const title = dayTitle(day, dayIndex)
  const stops = dayStops(view, day.id)
  const timed = schedule(day, stops, view.legs)

  const add = (name: string) =>
    dispatch({
      t: 'stop.add',
      stop: {
        id: crypto.randomUUID(), dayId: day.id, rank: rankAt(stops, stops.length), name,
        placeId: null, stayMin: 60, fixedMin: null, sticker: guessSticker(name), note: '',
      },
    })

  const weather = useWeather(view)
  const news = useNews(view, status === 'live')
  const badge = useBadge(news, day.id)
  const listTile = useTurn<HTMLElement>(day.id, 160)
  // 看板先顯示家人改了什麼，選日期後改回說明那一天
  const [readId, setReadId] = useState<string | null>(null)
  const headline = news && news.change.id !== readId ? news.change : null
  const [packing, setPacking] = useState(false)
  const turnTo = (pack: boolean) => {
    setPacking(pack)
    setReadId(news?.change.id ?? null)
    if (pack !== packing) scrollTo(0, 0)
  }
  const chooseDay = (id: string) => {
    setPicked(id)
    turnTo(false)
  }

  /** 從路線卡或護照打開一站，並捲到它 */
  const pick = (id: string, dayId = day.id) => {
    flushSync(() => {
      if (dayId !== day.id) chooseDay(dayId)
      setOpenId(id)
    })
    const card = document.querySelector<HTMLElement>(`[data-stop="${id}"]`)
    card?.querySelector('button[aria-expanded]')?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' })
    card?.querySelector<HTMLElement>('button[aria-expanded]')?.focus({ preventScroll: true })
  }

  return (
    <main className={packing ? 'grid packing' : 'grid'}>
      <header className="head">
        <Link className="round" href="/" aria-label="回到旅程列表"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg></Link>
        <h1>{view.trip.name}</h1>
        <StatusBanner />
      </header>
      {packing
        ? <FlipBoard title="打包行李" message={packBoard(packOf(view, view.me))} spoken="" />
        : <FlipBoard title={day.title || day.city || view.trip.name}
            message={headline ? shortNews(headline, view) : `第${dayIndex + 1}天 ${toTime(day.startMin)}出發`}
            spoken={headline ? describe(headline, view) : ''} />}
      {packing ? <PackPage rainy={weather.rainy} /> : (
        <>
          <HeroTile day={day} timed={timed} sky={weather.info[day.id]!.day?.sky ?? 'sun'} />
          <WeatherTile info={weather.info[day.id]!} />
          <WhoTile />
          {timed.length > 0 && <RouteTile day={day} timed={timed} onPick={pick} />}
          <section className="tile stack list" ref={listTile}>
            <header className="list-head">
              <div>
                <h2>{title}</h2>
                <p>{dateText(day.date)}</p>
              </div>
              <button type="button" className="btn" aria-expanded={editDay} aria-controls={dayPanel} onClick={() => setEditDay(!editDay)}>當天設定</button>
            </header>
            {editDay && <DayHeader key={`head ${day.id}`} id={dayPanel} day={day} />}
            <StopList key={`list ${day.id}`} day={day} stops={stops} timed={timed} openId={openId} onOpen={setOpenId} badge={badge} />
            <AddField label="加一個地點" placeholder="例如：安平古堡" onAdd={add} disabled={!editable} />
          </section>
          <PassportTile onPick={(stop) => pick(stop.id, stop.dayId)} />
          <RecentChanges />
          {settings ? <TripSettings recovery={recovery} onRecovery={setRecovery} /> : <button type="button" className="btn setup" onClick={() => setSettings(true)}>旅程設定</button>}
        </>
      )}
      <DayTabs days={view.days} current={packing ? null : day.id} onSelect={chooseDay} onPack={() => turnTo(true)} />
    </main>
  )
}
