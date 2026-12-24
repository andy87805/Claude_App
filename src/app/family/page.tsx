'use client'

import Link from 'next/link'
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { PicturePicker } from '@/components/PicturePicker'
import { PickMe, SignIn } from '@/components/SignIn'
import { type Family, type Person, savePerson, setPassword } from '@/lib/api'
import { loadFamily } from '@/lib/home'
import { passwordProblem } from '@/lib/password'
import { errorText } from '@/lib/text'
import { usePeopleFaces } from '@/lib/useFaces'

export default function FamilyPage() {
  const [family, setFamily] = useState<Family | null | undefined>(undefined)
  const [failed, setFailed] = useState('')
  const load = useCallback(async () => {
    setFailed('')
    try {
      setFamily(await loadFamily())
    } catch (e) {
      setFailed(errorText(e))
    }
  }, [])
  useEffect(() => void load(), [load])
  const me = family?.people.find((p) => p.id === family.me)

  return (
    <main className="page">
      <Link className="back" href="/">回到旅程列表</Link>
      <h1>家人</h1>
      {failed && (
        <div className="note warn row" role="alert">
          <p>{failed}</p>
          <button type="button" className="btn" onClick={load}>再試一次</button>
        </div>
      )}
      {family === undefined && !failed && <p className="note" role="status">讀取中…</p>}
      {family !== undefined && !me && <SignIn key={String(family === null)} people={family?.people} onDone={load} />}
      {family && me && (
        <>
          <MyCard key={me.id} me={me} onSaved={load} />
          <PickMe people={family.people} me={me.id} onPicked={load} />
          <NewPassword />
        </>
      )}
    </main>
  )
}

function MyCard({ me, onSaved }: { me: Person; onSaved(): Promise<void> }) {
  const face = usePeopleFaces([me])[me.id]
  const [name, setName] = useState(me.name)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(newName: string | null, picture: string | null) {
    setBusy(true)
    setMessage('')
    try {
      await savePerson(me.id, newName, picture)
      await onSaved()
      setMessage('存好了')
    } catch (e) {
      setMessage(errorText(e))
    }
    setBusy(false)
  }

  return (
    <form className="tile stack sky" onSubmit={(e) => {
      e.preventDefault()
      void save(name.trim(), null)
    }}>
      <h2>我的名字和大頭貼</h2>
      <div className="person">
        <PicturePicker memberId={me.id} name={me.name} label="我的大頭貼" src={face} size={72} disabled={busy}
          onPick={(picture) => save(null, picture)} onError={setMessage} />
        <label className="field">
          <span>名字</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="btn dark" disabled={busy || !name.trim() || name.trim() === me.name}>儲存</button>
      </div>
      <p className="note">點大頭貼可以換照片。改好後，所有旅程都會跟著變。</p>
      <p role="status">{message}</p>
    </form>
  )
}

function NewPassword() {
  const [password, setPasswordText] = useState('')
  const [signOut, setSignOut] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const wrong = passwordProblem(password)
    setError(wrong)
    setDone('')
    if (wrong || busy) return
    setBusy(true)
    try {
      await setPassword(password, signOut)
      setDone(`密碼換成「${password.trim()}」了，請告訴家人。${signOut ? '其他手機要重新輸入。' : '已經登入的手機不受影響。'}`)
      setPasswordText('')
      setSignOut(false)
    } catch (err) {
      setError(errorText(err))
    }
    setBusy(false)
  }

  return (
    <details className="tile stack fold">
      <summary>換家庭密碼</summary>
      <form className="stack" onSubmit={submit}>
        <input type="text" name="username" autoComplete="username" value="家人" readOnly hidden />
        <label className="field">
          <span>新密碼（至少 8 個字）</span>
          <input name="new-password" type="text" autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            value={password} onChange={(e) => setPasswordText(e.target.value)} required />
        </label>
        <div className="options">
          <label>
            <input type="checkbox" checked={signOut} onChange={(e) => setSignOut(e.target.checked)} />
            <span>其他手機一起登出<small>手機不見時用這個</small></span>
          </label>
        </div>
        {error && <p className="note warn" role="alert">{error}</p>}
        <button className="btn dark" disabled={busy}>換密碼</button>
      </form>
      <p role="status">{done}</p>
    </details>
  )
}
