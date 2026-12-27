import { useEffect } from 'react'
import { whenText } from '@/lib/text'
import { useTripContext } from './context'

const NOTICE_MS = 6000

export function StatusBanner() {
  const { status, savedAt, notice, clearNotice, waiting } = useTripContext()

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(clearNotice, NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice, clearNotice])

  const down = status === 'offline' ? '沒有網路，照樣可以改' : status === 'unavailable' ? '現在連不上，照樣可以改' : null
  const queue = waiting.length > 0 && `有 ${waiting.length} 項等著送出，連上網路會自動送。`
  return (
    <>
      <div role="status">
        {(down || queue) && (
          <p className="note away">
            <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M7 18a4.5 4.5 0 0 1-.6-8.95A6 6 0 0 1 17.6 8.5 4.8 4.8 0 0 1 17 18zM4 4l16 17" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span>{down && <b>{down}</b>}{queue}{down && savedAt && `看到的是${whenText(savedAt)} 的行程。`}</span>
          </p>
        )}
      </div>
      <div className="toast-area" role="status">
        {notice && (
          <div className="toast">
            <span>{notice}</span>
            <button type="button" aria-label="關閉提示" onClick={clearNotice}>✕</button>
          </div>
        )}
      </div>
    </>
  )
}
