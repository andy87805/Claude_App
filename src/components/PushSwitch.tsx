'use client'
import { useEffect, useState } from 'react'
import { push, type PushState } from '@/lib/client'

/** 開關這台裝置的通知。quiet 是放在行程表單裡的：已經開了就不顯示 */
export function PushSwitch({ quiet }: { quiet?: boolean }) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => { push.state().then(setState) }, [])
  const run = async (job: () => Promise<unknown>, done = '') => {
    setBusy(true)
    setMessage('')
    try {
      await job()
      setMessage(done)
    } catch { setMessage('沒有成功，請確認網路後再試一次。') }
    setState(await push.state())
    setBusy(false)
  }
  if (!state || (quiet && state === 'on' && !message)) return null
  return (
    <div className={quiet ? 'push in' : 'push'}>
      {state === 'none' && <p className="note">{quiet ? '這裡收不到通知。' : ''}iPhone 要先把這個網頁加到主畫面，再從主畫面打開，才能開啟通知（需要 iOS 16.4 以上）。</p>}
      {state === 'denied' && <p className="note">通知被關掉了。到 iPhone 的「設定」→「通知」→「行程」打開「允許通知」。</p>}
      {state === 'off' && <button type="button" className={quiet ? 'copy' : 'main'} disabled={busy} onClick={() => run(push.on, '已開啟通知。')}>{busy ? '請稍候' : '開啟這台裝置的通知'}</button>}
      {state === 'on' && !quiet && (
        <div className="pair">
          <button type="button" className="copy" disabled={busy} onClick={() => run(push.test, '已送出，幾秒內會收到。')}>傳一則測試通知</button>
          <button type="button" className="copy" disabled={busy} onClick={() => run(push.off)}>關閉通知</button>
        </div>
      )}
      {message && <p className="note" role="status">{message}</p>}
    </div>
  )
}
