'use client'
import { useEffect, useRef } from 'react'

/** 在表單裡直接展開，不另外跳視窗 */
export function Unfold({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur() // 收起鍵盤，才看得到
    ref.current!.scrollIntoView({ block: 'nearest' })
    ref.current!.previousElementSibling!.scrollIntoView({ block: 'nearest' }) // 放不下時，上面的時間要留在畫面上
  }, [])
  return <div className="unfold" ref={ref}>{children}</div>
}
