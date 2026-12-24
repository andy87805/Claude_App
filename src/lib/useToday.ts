import { useEffect, useState } from 'react'
import { localDate } from './next'

const TICK_MS = 30_000

/** 旅程當地今天的日期，過了午夜會自己更新 */
export function useToday(tz: string): string {
  const [today, setToday] = useState(() => localDate(tz))
  useEffect(() => {
    const timer = setInterval(() => setToday(localDate(tz)), TICK_MS)
    return () => clearInterval(timer)
  }, [tz])
  return today
}
