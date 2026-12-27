'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { SignIn } from '@/components/SignIn'
import { WhereFields } from '@/components/WhereFields'
import { createTrip, type Family, type Person } from '@/lib/api'
import { loadFamily } from '@/lib/home'
import { dateProblem } from '@/lib/redate'
import { errorText } from '@/lib/text'
import { usePeopleFaces } from '@/lib/useFaces'

const NOBODY: Person[] = []

export default function NewTripPage() {
  const router = useRouter()
  const [family, setFamily] = useState<Family | null | undefined>(undefined)
  const [name, setName] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [where, setWhere] = useState({ place: '', tz: '', country: '' })
  const [going, setGoing] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const people = family?.people ?? NOBODY
  const faces = usePeopleFaces(people)

  const load = useCallback(async () => {
    setError('')
    try {
      setFamily(await loadFamily())
    } catch (e) {
      setError(errorText(e))
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const all = going.length === people.length

  async function submit(e: FormEvent) {
    e.preventDefault()
    const wrong = dateProblem(start, end) || (!name.trim() ? '請輸入旅程名稱' : !where.place.trim() ? '請填去哪裡' : going.length === 0 ? '請選誰要一起去' : '')
    setError(wrong)
    if (wrong || busy) return
    setBusy(true)
    try {
      router.replace(`/trip?id=${await createTrip({ name: name.trim(), start, end, tz: where.tz, place: where.place.trim(), country: where.country, going })}`)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  const back = <Link className="back" href="/">回到旅程列表</Link>
  if (family === undefined || !family?.me)
    return (
      <main className="page">
        {back}
        <h1>建立旅程</h1>
        {error ? (
          <>
            <p className="note warn" role="alert">{error}</p>
            <button type="button" className="btn main" onClick={load}>再試一次</button>
          </>
        ) : family === undefined ? <p className="note" role="status">讀取中…</p> : <SignIn people={family?.people} onDone={load} />}
      </main>
    )

  return (
    <main className="page">
      {back}
      <h1>建立旅程</h1>
      <form className="stack" onSubmit={submit}>
        <section className="tile stack">
          <label className="field">
            <span>旅程名稱</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required placeholder="例如：台南三天兩夜" />
          </label>
          <div className="row">
            <label className="field">
              <span>開始日期</span>
              <input type="date" value={start} required onChange={(e) => {
                setStart(e.target.value)
                if (!end) setEnd(e.target.value)
              }} />
            </label>
            <label className="field">
              <span>結束日期</span>
              <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} required />
            </label>
          </div>
          <WhereFields {...where} onChange={setWhere} />
        </section>

        <section className="tile stack pink">
          <header className="tile-head">
            <h2 id="going">誰要一起去？</h2>
            <button type="button" className="btn" onClick={() => setGoing(all ? [] : people.map((p) => p.id))}>{all ? '全部取消' : '全選'}</button>
          </header>
          <div className="who-grid" role="group" aria-labelledby="going">
            {people.map((p) => (
              <label key={p.id} className="who">
                <input type="checkbox" checked={going.includes(p.id)}
                  onChange={(e) => setGoing(e.target.checked ? [...going, p.id] : going.filter((id) => id !== p.id))} />
                <Avatar memberId={p.id} name={p.name} src={faces[p.id]} size={76} />
                <span>{p.name}</span>
              </label>
            ))}
          </div>
          <p className="note">點一下選要去的人。沒去的家人還是看得到、也能一起排。要邀請朋友，建立後到「旅程設定」。</p>
        </section>

        {error && <p className="note warn" role="alert">{error}</p>}
        <button className="btn main" disabled={busy}>{busy ? '建立中…' : '建立旅程'}</button>
      </form>
    </main>
  )
}
