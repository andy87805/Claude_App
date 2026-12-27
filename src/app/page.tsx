'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { HomeHero } from '@/components/home/HomeHero'
import { PasteInvite } from '@/components/PasteInvite'
import { SignIn } from '@/components/SignIn'
import { Flags } from '@/components/Flags'
import { Cutout } from '@/components/Sticker'
import { TripTickets } from '@/components/TripTickets'
import { PACK_ART } from '@/art/pack'
import { type Person, restoreTrip } from '@/lib/api'
import { type Home, loadHome, renamed, splitTrips } from '@/lib/home'
import { phoneDate } from '@/lib/next'
import { lostText } from '@/lib/queue'
import { errorText, rangeText } from '@/lib/text'
import { usePeopleFaces } from '@/lib/useFaces'
import { flagsOf } from '@/lib/zones'

const NOBODY: Person[] = []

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
            <span><b className="flagged"><Flags trip={t} />{t.name}</b><small>{rangeText(t.startDate, t.endDate)}</small><small>還有 {t.daysLeft} 天可以救回</small></span>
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
  const today = phoneDate()
  const { past, coming } = splitTrips(home?.trips ?? [], today)
  const guest = home !== null && !home.family && home.trips.length > 0

  return (
    <main className="page home">
      <HomeHero me={me} face={me && faces[me.id]} inside={!!me || guest} land={home && ((coming[0] && flagsOf(coming[0])[0]) ?? '')} tz={coming[0]?.tz ?? ''} />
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
          {coming.length === 0 && (
            <section className="blank"><h2>{past.length ? '接下來還沒有旅程' : '還沒有旅程'}</h2>{me && <p>建立一趟，全家打開就看得到。</p>}</section>
          )}
          {coming.length > 0 && (
            <TripTickets trips={coming} today={today} label="旅程" big onRenamed={home!.stale ? undefined : (id, name) => setHome((h) => h && renamed(h, id, name))} />
          )}
          {me && <Link className="btn main" href="/new">建立新旅程</Link>}
          {past.length > 0 && (
            <Link className="tile album" href="/past">
              <span className="stk" aria-hidden="true"><Cutout shapes={PACK_ART.camera!} /></span>
              <span><b>去過的旅程</b>{past.length} 趟，上次是「{past[0]!.name}」</span>
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </Link>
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
