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
              <svg viewBox="0 0 240 240" width="34" height="34" stroke="currentColor" strokeWidth="21" strokeLinejoin="round" aria-hidden="true"><path fill="var(--ye)" d="M120 18C123 18 127 18 130 19C133 21 136 25 138 31C140 36 141 41 144 43C146 45 148 46 150 47C153 48 155 48 158 49C161 49 165 47 171 44C176 42 181 41 184 42C188 43 190 45 192 48C195 50 197 52 198 56C199 59 198 64 196 69C193 75 191 79 191 82C192 85 192 87 193 90C194 92 195 94 197 96C199 99 204 100 209 102C215 104 219 107 221 110C222 113 222 117 222 120C222 123 222 127 221 130C219 133 215 136 209 138C204 140 199 141 197 144C195 146 194 148 193 150C192 153 192 155 191 158C191 161 193 165 196 171C198 176 199 181 198 184C197 188 195 190 192 192C190 195 188 197 184 198C181 199 176 198 171 196C165 193 161 191 158 191C155 192 153 192 150 193C148 194 146 195 144 197C141 199 140 204 138 209C136 215 133 219 130 221C127 222 123 222 120 222C117 222 113 222 110 221C107 219 104 215 102 209C100 204 99 199 96 197C94 195 92 194 90 193C87 192 85 192 82 191C79 191 75 193 69 196C64 198 59 199 56 198C52 197 50 195 48 192C45 190 43 188 42 184C41 181 42 176 44 171C47 165 49 161 49 158C48 155 48 153 47 150C46 148 45 146 43 144C41 141 36 140 31 138C25 136 21 133 19 130C18 127 18 123 18 120C18 117 18 113 19 110C21 107 25 104 31 102C36 100 41 99 43 96C45 94 46 92 47 90C48 87 48 85 49 82C49 79 47 75 44 69C42 64 41 59 42 56C43 52 45 50 48 48C50 45 52 43 56 42C59 41 64 42 69 44C75 47 79 49 82 49C85 48 87 48 90 47C92 46 94 45 96 43C99 41 100 36 102 31C104 25 107 21 110 19C113 18 117 18 120 18Z" /><circle cx="120" cy="120" r="31" fill="#fff" /></svg>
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
