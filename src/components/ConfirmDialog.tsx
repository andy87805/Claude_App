'use client'

import { type ReactNode, useEffect, useId, useRef } from 'react'

type Props = { title: string; action: string; children: ReactNode; onConfirm(): void; onClose(): void }

/** 需要先確認的動作。Esc 或「取消」都會關掉 */
export function ConfirmDialog({ title, action, children, onConfirm, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => ref.current?.showModal(), [])
  return (
    <dialog ref={ref} className="confirm" aria-labelledby={id} onClose={onClose}>
      <div className="stack">
        <h2 id={id}>{title}</h2>
        {children}
        <div className="row">
          <button type="button" className="btn" autoFocus onClick={onClose}>取消</button>
          <button type="button" className="btn dark" onClick={() => {
            onClose()
            onConfirm()
          }}>{action}</button>
        </div>
      </div>
    </dialog>
  )
}
