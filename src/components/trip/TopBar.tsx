import Link from 'next/link'
import { Flags } from '@/components/Flags'
import type { Trip } from '@/lib/types'
import { useEffect, useState } from 'react'

const ARROW = <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>

/** 返回按鈕、國旗和旅程名稱。手機往下捲時一直留在最上面。onBack：在「旅程」裡面的一頁時，返回是回到旅程。past：已經結束的旅程，返回是「去過的旅程」 */
export function TopBar({ trip, past, onBack }: { trip: Trip; past: boolean; onBack?: () => void }) {
  // 捲動後才墊底色，還沒捲時看得到後面的雲
  const [over, setOver] = useState(false)
  useEffect(() => {
    const look = () => setOver(scrollY > 2)
    look()
    addEventListener('scroll', look, { passive: true })
    return () => removeEventListener('scroll', look)
  }, [])
  return (
    <header className={over ? 'bar over' : 'bar'}>
      {onBack
        ? <button type="button" className="round" aria-label="回到旅程" onClick={onBack}>{ARROW}</button>
        : <Link className="round" href={past ? '/past' : '/'} aria-label={past ? '回到去過的旅程' : '回到旅程列表'}>{ARROW}</Link>}
      <Flags trip={trip} />
      <h1>{trip.name}</h1>
    </header>
  )
}
