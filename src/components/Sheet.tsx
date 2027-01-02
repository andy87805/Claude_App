'use client'
import { useEffect, useRef } from 'react'

/** 從下面滑上來的面板。點外面或按 Esc 會關閉 */
export function Sheet({ label, tall, onClose, children }: { label: string; tall?: boolean; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const outside = useRef(false)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    // 瀏覽器會自己選到第一個按鈕，在 iPhone 上會多一個框
    ;(d.querySelector<HTMLElement>('[data-first]') ?? d).focus()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} tabIndex={-1} className={tall ? 'sheet tall' : 'sheet'} aria-label={label}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      // 放開才關，同一下才不會按到底下的按鈕；從裡面拖到外面放開的不算
      onPointerDown={(e) => { outside.current = e.target === e.currentTarget }}
      onClick={(e) => { if (outside.current && e.target === e.currentTarget) onClose() }}>
      <div className="sheet-body">{children}</div>
    </dialog>
  )
}
