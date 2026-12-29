'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { Flags } from '@/components/Flags'
import { PushSwitches } from '@/components/PushSwitches'
import { ThemeChoice } from '@/components/ThemeChoice'
import { getTrip } from '@/lib/api'
import { saveBackup } from '@/lib/backup'
import { type Home, loadHome, splitTrips } from '@/lib/home'
import { phoneDate } from '@/lib/next'
import { lostText } from '@/lib/queue'
import { rangeText } from '@/lib/text'
import { savedTrip, withWaiting } from '@/lib/tripStore'
import type { Snapshot } from '@/lib/types'

/** 整個 APP 的設定：手機通知、備份。只管一趟的放在那趟的「旅程設定」 */
export default function SettingsPage() {
  const [home, setHome] = useState<Home | null>(null)
  useEffect(() => void loadHome().then(setHome), [])
  // 還沒結束的在前面
  const trips = useMemo(() => Object.values(splitTrips(home?.trips ?? [], phoneDate())).flat(), [home])
  const known = home !== null && (home.trips.length > 0 || !!home.family?.me)

  return (
    <main className="page">
      <Link className="back" href="/">回到旅程列表</Link>
      <h1>設定</h1>
      {home === null && <p className="note" role="status">讀取中…</p>}
      {home && !known && <p className="note">先回首頁輸入家庭密碼，或用朋友給的連結加入旅程。</p>}
      {home && home.lost.length > 0 && <p className="note warn" role="alert">{lostText(home.lost)}</p>}
      {known && (
        <>
          <PushSwitches people={home.family?.people.filter((p) => p.id !== home.family!.me) ?? []} />
          {home.trips.length > 0 && <Backups trips={trips} />}
        </>
      )}
      <ThemeChoice />
    </main>
  )
}

/** 先把內容準備好，按下去才能馬上打開手機的分享選單；按了才讀的話 iPhone 會擋掉 */
function Backups({ trips }: { trips: Home['trips'] }) {
  /** null 表示讀不到，這支手機也沒存過 */
  const [ready, setReady] = useState<Record<string, Snapshot | null>>({})
  useEffect(() => {
    for (const { id } of trips) {
      void getTrip(id).then((s) => withWaiting(localStorage, s), () => savedTrip(localStorage, id))
        .then((s) => setReady((r) => ({ ...r, [id]: s })))
    }
  }, [trips])

  return (
    <section className="stack backups" aria-labelledby="backups">
      <h2 id="backups">自己存一份</h2>
      <p className="note">把一趟旅程存成一個檔案，沒有網路、不開 APP 也能看。裡面有訂位代號，傳給別人前先想一下。</p>
      <ul className="trash">
        {trips.map((t) => (
          <li key={t.id}>
            <span><b className="flagged"><Flags trip={t} />{t.name}</b><small>{ready[t.id] === null ? '現在讀不到，連上網路再試' : rangeText(t.startDate, t.endDate)}</small></span>
            <button type="button" className="btn dark" aria-label={`下載「${t.name}」的備份`} disabled={!ready[t.id]} onClick={() => void saveBackup(ready[t.id]!)}>下載備份</button>
          </li>
        ))}
      </ul>
    </section>
  )
}
