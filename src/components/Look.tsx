'use client'
import { useEffect, useState } from 'react'
import { explain, savePhoto } from '@/lib/client'
import { REMINDERS, type CalEvent } from '@/lib/events'
import { COLORS, fallback, MOST_CATEGORIES, THEMES, type Category, type Color, type Prefs, type Theme } from '@/lib/prefs'
import { Ask } from './Ask'
import { Drop } from './kit'
import { paint } from './prefs'

type Save = (p: Prefs) => Promise<void>

/** 新行程預設什麼時候提醒 */
export function DefaultReminders({ prefs, onSave }: { prefs: Prefs; onSave: Save }) {
  const [error, setError] = useState('')
  const [open, setOpen] = useState('')
  const line = (name: string, key: 'remind' | 'remind_all_day', options: [number, string][]) => (
    <Drop label={name} items={[['', '不提醒'], ...options.map(([m, n]): [string, string] => [String(m), n])]} value={String(prefs[key] ?? '')} open={open === key} onOpen={() => setOpen(open === key ? '' : key)}
      onPick={(m) => { setOpen(''); setError(''); onSave({ ...prefs, [key]: m === '' ? null : Number(m) }).catch((x) => setError(explain(x))) }} />
  )
  return (
    <>
      <div className="group">
        {line('有時間的行程', 'remind', REMINDERS.timed)}
        {line('全天行程', 'remind_all_day', REMINDERS.allDay)}
      </div>
      <p className="note">用在之後新增的行程，已經有的不會變。</p>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}

/** 分類的名稱、顏色、增加和刪除。按「儲存分類」才會生效 */
export function Categories({ prefs, events, onSave }: { prefs: Prefs; events: CalEvent[]; onSave: Save }) {
  const [list, setList] = useState(prefs.categories)
  const [open, setOpen] = useState<string | null>(null)
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => setList(prefs.categories), [prefs.categories])
  const change = (next: Category[]) => { setList(next); setMessage(''); setError(''); setSure(false) }
  const edit = (id: string, o: Partial<Category>) => change(list.map((c) => (c.id === id ? { ...c, ...o } : c)))
  const add = () => {
    const free = (Object.keys(COLORS) as Color[]).find((c) => !list.some((x) => x.color === c)) ?? 'gray'
    change([...list, { id: crypto.randomUUID().slice(0, 8), name: '', color: free }])
  }
  const lost = events.filter((e) => !list.some((c) => c.id === e.category)).length
  async function save() {
    const categories = list.map((c) => ({ ...c, name: c.name.trim() }))
    if (categories.some((c) => !c.name)) return setError('每個分類都要有名稱。')
    if (new Set(categories.map((c) => c.name)).size < categories.length) return setError('分類的名稱不能重複。')
    if (lost && !sure) return setSure(true)
    setBusy(true)
    try {
      await onSave({ ...prefs, categories })
      setMessage('已儲存。桌面小工具下次更新時會跟著變。')
      setSure(false)
      setOpen(null)
    } catch (e) { setError(explain(e)) }
    setBusy(false)
  }
  return (
    <>
      <ul className="cats">
        {list.map((c, i) => (
          <li key={c.id}>
            <button type="button" className="swatch tone" style={paint(c.color)} aria-label={`${c.name || '新分類'}的顏色：${COLORS[c.color].name}`} aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)} />
            <input aria-label={`第 ${i + 1} 個分類的名稱`} placeholder="名稱，例如「孩子」" maxLength={8} value={c.name} onChange={(e) => edit(c.id, { name: e.target.value })} />
            <button type="button" className="remove" aria-label={`刪除分類 ${c.name}`} disabled={list.length < 2} onClick={() => change(list.filter((x) => x.id !== c.id))}>✕</button>
            {open === c.id && (
              <div className="colors" role="radiogroup" aria-label="顏色">
                {(Object.keys(COLORS) as Color[]).map((k) => <button type="button" key={k} role="radio" aria-checked={c.color === k} aria-label={COLORS[k].name} className="swatch tone" style={paint(k)} onClick={() => edit(c.id, { color: k })} />)}
              </div>
            )}
          </li>
        ))}
      </ul>
      {list.length < MOST_CATEGORIES && <button type="button" className="copy" onClick={add}>增加分類</button>}
      {error && <p className="error" role="alert">{error}</p>}
      {sure && lost > 0
        ? <Ask text={`有 ${lost} 個行程的分類被刪掉了，會改成「${fallback(list).name}」。要儲存嗎？`}>
            <button type="button" className="strong" disabled={busy} onClick={save}>儲存</button>
            <button type="button" onClick={() => change(prefs.categories)}>不要改</button>
          </Ask>
        : JSON.stringify(list) !== JSON.stringify(prefs.categories) && <button type="button" className="main" disabled={busy} onClick={save}>{busy ? '儲存中' : '儲存分類'}</button>}
      {message && <p className="note" role="status">{message}</p>}
    </>
  )
}

/** 一週從哪天開始、配色、背景照片 */
export function Look({ prefs, photo, onSave, onPhoto }: { prefs: Prefs; photo: string | null; onSave: Save; onPhoto: (url: string | null) => void }) {
  const [error, setError] = useState('')
  const save = (o: Partial<Prefs>) => { setError(''); onSave({ ...prefs, ...o }).catch((e) => setError(explain(e))) }
  const pick = (file: File | null) => { setError(''); savePhoto(file).then(onPhoto).catch(() => setError('這張照片打不開，請換一張。')) }
  return (
    <>
      <div className="group">
        <label className="line">一週從週一開始<input type="checkbox" className="switch" role="switch" checked={prefs.monday} onChange={(e) => save({ monday: e.target.checked })} /></label>
      </div>
      <div className="themes" role="radiogroup" aria-label="主題顏色">
        {(Object.keys(THEMES) as Theme[]).map((t) => (
          <button type="button" key={t} role="radio" aria-checked={prefs.theme === t} data-theme={t} onClick={() => save({ theme: t })}><i aria-hidden="true">{new Date().getDate()}</i>{THEMES[t]}</button>
        ))}
      </div>
      <div className="pair">
        <label className="copy file">{photo ? '換一張背景照片' : '用照片當背景'}<input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pick(f) }} /></label>
        {photo && <button type="button" className="copy" onClick={() => pick(null)}>拿掉照片</button>}
      </div>
      <p className="note">照片只存在這台裝置，不會上傳。</p>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}
