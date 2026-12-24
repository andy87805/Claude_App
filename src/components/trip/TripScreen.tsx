'use client'

import Link from 'next/link'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { FlipBoard } from '@/components/FlipBoard'
import { SignIn } from '@/components/SignIn'
import type { Family } from '@/lib/api'
import { dayTitle, news as shortNews } from '@/lib/board'
import { describe } from '@/lib/describe'
import { resendDrafts } from '@/lib/drafts'
import { loadFamily } from '@/lib/home'
import { calm } from '@/lib/motion'
import { localDate } from '@/lib/next'
import { dayStops } from '@/lib/ops'
import { packBoard, packOf } from '@/lib/pack'
import { rankAt } from '@/lib/rank'
import { schedule } from '@/lib/schedule'
import { guessSticker } from '@/lib/stickers'
import { dateText, toTime } from '@/lib/text'
import type { At, Member, Trip } from '@/lib/types'
import { useFaces } from '@/lib/useFaces'
import { useNews } from '@/lib/useNews'
import { useTrip } from '@/lib/useTrip'
import { useTurn } from '@/lib/useTurn'
import { useWeather } from '@/lib/useWeather'
import { spotOf, useNear } from '@/lib/useNear'
import { AddField } from './AddField'
import { TripContext, type TripContextValue } from './context'
import { DayHeader } from './DayHeader'
import { DayTabs } from './DayTabs'
import { HeroTile } from './HeroTile'
import { PackPage } from './PackPage'
import { Backdrop, Landmarks } from './Backdrop'
import { PassportTile } from './PassportTile'
import { PlacePicker } from './PlacePicker'
import { RecentChanges } from './RecentChanges'
import { RouteTile } from './RouteTile'
import { StatusBanner } from './StatusBanner'
import { StopList } from './StopList'
import { TripSettings } from './TripSettings'
import { useBadge } from './useBadge'
import { WeatherTile } from './WeatherTile'
import { WhoTile } from './WhoTile'

const NOBODY: Member[] = []

/** 讀不到這趟旅程：家人可能還沒輸入密碼，客人可能被移除，或旅程已經刪除 */
function Gone({ onSignedIn }: { onSignedIn(): void }) {
  const [family, setFamily] = useState<Family | null | undefined>(undefined)
  useEffect(() => void loadFamily().then(setFamily, () => setFamily(null)), [])
  if (family === undefined) return <main className="page"><p className="note" role="status">讀取中…</p></main>
  return (
    <main className="page">
      <h1>{family?.me ? '這趟旅程已經刪除' : '現在看不到這趟旅程'}</h1>
      {!family?.me && (
        <>
          <SignIn people={family?.people} onDone={onSignedIn} />
          <section className="tile">
            <h2>朋友</h2>
            <p>請再點一次家人給你的連結。如果還是看不到，可能是連結換新了，或旅程已經刪除。</p>
          </section>
        </>
      )}
      <Link className="btn main" href="/">看我的旅程</Link>
    </main>
  )
}

/** 旅程期間打開時，先看今天 */
function today({ startDate, endDate, tz }: Trip): string {
  const date = localDate(tz)
  return date >= startDate && date <= endDate ? date : startDate
}

export function TripScreen({ tripId }: { tripId: string }) {
  // 登入後從頭讀一次
  const [visit, setVisit] = useState(0)
  return <Visit key={visit} tripId={tripId} onSignedIn={() => setVisit(visit + 1)} />
}

function Visit({ tripId, onSignedIn }: { tripId: string; onSignedIn(): void }) {
  const trip = useTrip(tripId)
  const { view } = trip
  const people = useMemo(() => (view ? [...view.members, ...(view.away ?? [])] : NOBODY), [view])
  const faces = useFaces(people)
  const editable = trip.status === 'live' || trip.status === 'loading'
  const context = useMemo<TripContextValue | null>(() => {
    const avatars = Object.fromEntries(people.flatMap((m) => (faces[m.face] ? [[m.id, faces[m.face]!]] : [])))
    return view && { ...trip, view, editable, avatars }
  }, [trip, view, editable, people, faces])

  // 直接打開某一趟也算「有打開」，一個月重新計算
  useEffect(() => void loadFamily().catch(() => {}), [])

  if (trip.status === 'gone') return <Gone onSignedIn={onSignedIn} />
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
  const [editDay, setEditDay] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const dayPanel = useId()
  const [picked, setPicked] = useState<string | null>(null)
  const day = view.days.find((d) => d.id === picked) ?? view.days.find((d) => d.date === today(view.trip)) ?? view.days[0]!
  const dayIndex = view.days.indexOf(day)
  const title = dayTitle(day, dayIndex)
  const stops = dayStops(view, day.id)
  const timed = schedule(day, stops, view.legs)

  const add = (name: string, at?: At) =>
    dispatch({
      t: 'stop.add', at,
      stop: {
        id: crypto.randomUUID(), dayId: day.id, rank: rankAt(stops, stops.length), name,
        placeId: null, stayMin: 60, fixedMin: null, sticker: guessSticker(name), note: '',
      },
    })

  // 加地點時先選好是哪一個，才不會標到同名的地方
  const [adding, setAdding] = useState<{ name: string; done(added: boolean): void } | null>(null)
  const finish = (at?: At) => {
    add(adding!.name, at)
    adding!.done(true)
    setAdding(null)
  }
  const cancel = () => {
    adding?.done(false)
    setAdding(null)
  }
  const before = stops.map(spotOf).findLast(Boolean) ?? null
  const near = useNear(day.id, stops) ?? null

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
    <Backdrop tz={view.trip.tz}>
      <main className={packing ? 'grid packing' : 'grid'}>
        <header className="head">
          <Link className="round" href="/" aria-label="回到旅程列表"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg></Link>
          <h1>{view.trip.name}</h1>
          <StatusBanner />
          <WhoTile />
          <Landmarks tz={view.trip.tz} />
        </header>
        {packing
          ? <FlipBoard title="打包行李" message={view.members.some((m) => m.id === view.me) ? packBoard(packOf(view, view.me)) : '看看大家的行李'} spoken="" />
          : <FlipBoard title={day.title || day.city || view.trip.name}
              message={headline ? shortNews(headline, view) : `第${dayIndex + 1}天 ${toTime(day.startMin)}出發`}
              spoken={headline ? describe(headline, view) : ''} />}
        {packing ? <PackPage rainy={weather.rainy} /> : (
          <>
            <HeroTile day={day} timed={timed} sky={weather.info[day.id]!.day?.sky ?? 'sun'} />
            <WeatherTile info={weather.info[day.id]!} />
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
              <AddField label="加一個地點" placeholder="例如：安平古堡" onAdd={(name) => new Promise((done) => setAdding({ name, done }))} disabled={!editable} />
              {adding && (
                <PlacePicker title={`要加哪一個「${adding.name}」？`} name={adding.name} sticker={guessSticker(adding.name)} near={near} from={before} action="加入行程"
                  onPick={(at) => finish(at)} onSkip={() => finish()} onClose={cancel} />
              )}
            </section>
            {timed.length > 0 && <RouteTile day={day} timed={timed} near={near} />}
            <PassportTile onPick={(stop) => pick(stop.id, stop.dayId)} />
            <RecentChanges />
            <TripSettings open={settings} onToggle={setSettings} />
          </>
        )}
        <DayTabs days={view.days} current={packing ? null : day.id} onSelect={chooseDay} onPack={() => turnTo(true)} />
      </main>
    </Backdrop>
  )
}
