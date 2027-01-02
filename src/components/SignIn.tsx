'use client'
import { useState } from 'react'
import { api, explain } from '@/lib/client'

/** 登入。第一次用開通連結（網址後面有 #setup=…）進來時，改成設定密碼 */
export function SignIn({ setup, onDone }: { setup: boolean; onDone: () => void }) {
  const [code] = useState(() => new URLSearchParams(location.hash.slice(1)).get('setup') ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function go(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api.signIn(password, code || undefined)
      history.replaceState(null, '', '/')
      onDone()
    } catch (err) {
      setError(explain(err))
      setBusy(false)
    }
  }
  return (
    <main className="signin">
      <img src="/icons/icon-192.png" alt="" width={72} height={72} />
      <h1>每週行程</h1>
      {setup && !code ? <p>還沒開通。請用開通連結打開這個網頁。</p> : (
        <form onSubmit={go}>
          <p>{code ? '第一次使用，請設定一組密碼。' : '請輸入密碼。'}</p>
          <input type="text" name="username" autoComplete="username" defaultValue="每週行程" hidden readOnly />
          <input type="password" aria-label="密碼" placeholder={code ? '新密碼，至少 8 個字' : '密碼'} autoComplete={code ? 'new-password' : 'current-password'}
            minLength={code ? 8 : undefined} required value={password} onChange={(e) => { setPassword(e.target.value); setError('') }} />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="main" disabled={busy}>{busy ? '請稍候' : code ? '開始使用' : '登入'}</button>
        </form>
      )}
    </main>
  )
}
