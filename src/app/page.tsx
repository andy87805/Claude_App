'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { CatRider } from '@/components/Cat'
import { PasteInvite } from '@/components/PasteInvite'
import { Scene } from '@/components/Scene'
import { SignIn } from '@/components/SignIn'
import { TripTicket, whenOf } from '@/components/TripTicket'
import { type Person, restoreTrip, sendOp, type TripSummary } from '@/lib/api'
import { type Home, loadHome } from '@/lib/home'
import { lostText } from '@/lib/queue'
import { errorText, rangeText } from '@/lib/text'
import { usePeopleFaces } from '@/lib/useFaces'

const NOBODY: Person[] = []

/** 還沒結束的由近到遠，去過的由新到舊 */
function sorted(trips: TripSummary[], today: string) {
  const past = trips.filter((t) => whenOf(t, today) === 'past').reverse()
  return { past, coming: trips.filter((t) => !past.includes(t)) }
}

/** 刪除的旅程留 30 天 */
function Trash({ trips, onRestored }: { trips: Home['trash']; onRestored(): void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function restore(id: string) {
    setBusy(true)
    setError('')
    await restoreTrip(id).then(onRestored, (e) => setError(errorText(e)))
    setBusy(false)
  }
  return (
    <details className="past">
      <summary>最近刪除（{trips.length}）</summary>
      <ul className="trash">
        {trips.map((t) => (
          <li key={t.id}>
            <span><b>{t.name}</b><small>{rangeText(t.startDate, t.endDate)}</small><small>還有 {t.daysLeft} 天可以救回</small></span>
            <button type="button" className="btn dark" aria-label={`救回「${t.name}」`} disabled={busy} onClick={() => restore(t.id)}>救回</button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="note warn">{error}</p>}
    </details>
  )
}

export default function HomePage() {
  const [home, setHome] = useState<Home | null>(null)
  const load = useCallback(() => void loadHome().then(setHome), [])
  useEffect(load, [load])
  const faces = usePeopleFaces(home?.family?.people ?? NOBODY)
  const me = home?.family?.people.find((p) => p.id === home.family!.me)
  const today = new Date().toLocaleDateString('sv-SE') // 這支手機的日期，格式是 2027-02-10
  const { past, coming } = sorted(home?.trips ?? [], today)
  const ticket = (trip: TripSummary, first = false) => (
    <li key={trip.id}>
      <TripTicket trip={trip} today={today} first={first} onRename={home!.stale ? undefined : async (name, id) => {
        await sendOp(trip.id, id, { t: 'trip.update', patch: { name } })
        setHome((h) => h && { ...h, trips: h.trips.map((t) => (t.id === trip.id ? { ...t, name } : t)) })
      }} />
    </li>
  )
  const guest = home !== null && !home.family && home.trips.length > 0

  return (
    <main className="page home">
      <header className="tile hero home-hero">
        <Scene />
        <h1>我們的旅程</h1>
        {(me || guest) && (
          <nav className="corner" aria-label="我和設定">
            {me && (
              <Link className="me" href="/family" aria-label={`${me.name}，換人、改大頭貼、換密碼`}>
                <Avatar memberId={me.id} name={me.name} src={faces[me.id]} size={40} />
                <b>{me.name}</b>
              </Link>
            )}
            <Link className="gear" href="/settings" aria-label="設定">
              <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="6" strokeWidth="3.4" /><circle cx="12" cy="12" r="9" strokeWidth="3.4" pathLength="16" strokeDasharray="1 1" strokeDashoffset=".5" /></svg>
            </Link>
          </nav>
        )}
        <div className="cat"><span><CatRider /></span></div>
      </header>
      <div className="home-body">
      {home === null && <p className="note" role="status">讀取中…</p>}
      {home?.stale && (
        <div className="note warn row">
          <p>現在連不上{home.trips.length > 0 ? '，先顯示這支手機存過的旅程' : ''}。</p>
          <button type="button" className="btn" onClick={load}>再試一次</button>
        </div>
      )}
      {home && home.lost.length > 0 && <p className="note warn" role="alert">{lostText(home.lost)}</p>}
      {home?.family && !me && <SignIn people={home.family.people} onDone={load} />}
      {(me || guest) && (
        <>
          {home!.trips.length === 0 && <section className="blank"><h2>還沒有旅程</h2><p>建立一趟，全家打開就看得到。</p></section>}
          {coming.length > 0 && (
            <ul className="tickets" aria-label="旅程">
              {coming.map((t, i) => ticket(t, i === 0))}
            </ul>
          )}
          {me && <Link className="btn main" href="/new">建立新旅程</Link>}
          {past.length > 0 && (
            <details className="past" open={coming.length === 0}>
              <summary>去過的旅程（{past.length}）</summary>
              <ul className="tickets">{past.map((t) => ticket(t))}</ul>
            </details>
          )}
        </>
      )}
      {home && !home.family && !home.stale && (
        <>
          {guest ? <details className="tile stack fold"><summary>我是家人</summary><SignIn onDone={load} /></details> : <SignIn onDone={load} />}
          <PasteInvite />
        </>
      )}
      <details className="tile stack fold">
        <summary>放到手機桌面</summary>
        <p>放到桌面後，按貓咪圖示就能打開，看過的行程沒有網路也看得到。</p>
        <h2>iPhone</h2>
        <p>用 Safari 打開這個網頁，按「分享」，再按「加入主畫面」。</p>
        <p>第一次從桌面打開時會再問一次密碼，這是正常的：Safari 和桌面的資料是分開的。</p>
        <h2>Android</h2>
        <p>用 Chrome 打開這個網頁，按右上角選單，再按「加到主畫面」。</p>
      </details>
      {me && home!.trash.length > 0 && <Trash trips={home!.trash} onRestored={load} />}
      </div>
    </main>
  )
}
