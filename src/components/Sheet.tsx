'use client'
import { useEffect, useRef } from 'react'

/** 從下面滑上來的面板。點外面或按 Esc 會關閉 */
export function Sheet({ label, tall, onClose, children }: { label: string; tall?: boolean; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} className={tall ? 'sheet tall' : 'sheet'} aria-label={label}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="sheet-body">{children}</div>
    </dialog>
  )
}
