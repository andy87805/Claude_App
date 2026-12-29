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
import { boardTime, localDate, phoneDate } from '@/lib/next'
import { dayStops } from '@/lib/ops'
import { overviewBoard } from '@/lib/overview'
import { packBoard, packOf } from '@/lib/pack'
import { schedule } from '@/lib/schedule'
import { dateText } from '@/lib/text'
import type { Member, Trip } from '@/lib/types'
import { useFaces } from '@/lib/useFaces'
import { useNews } from '@/lib/useNews'
import { useTrip } from '@/lib/useTrip'
import { useTurn } from '@/lib/useTurn'
import { useWeather } from '@/lib/useWeather'
import { useNear } from '@/lib/useNear'
import { BookingTile } from './BookingTile'
import { TripContext, type TripContextValue } from './context'
import { DayHeader } from './DayHeader'
import { DayTabs } from './DayTabs'
import { ExtrasTile } from './ExtrasTile'
import { HeroTile } from './HeroTile'
import { MoneyTile } from './MoneyTile'
import { PackPage } from './PackPage'
import { PackTile } from './PackTile'
import { Backdrop, Landmarks } from './Backdrop'
import { PassportTile } from './PassportTile'
import { RecapTile } from './RecapTile'
import { RecentChanges } from './RecentChanges'
import { RouteTile } from './RouteTile'
import { StatusBanner } from './StatusBanner'
import { StayTile } from './StayTile'
import { ReadTile } from './ReadSheet'
import { ReadyTile } from './ReadyTile'
import { StopForm } from './StopForm'
import { StopList } from './StopList'
import { TopBar } from './TopBar'
import { TripDays } from './TripDays'
import { TripSettings } from './TripSettings'
import { useBadge } from './useBadge'
import { WeatherTile } from './WeatherTile'
import { WhoTile } from './WhoTile'
import { WishTile } from './WishTile'

/** pack 是「旅程」裡面的一頁 */
type Page = 'all' | 'day' | 'pack'

const NOBODY: Member[] = []

