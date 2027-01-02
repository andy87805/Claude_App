'use client'
import { useEffect, useRef } from 'react'

/** 畫面下方的短訊息，幾秒後消失。用 popover 才會蓋在打開的面板上面 */
export function Toast({ text, onGo, onDone }: { text: string; onGo?: () => void; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current!.showPopover?.()
    const timer = setTimeout(onDone, 5000)
    return () => clearTimeout(timer)
  }, [text, onDone])
  return <div ref={ref} popover="manual" className="toast"><span role="status">{text}</span>{onGo && <button onClick={onGo}>查看</button>}</div>
}
