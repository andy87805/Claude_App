'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { TripTickets } from '@/components/TripTickets'
import { type Home, loadHome, renamed, splitTrips } from '@/lib/home'
import { phoneDate } from '@/lib/next'
import { dayCount } from '@/lib/text'

/** 去過的旅程，一年一疊。結束的隔天自動從首頁收到這裡；日期改到以後就會回首頁 */
export default function PastPage() {
  const [home, setHome] = useState<Home | null>(null)
  useEffect(() => void loadHome().then(setHome), [])
  const today = phoneDate()
  const { past } = splitTrips(home?.trips ?? [], today)
  const years = [...new Set(past.map((t) => t.startDate.slice(0, 4)))]
  return (
    <main className="page">
      <Link className="back" href="/">回到旅程列表</Link>
      <h1>去過的旅程</h1>
      {home === null && <p className="note" role="status">讀取中…</p>}
      {home?.stale && <p className="note warn">現在連不上，先顯示這支手機存過的旅程。</p>}
      {home && past.length === 0 && <p className="note">{home.trips.length || home.family?.me ? '還沒有去過的旅程。旅程結束的隔天，會自動收到這裡。' : '先回首頁輸入家庭密碼，或用朋友給的連結加入旅程。'}</p>}
      {past.length > 0 && <p>一共 {past.length} 趟，玩了 {past.reduce((n, t) => n + dayCount(t.startDate, t.endDate), 0)} 天。</p>}
      {years.map((y) => (
        <section key={y} className="stack" aria-labelledby={`y${y}`}>
          <h2 id={`y${y}`}>{y} 年</h2>
          <TripTickets trips={past.filter((t) => t.startDate.startsWith(y))} today={today} label={`${y} 年`} onRenamed={home!.stale ? undefined : (id, name) => setHome((h) => h && renamed(h, id, name))} />
        </section>
      ))}
    </main>
  )
}
