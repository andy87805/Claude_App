'use client'

import Link from 'next/link'
import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { ShareLink } from '@/components/ShareLink'
import { createTrip, getTrip, type NewTrip, saveMember } from '@/lib/api'
import { shrinkAvatar } from '@/lib/avatar'
import { dayCount, errorText } from '@/lib/text'

type Person = { key: string; name: string; avatar: string | null }

const MAX_OTHERS = 9
const ZONES = [
  ['Asia/Taipei', '台灣'], ['Asia/Tokyo', '日本'], ['Asia/Seoul', '韓國'], ['Asia/Hong_Kong', '香港、澳門'],
  ['Asia/Shanghai', '中國'], ['Asia/Singapore', '新加坡、馬來西亞'], ['Asia/Bangkok', '泰國、越南'],
  ['Australia/Sydney', '澳洲東岸'], ['Europe/London', '英國'], ['Europe/Paris', '西歐'],
  ['America/New_York', '美國東岸'], ['America/Los_Angeles', '美國西岸'],
] as const

export default function NewTripPage() {
  const [name, setName] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [tz, setTz] = useState('Asia/Taipei')
  const [me, setMe] = useState<Person>({ key: 'me', name: '', avatar: null })
  const [others, setOthers] = useState<Person[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [made, setMade] = useState<(NewTrip & { missing: string[] }) | null>(null)
  const nextKey = useRef(0)

  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (ZONES.some(([z]) => z === here)) setTz(here)
  }, [])

  const person = (avatar: string | null = null): Person => ({ key: `p${nextKey.current++}`, name: '', avatar })
  const edit = (key: string, patch: Partial<Person>) =>
    setOthers((list) => list.map((p) => (p.key === key ? { ...p, ...patch } : p)))

  async function addMany(files: File[]) {
    setError('')
    const results = await Promise.allSettled(files.slice(0, MAX_OTHERS - others.length).map(shrinkAvatar))
    const pictures = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
    if (pictures.length < files.length) setError(`有 ${files.length - pictures.length} 張沒有加進來：圖片打不開，或超過 10 個人`)
    setOthers((list) => [...list, ...pictures.map((p) => person(p))])
  }

  function problem(): string {
    const days = dayCount(start, end)
    if (days < 1) return '結束日期不能早於開始日期'
    if (days > 30) return '一趟旅程最多 30 天'
    if (!name.trim()) return '請輸入旅程名稱'
    if (!me.name.trim()) return '請輸入你的名字'
    if (others.some((p) => p.avatar && !p.name.trim())) return '還有大頭貼沒有配上名字'
    return ''
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const wrong = problem()
    setError(wrong)
    if (wrong || busy) return
    setBusy(true)
    try {
      const people = [me, ...others.filter((p) => p.name.trim())]
      const trip = await createTrip({
        name: name.trim(), start, end, tz, myName: me.name.trim(), others: people.slice(1).map((p) => p.name.trim()),
      })
      localStorage.setItem(`invite:${trip.tripId}`, trip.inviteCode)
      const missing = await saveAvatars(trip.tripId, people)
      setMade({ ...trip, missing })
      window.scrollTo(0, 0)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  if (made) return <Made trip={made} name={name.trim()} />

  return (
    <main className="page">
      <Link className="back" href="/">回到旅程列表</Link>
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
          <label className="field">
            <span>去哪裡（決定當地時間）</span>
            <select value={tz} onChange={(e) => setTz(e.target.value)}>
              {ZONES.map(([zone, label]) => <option key={zone} value={zone}>{label}</option>)}
            </select>
          </label>
        </section>

        <section className="tile stack">
          <h2>誰要一起去？</h2>
          <PersonRow person={me} label="你的名字" required onChange={(p) => setMe((m) => ({ ...m, ...p }))} onError={setError} />
          {others.map((p, i) => (
            <PersonRow key={p.key} person={p} label={`第 ${i + 1} 位家人的名字`} onError={setError}
              onChange={(patch) => edit(p.key, patch)}
              onRemove={() => setOthers((list) => list.filter((x) => x.key !== p.key))} />
          ))}
          {others.length < MAX_OTHERS && (
            <div className="row">
              <button type="button" className="btn" onClick={() => setOthers((list) => [...list, person()])}>加一位家人</button>
              <label className="btn file">
                一次選多張大頭貼
                <input type="file" accept="image/*" multiple onChange={(e) => {
                  void addMany([...(e.target.files ?? [])])
                  e.target.value = ''
                }} />
              </label>
            </div>
          )}
          <p className="note">先放好名字，家人點連結時就能選「我是誰」。之後也能再加。</p>
        </section>

        {error && <p className="note warn" role="alert">{error}</p>}
        <button className="btn main" disabled={busy}>{busy ? '建立中…' : '建立旅程'}</button>
      </form>
    </main>
  )
}

/** 回傳沒存到大頭貼的人名 */
async function saveAvatars(tripId: string, people: Person[]): Promise<string[]> {
  const withPicture = people.filter((p) => p.avatar)
  if (withPicture.length === 0) return []
  try {
    const { members } = await getTrip(tripId) // 順序與建立時相同
    const saved = await Promise.allSettled(
      people.map((p, i) => (p.avatar ? saveMember(tripId, members[i]!.id, null, p.avatar) : null)),
    )
    return people.filter((_, i) => saved[i]!.status === 'rejected').map((p) => p.name)
  } catch {
    return withPicture.map((p) => p.name)
  }
}

type RowProps = {
  person: Person
  label: string
  required?: boolean
  onChange(patch: Partial<Person>): void
  onRemove?: () => void
  onError(message: string): void
}

function PersonRow({ person, label, required = false, onChange, onRemove, onError }: RowProps) {
  const id = useId()
  return (
    <div className="person">
      <label className="pick" title="選大頭貼">
        <Avatar memberId={person.key} name={person.name || '＋'} src={person.avatar} size={52} />
        <span className="sr">{label.replace('的名字', '的大頭貼')}</span>
        <input type="file" accept="image/*" onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          try {
            onChange({ avatar: await shrinkAvatar(file) })
          } catch {
            onError('這張圖打不開，請換一張')
          }
        }} />
      </label>
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <input id={id} value={person.name} onChange={(e) => onChange({ name: e.target.value })} maxLength={40} required={required} />
      </div>
      {onRemove && <button type="button" className="btn icon" aria-label={`移除${label.replace('的名字', '')}`} onClick={onRemove}>✕</button>}
    </div>
  )
}

function Made({ trip, name }: { trip: NewTrip & { missing: string[] }; name: string }) {
  return (
    <main className="page">
      <h1>「{name}」建立好了</h1>
      <section className="tile stack">
        <h2>把連結傳給家人</h2>
        <p>點開後選自己的名字就能一起排。拿到連結的人都能看、能改，請只傳給家人。</p>
        <ShareLink code={trip.inviteCode} tripName={name} />
      </section>
      <section className="tile stack yellow">
        <h2>你的救援碼</h2>
        <p className="code" data-testid="recovery">{trip.recoveryCode}</p>
        <p>換手機時要用，請截圖保存。這組碼只顯示這一次，家人不需要它。</p>
      </section>
      {trip.missing.length > 0 && (
        <p className="note warn">這幾位的大頭貼沒有存到：{trip.missing.join('、')}。可以到「旅程設定」再放一次。</p>
      )}
      <Link className="btn main" href={`/trip?id=${trip.tripId}`}>看行程</Link>
    </main>
  )
}
