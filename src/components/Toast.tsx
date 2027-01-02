'use client'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check } from './kit'

type Props = { text: string; action?: string; onAction?: () => void }
function Bubble({ text, action, onAction }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (ref.current!.isConnected) ref.current!.showPopover?.() }, []) // 面板可能剛好在這時關掉
  return <div ref={ref} popover="manual" className="toast">{text.startsWith('已') && <i className="done" aria-hidden="true"><Check /></i>}<span role="status">{text}</span>{action && <button onClick={onAction}>{action}</button>}</div>
}

/** 畫面下方的短訊息，幾秒後消失。有面板打開時要放在面板裡面，不然按鈕點不到。under 是現在打開的面板 */
export function Toast({ under, onDone, ...bubble }: Props & { under: unknown; onDone: () => void }) {
  const [host, setHost] = useState<Element | null>(null)
  useEffect(() => { setHost(document.querySelector('dialog[open]') ?? document.body) }, [under])
  useEffect(() => {
    const timer = setTimeout(onDone, bubble.action ? 7000 : 5000)
    return () => clearTimeout(timer)
  }, [bubble.action, onDone])
  return host?.isConnected ? createPortal(<Bubble {...bubble} />, host) : null
}
