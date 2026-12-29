import { type ReactNode, useId, useState } from 'react'

/** 不常用的按鈕收在「更多」裡 */
export function More({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <>
      <button type="button" className="btn more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {open ? '收起' : '更多'}
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && <div className="more-list" id={id}>{children}</div>}
    </>
  )
}
