'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { isSignedIn, myTrips, type TripSummary } from '@/lib/api'
import { rangeText } from '@/lib/text'
import { cachedTrips } from '@/lib/tripStore'

export default function Home() {
  const [trips, setTrips] = useState<TripSummary[] | null>(null)
  const [stale, setStale] = useState(false)

  useEffect(() => {
    const load = async () => ((await isSignedIn()) ? myTrips() : [])
    load()
      .then(setTrips)
      .catch(() => {
        setTrips(cachedTrips(localStorage))
        setStale(true)
      })
  }, [])

  return (
    <main className="page">
      <h1>我們的旅程</h1>
      {stale && <p className="note warn">現在連不上，先顯示這支手機存過的旅程。</p>}
      {trips === null ? (
        <p className="note" role="status">讀取中…</p>
      ) : trips.length === 0 ? (
        <section className="tile">
          <h2>還沒有旅程</h2>
          <p>建立一趟，再把連結傳給家人。如果家人已經傳連結給你，直接點那條連結就能加入。</p>
          <p>以前加入過卻看不到？可能是手機把資料清掉了。再點一次邀請連結，選自己的名字就能回來。</p>
        </section>
      ) : (
        <ul className="stack">
          {trips.map((t) => (
            <li key={t.id}>
              <Link className="tile trip-link" href={`/trip?id=${t.id}`}>
                <b>{t.name}</b>
                <span>{rangeText(t.startDate, t.endDate)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link className="btn main" href="/new">建立新旅程</Link>
    </main>
  )
}
