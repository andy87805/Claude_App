'use client'
import { useEffect, useRef } from 'react'

/** 問一句再繼續。出現時捲到看得見的地方 */
export function Ask({ text, children }: { text: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current!.scrollIntoView({ block: 'center' }) }, [text])
  return <div className="ask" role="group" aria-label={text} ref={ref}><p>{text}</p>{children}</div>
}
