import Link from 'next/link'
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import type { Person, TripSummary } from '@/lib/api'
import { daysUntil } from '@/lib/next'
import { moonAge, skyAt } from '@/lib/sky'
import { dayCount } from '@/lib/text'
import { FamilyBus } from './FamilyBus'
import { type Ride, startRide } from './ride'
import { Front, Heaven, Land } from './World'
import './hero.css'

type Props = {
  /** 還在讀取是 null */
  people: Person[] | null
  faces: Record<string, string>
  me?: Person | undefined
  /** 有旅程或已經登入，才有設定 */
  inside: boolean
  /** 正在玩的或下一趟 */
  trip?: TripSummary | undefined
  today: string
}

function useNow(): Date | null {
  // 第一次畫的時候還不知道這支手機幾點，先當白天
  const [now, setNow] = useState<Date | null>(null)
  useLayoutEffect(() => {
    const look = () => setNow(new Date())
    look()
    const timer = setInterval(look, 60_000)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])
  return now
}

/** 首頁最上面：貓開巴士載著全家，開向下一趟旅程。天空跟著現在的時間 */
export function HomeHero({ people, faces, me, inside, trip, today }: Props) {
  const root = useRef<HTMLElement>(null)
  const ride = useRef<Ride | null>(null)
  const [meow, setMeow] = useState(0)
  const now = useNow()
  const sky = now && skyAt(now)

  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    const start = () => {
      ride.current?.stop()
      ride.current = startRide(root.current!, calm.matches)
    }
    start()
    calm.addEventListener('change', start)
    return () => {
      calm.removeEventListener('change', start)
      ride.current?.stop()
    }
  }, [])
  const names = people?.map((p) => p.id).join() ?? null
  useEffect(() => ride.current?.scan(), [names, trip?.id])

  // 手機最上面的狀態列用天空最上面的顏色
  useEffect(() => {
    const top = getComputedStyle(root.current!).getPropertyValue('--bar-sky').trim()
    const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    const before = bar?.content
    bar?.setAttribute('content', top)
    document.documentElement.style.background = top
    return () => {
      if (before) bar!.content = before
      document.documentElement.style.background = ''
    }
  }, [sky?.time])

  const days = trip && daysUntil(trip.startDate, today)
  return (
    <header className="ride" ref={root} data-time={sky?.time} style={{ '--orb-x': sky?.x ?? 0.5, '--orb-y': sky?.y ?? 1 } as CSSProperties}>
      <div className="world-art" aria-hidden="true">
        <Heaven age={sky?.time === 'night' ? Math.round(moonAge(now!) * 60) / 60 : null} />
        <Land tz={people && (trip?.tz ?? '')} />
      </div>
      <div className="bus" data-cat="">
        {people && <FamilyBus people={people} faces={faces} trip={trip} when={!trip ? '下一站去哪裡？' : days! > 0 ? `再睡 ${days} 晚` : `第 ${dayCount(trip.startDate, today)} 天`} />}
        {people && (
          <button type="button" aria-label="讓貓咪跳一下" onClick={() => {
            ride.current?.jump()
            navigator.vibrate?.(12)
            setMeow((n) => n + 1)
          }}>
            {meow > 0 && <span key={meow} className="meow" aria-hidden="true">喵！</span>}
          </button>
        )}
      </div>
      <div className="world-art front" aria-hidden="true"><Front /></div>
      <h1>我們的旅程</h1>
      {inside && (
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
    </header>
  )
}
