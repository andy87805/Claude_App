import { useEffect } from 'react'
import { whenText } from '@/lib/text'
import { useTripContext } from './context'

const NOTICE_MS = 6000

export function StatusBanner() {
  const { status, savedAt, notice, clearNotice } = useTripContext()

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(clearNotice, NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice, clearNotice])

  const saved = savedAt && `現在看到的是${whenText(savedAt)} 存下來的行程`
  return (
    <>
      <div role="status">
        {status === 'offline' && <p className="note warn">離線中，{saved}。連上網路後才能修改。</p>}
        {status === 'unavailable' && <p className="note warn">行程暫時打不開，會自動再試。{saved}，先不能修改。</p>}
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
