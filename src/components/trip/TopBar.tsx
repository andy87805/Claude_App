import Link from 'next/link'
import { useEffect, useState } from 'react'

/** 返回按鈕和旅程名稱。手機往下捲時一直留在最上面 */
export function TopBar({ name }: { name: string }) {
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
      <Link className="round" href="/" aria-label="回到旅程列表"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg></Link>
      <h1>{name}</h1>
    </header>
  )
}