/** 讀不到這趟旅程：家人可能還沒輸入密碼，客人可能被移除，或旅程已經刪除 */
function Gone({ onSignedIn }: { onSignedIn(): void }) {
  const [family, setFamily] = useState<Family | null | undefined>(undefined)
  useEffect(() => void loadFamily().then(setFamily, () => setFamily(null)), [])
  if (family === undefined) return <main className="page"><p className="note" role="status">讀取中…</p></main>
  return (
    <main className="page">
      <h1>{family?.me ? '這趟旅程已經刪除' : '現在看不到這趟旅程'}</h1>
      {family?.me ? <p>30 天內，可以在首頁最下面的「最近刪除」救回來。</p> : (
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

/** 旅程期間的今天；還沒出發或已經回來就沒有 */
function today({ startDate, endDate, tz }: Trip): string | null {
  const date = localDate(tz)
  return date >= startDate && date <= endDate ? date : null
}

export function TripScreen({ tripId }: { tripId: string }) {
  // 登入後從頭讀一次
  const [visit, setVisit] = useState(0)
  return <Visit key={visit} tripId={tripId} onSignedIn={() => setVisit(visit + 1)} />
}

function Visit({ tripId, onSignedIn }: { tripId: string; onSignedIn(): void }) {
  const trip = useTrip(tripId)
  const { view } = trip
  const people = useMemo(() => (view ? [...view.members, ...(view.away ?? []), ...(view.others ?? [])] : NOBODY), [view])
  const faces = useFaces(people)
  const connected = trip.status === 'live' || trip.status === 'loading'
  const context = useMemo<TripContextValue | null>(() => {
    const avatars = Object.fromEntries(people.flatMap((m) => (faces[m.face] ? [[m.id, faces[m.face]!]] : [])))
    const unsent = new Set(trip.waiting.flatMap((op) => (op.t === 'stop.add' ? [op.stop.id] : 'id' in op ? [op.id] : [])))
    return view && { ...trip, view, connected, unsent, avatars }
  }, [trip, view, connected, people, faces])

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
  const { view, dispatch, notify, savedAt, status } = context
  // 每次讀到新的行程，就把之前沒送成的字補送出去
  const latest = useRef(view)
  latest.current = view
  useEffect(() => {
    if (savedAt) void resendDrafts({ tripId: latest.current.trip.id, view: latest.current, dispatch, notify })
  }, [savedAt, dispatch, notify])
  const [settings, setSettings] = useState(false)
  const [editDay, setEditDay] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const dayPanel = useId()
  const [picked, setPicked] = useState<string | null>(null)
  const day = view.days.find((d) => d.id === picked) ?? view.days.find((d) => d.date === today(view.trip)) ?? view.days[0]!
  const dayIndex = view.days.indexOf(day)
  const title = dayTitle(day, dayIndex)
  const stops = dayStops(view, day.id)
  const timed = schedule(day, stops, view.legs, view.members.length)

  const [adding, setAdding] = useState(false)
  const near = useNear(day.id, stops) ?? null

  const weather = useWeather(view)
  const news = useNews(view, status === 'live')
  const badge = useBadge(news, day.id)
  const listTile = useTurn<HTMLElement>(day.id, 160)
  // 看板先顯示家人改了什麼，選日期後改回說明那一天
  const [readId, setReadId] = useState<string | null>(null)
  const headline = news && news.change.id !== readId ? news.change : null
  // 旅程期間打開先看今天，其他時候先看「旅程」
  const [page, setPage] = useState<Page>(() => (today(view.trip) ? 'day' : 'all'))
  const turnTo = (next: Page) => {
    setPage(next)
    setReadId(news?.change.id ?? null)
    if (next !== page) scrollTo(0, 0)
  }
  const chooseDay = (id: string) => {
    setPicked(id)
    turnTo('day')
  }

  /** 加到別天時，切過去看 */
  const showDay = (id: string) => {
    if (id !== day.id) chooseDay(id)
  }

  // 看過的照片存在手機裡，沒有網路時也看得到
  const photos = view.stops.flatMap((s) => (s.deleted || !s.photo ? [] : [s.photo.src])).join('\n')
  useEffect(() => {
    if (!photos || !('serviceWorker' in navigator)) return
    void navigator.serviceWorker.getRegistration().then((r) => r?.active?.postMessage({ photos: photos.split('\n') }))
  }, [photos])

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
      <TopBar trip={view.trip} past={view.trip.endDate < phoneDate()} onBack={page === 'pack' ? () => turnTo('all') : undefined} />
      <main className={page === 'pack' ? 'grid packing' : page === 'all' ? 'grid whole' : 'grid'}>
        <div className="head">
          <StatusBanner />
          <WhoTile />
          <Landmarks tz={view.trip.tz} />
        </div>
        {page === 'pack'
          ? <FlipBoard title="打包行李" message={view.members.some((m) => m.id === view.me) ? packBoard(packOf(view, view.me)) : '看看大家的行李'} spoken="" />
          : <FlipBoard title={page === 'all' ? '旅程總覽' : day.title || day.city || view.trip.name}
              message={headline ? shortNews(headline, view) : page === 'all' ? overviewBoard(view) : `第${dayIndex + 1}天${boardTime(timed, view.me)}`}
              spoken={headline ? describe(headline, view) : ''} />}
        {page === 'pack' && <PackPage rainy={weather.rainy} />}
        {page === 'all' && (
          <>
            <RecapTile />
            <ReadyTile onDay={chooseDay} onPack={() => turnTo('pack')} />
            <MoneyTile />
            <WishTile />
            <PackTile onOpen={() => turnTo('pack')} />
            <ReadTile />
            <TripDays onPick={chooseDay} />
            <ExtrasTile />
          </>
        )}
        {page === 'day' && (
          <>
            <HeroTile day={day} timed={timed} sky={weather.info[day.id]!.day?.sky ?? 'sun'} />
            <WeatherTile key={`sky ${day.id}`} day={day} info={weather.info[day.id]!} />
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
              <button type="button" className="btn main" onClick={() => setAdding(true)}>新增行程</button>
              {adding && <StopForm dayId={day.id} onClose={() => setAdding(false)} onAdded={showDay} />}
            </section>
            <StayTile key={`stay ${day.id}`} day={day} openId={openId} onOpen={setOpenId} onAdded={showDay} />
            {timed.some((t) => t.number !== null) && <RouteTile day={day} timed={timed} near={near} />}
            <BookingTile />
            <PassportTile onPick={(stop) => pick(stop.id, stop.dayId)} />
          </>
        )}
        {page !== 'pack' && (
          <>
            <RecentChanges />
            <TripSettings open={settings} onToggle={setSettings} />
          </>
        )}
        <DayTabs days={view.days} current={page === 'day' ? day.id : page === 'pack' ? 'inside' : 'all'} onSelect={chooseDay} onAll={() => turnTo('all')} />
      </main>
    </Backdrop>
  )
}
