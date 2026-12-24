'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { CatRider } from '@/components/Cat'
import { PasteInvite } from '@/components/PasteInvite'
import { Scene } from '@/components/Scene'
import { SignIn } from '@/components/SignIn'
import type { Person } from '@/lib/api'
import { type Home, loadHome } from '@/lib/home'
import { rangeText } from '@/lib/text'
import { usePeopleFaces } from '@/lib/useFaces'

const NOBODY: Person[] = []

export default function HomePage() {
  const [home, setHome] = useState<Home | null>(null)
  const load = useCallback(() => void loadHome().then(setHome), [])
  useEffect(load, [load])
  const faces = usePeopleFaces(home?.family?.people ?? NOBODY)
  const me = home?.family?.people.find((p) => p.id === home.family!.me)
  const guest = home !== null && !home.family && home.trips.length > 0

  return (
    <main className="page">
      <header className="tile hero home-hero">
        <Scene />
        <h1>我們的旅程</h1>
        <div className="cat"><span><CatRider /></span></div>
      </header>
      {home === null && <p className="note" role="status">讀取中…</p>}
      {home?.stale && (
        <div className="note warn row">
          <p>現在連不上{home.trips.length > 0 ? '，先顯示這支手機存過的旅程' : ''}。</p>
          <button type="button" className="btn" onClick={load}>再試一次</button>
        </div>
      )}
      {home?.family && !me && <SignIn people={home.family.people} onDone={load} />}
      {(me || guest) && (
        <>
          {me && (
            <Link className="tile me" href="/family">
              <Avatar memberId={me.id} name={me.name} src={faces[me.id]} size={56} />
              <b>{me.name}</b>
              <span>換人、改大頭貼、換密碼</span>
            </Link>
          )}
          {home!.trips.length === 0 ? (
            <section className="tile"><h2>還沒有旅程</h2><p>建立一趟，全家打開就看得到。</p></section>
          ) : (
            <ul className="stack">
              {home!.trips.map((t) => (
                <li key={t.id}>
                  <Link className="tile trip-link" href={`/trip?id=${t.id}`}>
                    <b>{t.name}</b>
                    <span>{rangeText(t.startDate, t.endDate)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {me && <Link className="btn main" href="/new">建立新旅程</Link>}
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
    </main>
  )
}
