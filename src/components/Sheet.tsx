'use client'

import { type ReactNode, useEffect, useId, useRef } from 'react'

/** 蓋滿畫面的一頁；電腦上是大視窗。Esc 或「關閉」都會關掉 */
export function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => ref.current?.showModal(), [])
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={id} onClose={onClose}>
      <header className="tile-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="btn" onClick={onClose}>關閉</button>
      </header>
      {children}
    </dialog>
  )
}
