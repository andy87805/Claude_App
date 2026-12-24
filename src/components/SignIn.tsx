'use client'

import { type FormEvent, useState } from 'react'
import { choosePerson, enterFamily, type Person } from '@/lib/api'
import { loadFamily } from '@/lib/home'
import { errorText } from '@/lib/text'
import { usePeopleFaces } from '@/lib/useFaces'
import { Avatar } from './Avatar'

type Props = {
  /** 已經輸入過密碼，只差選自己是誰 */
  people?: Person[] | undefined
  onDone(): void
}

/** 家人登入：輸入家庭密碼，第一次再選自己是誰 */
export function SignIn({ people: given, onDone }: Props) {
  const [people, setPeople] = useState(given ?? null)
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await enterFamily(password)
      if (result === 'ok') {
        const family = await loadFamily()
        if (family?.me) return onDone()
        setPeople(family?.people ?? null)
      } else {
        setError(result === 'wrong' ? '密碼不對，請再試一次' : '輸錯太多次了，請過 15 分鐘再試')
      }
    } catch (err) {
      setError(errorText(err))
    }
    setBusy(false)
  }

  if (people) return <PickMe people={people} me={null} onPicked={onDone} />

  return (
    <form className="tile stack pink" onSubmit={submit}>
      <h2>家人請從這裡進來</h2>
      {/* 給手機的密碼管理員辨認，才會問要不要記住 */}
      <input type="text" name="username" autoComplete="username" value="家人" readOnly hidden />
      <div className="field">
        <label htmlFor="family-password">家庭密碼</label>
        <div className="secret">
          <input id="family-password" name="password" type={shown ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none"
            autoCorrect="off" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} required />
          <button type="button" className="btn" aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? '隱藏' : '顯示'}</button>
        </div>
        <small>輸入一次就會記住，一個月內有打開就不用再輸入。</small>
      </div>
      {error && <p className="note warn" role="alert">{error}</p>}
      <button className="btn main" disabled={busy}>{busy ? '進入中…' : '進入'}</button>
    </form>
  )
}

type PickProps = { people: Person[]; me: string | null; onPicked(personId: string): void }

export function PickMe({ people, me, onPicked }: PickProps) {
  const faces = usePeopleFaces(people)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function pick(id: string) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await choosePerson(id)
      await loadFamily()
      onPicked(id)
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }

  return (
    <section className="tile stack pink">
      <h2>{me ? '換成別人' : '你是誰？'}</h2>
      <ul className="who-grid" aria-label="家人">
        {people.map((p) => (
          <li key={p.id}>
            <button type="button" className="who" aria-pressed={p.id === me} disabled={busy} onClick={() => pick(p.id)}>
              <Avatar memberId={p.id} name={p.name} src={faces[p.id]} size={84} />
              <span>{p.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="note">{me ? '選錯的話，點自己就會換過來。' : '選一次就會記住，之後可以改。'}</p>
      {error && <p className="note warn" role="alert">{error}</p>}
    </section>
  )
}
