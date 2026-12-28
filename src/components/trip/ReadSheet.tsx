import { type FormEvent, type MouseEvent, useEffect, useRef, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { askReading } from '@/lib/api'
import { already, checkOut, dateHint, dayOf, isPlan, MAX_TEXT, type ReadFlight, type ReadPlan, type ReadStay } from '@/lib/reading'
import { MAX_PHOTOS, readable } from '@/lib/shots'
import { shortDate } from '@/lib/stays'
import { toTime } from '@/lib/text'
import { useTripContext } from './context'
import { EditPlan, ReadPlans } from './ReadPlans'
import { StayForm } from './StayForm'
import { StopForm } from './StopForm'

const WHY = {
  off: '自動填還沒開通，請先自己填。',
  denied: '只有這趟旅程的家人可以用。',
  bad: '內容太多了，分成幾次貼。',
  quota: '今天的免費次數用完了，明天早上 8 點後再試，或先自己填。',
  failed: '現在讀不到，等一下再按一次，或先自己填。',
}

type Booking = ReadFlight | ReadStay
const titleOf = (item: Booking) => (item.kind === 'stay' ? item.name : [item.no, [item.from, item.to].filter(Boolean).join('到')].filter(Boolean).join(' '))
const whenOf = (item: Booking) => {
  if (!item.date) return '沒看到日期'
  if (item.kind === 'stay') return item.nights ? `${shortDate(item.date)} 到 ${shortDate(checkOut(item)!)}，${item.nights} 晚` : `${shortDate(item.date)} 入住`
  return `${shortDate(item.date)}${item.start === null ? '' : ` ${toTime(item.start)}`}${item.end === null ? '' : ` 到 ${toTime(item.end)}`}`
}

/** 打開自動填的按鈕，放在新增行程和新增住宿最上面 */
export const ReadButton = ({ onClick }: { onClick(): void }) => (
  <button type="button" className="btn read-button" onClick={onClick}><span>貼上或拍照，自動填</span><small>航班、住宿、行程都可以</small></button>
)

/** 「旅程」裡的一格。加完留在總覽，下面每一天就看得到。客人不能用 */
export function ReadTile() {
  const { view } = useTripContext()
  const [open, setOpen] = useState(false)
  if (!view.family) return null
  return (
    <>
      <button type="button" className="tile album read-tile" onClick={() => setOpen(true)}>
        <Sticker id="airport" />
        <span><b>自動填行程</b>航班、住宿、景點，貼文字或選照片</span>
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && <ReadSheet dayId={view.days[0]!.id} onClose={() => setOpen(false)} />}
    </>
  )
}

/** parts 是縮小、切開後要送去讀的；url 是原本的照片，給人看的 */
type Shot = { url: string; parts: string[] }

type Props = { dayId: string; onClose(): void; onAdded?(dayId: string): void }

