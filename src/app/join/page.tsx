'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { type InviteInfo, joinTrip, peekInvite } from '@/lib/api'
import { codeOf } from '@/lib/apiError'
import { errorText } from '@/lib/text'

const NEW = 'new'

export default function JoinPage() {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [info, setInfo] = useState<InviteInfo | null>(null)
  const [failed, setFailed] = useState<unknown>(null)
  const [who, setWho] = useState('')
  const [newName, setNewName] = useState('')
  const [recovery, setRecovery] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const open = useCallback(async () => {
    const hash = location.hash.slice(1)
    setCode(hash)
    setFailed(null)
    setInfo(null)
    try {
      const found = await peekInvite(hash)
      if (found.alreadyMember) router.replace(`/trip?id=${found.tripId}`)
      else setInfo(found)
    } catch (e) {
      setFailed(e)
    }
  }, [router])

  useEffect(() => {
    void open()
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [open])

  if (failed)
    return (
      <main className="page">
        <h1>打不開這趟旅程</h1>
        <p className="note warn" role="alert">{errorText(failed)}</p>
        {codeOf(failed) === 'invite_invalid' ? (
          <Link className="btn main" href="/">看我的旅程</Link>
        ) : (
          <button type="button" className="btn main" onClick={open}>再試一次</button>
        )}
      </main>
    )

  if (!info) return <main className="page"><p className="note" role="status">讀取中…</p></main>

  const chosen = info.members.find((m) => m.id === who)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || !info) return
    setBusy(true)
    setError('')
    try {
      await joinTrip(code, who === NEW ? { newName: newName.trim() } : { memberId: who, recovery })
      router.replace(`/trip?id=${info.tripId}`)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
      if (codeOf(err) === 'invite_invalid') setFailed(err)
      if (codeOf(err) === 'invalid_input') void open() // 名單剛好被改過，重新讀取
    }
  }

  return (
    <main className="page">
      <h1>{info.tripName}</h1>
      <form className="stack" onSubmit={submit}>
        <section className="tile stack pink">
          <h2 id="who">你是誰？</h2>
          <div className="who-grid" role="radiogroup" aria-labelledby="who">
            {info.members.map((m) => (
              <label key={m.id} className="who">
                <input type="radio" name="who" checked={who === m.id} onChange={() => setWho(m.id)} />
                <Avatar memberId={m.id} name={m.name} src={m.avatar} size={76} />
                <span>{m.name}</span>
              </label>
            ))}
            <label className="who">
              <input type="radio" name="who" checked={who === NEW} onChange={() => setWho(NEW)} />
              <Avatar memberId={NEW} name="＋" size={76} />
              <span>名單上沒有我</span>
            </label>
          </div>
          {who === NEW && (
            <label className="field">
              <span>你的名字</span>
              <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} pattern=".*\S.*" required autoFocus />
            </label>
          )}
          {chosen?.isOwner && (
            <label className="field">
              <span>救援碼</span>
              <input value={recovery} onChange={(e) => setRecovery(e.target.value)} required autoFocus
                autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX" />
              <small>{chosen.name}是建立旅程的人，要輸入建立時拿到的救援碼。</small>
            </label>
          )}
        </section>
        {error && <p className="note warn" role="alert">{error}</p>}
        <button className="btn main" disabled={!who || busy}>{busy ? '加入中…' : '進入行程'}</button>
      </form>
    </main>
  )
}
