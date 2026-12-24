'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { PicturePicker } from '@/components/PicturePicker'
import { SignIn } from '@/components/SignIn'
import { type InviteInfo, joinTrip, peekInvite } from '@/lib/api'
import { codeOf } from '@/lib/apiError'
import { errorText } from '@/lib/text'

const NEW = 'new'

/** 客人用某一趟旅程的連結進來 */
export default function JoinPage() {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [info, setInfo] = useState<InviteInfo | null>(null)
  const [failed, setFailed] = useState<unknown>(null)
  const [who, setWho] = useState(NEW)
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState<string | null>(null)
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

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || !info) return
    setBusy(true)
    setError('')
    try {
      await joinTrip(code, who === NEW ? { name: name.trim(), avatar } : { memberId: who })
      router.replace(`/trip?id=${info.tripId}`)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
      if (codeOf(err) === 'invite_invalid') setFailed(err)
      if (codeOf(err) === 'invalid_input') { // 名單剛好被改過，重新讀取
        setWho(NEW)
        void open()
      }
    }
  }

  return (
    <main className="page">
      <h1>{info.tripName}</h1>
      <form className="stack" onSubmit={submit}>
        <section className="tile stack sky">
          <h2 id="who">{info.guests.length > 0 ? '你來過嗎？' : '歡迎一起來'}</h2>
          {info.guests.length > 0 && (
            <div className="who-grid" role="radiogroup" aria-labelledby="who">
              <label className="who">
                <input type="radio" name="who" checked={who === NEW} onChange={() => setWho(NEW)} />
                <Avatar memberId={NEW} name="＋" size={76} />
                <span>第一次來</span>
              </label>
              {info.guests.map((m) => (
                <label key={m.id} className="who">
                  <input type="radio" name="who" checked={who === m.id} onChange={() => setWho(m.id)} />
                  <Avatar memberId={m.id} name={m.name} src={m.avatar} size={76} />
                  <span>{m.name}</span>
                </label>
              ))}
            </div>
          )}
          {who === NEW && (
            <div className="person">
              <PicturePicker memberId={NEW} name={name || '＋'} label="你的大頭貼" src={avatar} size={72} onPick={setAvatar} onError={setError} />
              <label className="field">
                <span>你的名字</span>
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} pattern=".*\S.*" required autoComplete="nickname" />
              </label>
            </div>
          )}
          {who === NEW && <p className="note">點圓圈可以放大頭貼，不放也沒關係。</p>}
        </section>
        {error && <p className="note warn" role="alert">{error}</p>}
        <button className="btn main" disabled={busy}>{busy ? '加入中…' : '進入行程'}</button>
      </form>
      <details className="tile stack fold">
        <summary>我是家人</summary>
        <SignIn onDone={open} />
      </details>
    </main>
  )
}