/** 貼上文字或照片，讀出航班、住宿和行程。航班和住宿打開表單看過才加入；行程勾好一次加入 */
export function ReadSheet({ dayId, onClose, onAdded }: Props) {
  const { view, connected } = useTripContext()
  const [text, setText] = useState('')
  const [photos, setPhotos] = useState<Shot[]>([])
  const [zoom, setZoom] = useState<Shot | null>(null)
  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [items, setItems] = useState<Booking[]>([])
  const [plans, setPlans] = useState<ReadPlan[]>([])
  const [editing, setEditing] = useState<{ item: ReadPlan; save(next: ReadPlan): void } | null>(null)
  const [open, setOpen] = useState<Booking | null>(null)
  const [done, setDone] = useState<Booking[]>([])
  const [last, setLast] = useState<string | null>(null)

  /** 全部加完、關掉才換到那一天；先換的話這一頁會跟著不見 */
  function close() {
    onClose()
    if (last) onAdded?.(last)
  }

  async function add(files: File[]) {
    const room = MAX_PHOTOS - photos.length
    setMessage(files.length > room ? `一次最多 ${MAX_PHOTOS} 張，其他的下次再讀。` : '')
    for (const file of files.slice(0, room)) {
      try {
        const parts = await readable(file)
        const url = URL.createObjectURL(file)
        urls.current.push(url)
        setPhotos((old) => [...old, { url, parts }])
      } catch {
        setMessage('這張照片打不開，換一張或改用截圖。')
      }
    }
  }

  function drop(shot: Shot) {
    setPhotos((old) => old.filter((p) => p !== shot))
    setZoom(null)
  }

  async function read(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage('')
    setItems([])
    setPlans([])
    setDone([])
    const answer = await askReading(view.trip.id, text, photos.flatMap((p) => p.parts))
    setBusy(false)
    if (!answer.ok) return setMessage(WHY[answer.why])
    setItems(answer.items.filter((i) => !isPlan(i)))
    setPlans(answer.items.filter(isPlan))
    if (answer.items.length === 0) setMessage('沒有讀到航班、住宿或行程。換一張清楚一點的照片，或多貼一點文字。')
  }

  const rows = items.map((item) => ({ item, added: done.includes(item), old: already(view, item) }))
  const fresh = rows.filter((r) => !r.added && !r.old).length
  const form = open && {
    dayId: dayOf(view.days, open)?.id ?? dayId, hint: dateHint(view.days, open), onClose: () => setOpen(null),
    onAdded: (id: string) => {
      setDone((old) => [...old, open])
      setLast(id)
    },
  }

  return (
    <Sheet title="自動填" onClose={close}>
      <form className="stack reading" onSubmit={read}>
        <label className="field">
          <span>貼上文字</span>
          <textarea rows={5} maxLength={MAX_TEXT} value={text} placeholder="訂房信、機票、行程表，或 LINE 上的訊息" onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
              if (files.length === 0) return
              e.preventDefault()
              void add(files)
            }} />
        </label>
        <div className="shots">
          {photos.map((shot, i) => (
            <div key={shot.url}>
              <button type="button" aria-label={`放大第 ${i + 1} 張`} onClick={() => setZoom(shot)}><img src={shot.url} alt="" /></button>
              <button type="button" className="drop" aria-label={`拿掉第 ${i + 1} 張`} onClick={() => drop(shot)}>
                <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#14161d" /><path d="M7.5 7.5l9 9m0-9l-9 9" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></svg>
              </button>
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <label className="btn file">加照片或截圖
              <input type="file" accept="image/*" multiple onChange={(e) => {
                const files = [...(e.target.files ?? [])]
                e.target.value = ''
                void add(files)
              }} />
            </label>
          )}
        </div>
        <p className="note">內容會交給 Cloudflare 的 AI 讀，讀完不留。護照和信用卡號碼不用貼。</p>
        {message && <p className="note warn" role="status">{message}</p>}
        {items.length > 0 && (
          <section className="stack" aria-label="讀到的航班和住宿">
            <h3>{fresh ? `${fresh} 筆航班和住宿，點開看過再加入` : done.length ? '航班和住宿都加好了' : '航班和住宿都已經有了'}</h3>
            <ul className="found">
              {rows.map(({ item, added, old }) => {
                const hint = dateHint(view.days, item)
                return (
                  <li key={JSON.stringify(item)}>
                    <button type="button" disabled={added || old !== null} onClick={() => setOpen(item)}>
                      <Sticker id={item.kind === 'stay' ? 'hotel' : 'airport'} size={46} />
                      <span>
                        <b>{titleOf(item)}</b>
                        <small>{whenOf(item)}</small>
                        <span className="tags">
                          {added ? <i className="paid">加好了</i> : old ? <i className={old === 'differs' ? 'unpaid' : ''}>{old === 'same' ? '已經有了' : item.kind === 'stay' ? '已經有了，但天數不一樣' : '已經有了，但時間不一樣'}</i> : hint && <i className="unpaid">{item.date ? '不在這趟的日期裡' : '要選日期'}</i>}
                        </span>
                      </span>
                      {!added && !old && <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
        {plans.length > 0 && <ReadPlans plans={plans} onEdit={(item, save) => setEditing({ item, save })} onAdded={(id) => id && setLast((old) => old ?? id)} />}
        <button className={items.length || plans.length ? 'btn' : 'btn main'} disabled={busy || !connected || (!text.trim() && photos.length === 0)}>{busy ? '讀取中…' : items.length || plans.length ? '重新讀取' : '開始讀取'}</button>
      </form>
      {zoom && <Zoom shot={zoom} title={`第 ${photos.indexOf(zoom) + 1} 張照片`} onDrop={() => drop(zoom)} onClose={() => setZoom(null)} />}
      {editing && <EditPlan item={editing.item} onSave={editing.save} onClose={() => setEditing(null)} />}
      {open?.kind === 'flight' && <StopForm key={JSON.stringify(open)} {...form!} start="flight" draft={open} />}
      {open?.kind === 'stay' && <StayForm key={JSON.stringify(open)} {...form!} draft={open} />}
    </Sheet>
  )
}

/** 放大檢查照片。先是跟畫面一樣寬，點一下放大到點的位置，再點一下縮回來 */
function Zoom({ shot, title, onDrop, onClose }: { shot: Shot; title: string; onDrop(): void; onClose(): void }) {
  const [big, setBig] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const spot = useRef({ x: 0.5, y: 0, left: 0, top: 0 })
  function toggle(e: MouseEvent<HTMLButtonElement>) {
    const img = e.currentTarget.getBoundingClientRect()
    const view = box.current!.getBoundingClientRect()
    // 用鍵盤按的沒有位置，放大正中間最上面
    spot.current = e.detail ? { x: (e.clientX - img.left) / img.width, y: (e.clientY - img.top) / img.height, left: e.clientX - view.left, top: e.clientY - view.top } : { x: 0.5, y: 0, left: view.width / 2, top: 0 }
    setBig(!big)
  }
  useEffect(() => {
    const { x, y, left, top } = spot.current
    const el = box.current!
    el.scrollTo(el.scrollWidth * x - left, el.scrollHeight * y - top)
  }, [big])
  return (
    <Sheet title={title} onClose={onClose}>
      <div ref={box} className="photo-zoom" data-near={big}>
        <button type="button" aria-label={big ? '縮小' : '放大'} onClick={toggle}><img src={shot.url} alt="要讀的照片" /></button>
      </div>
      <button type="button" className="btn" onClick={onDrop}>拿掉這張</button>
    </Sheet>
  )
}
