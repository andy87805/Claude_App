import { type FormEvent, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { askReading } from '@/lib/api'
import { already, checkOut, dateHint, dayOf, MAX_TEXT, type ReadItem } from '@/lib/reading'
import { MAX_PHOTOS, readable } from '@/lib/shots'
import { shortDate } from '@/lib/stays'
import { toTime } from '@/lib/text'
import { useTripContext } from './context'
import { StayForm } from './StayForm'
import { StopForm } from './StopForm'

const WHY = {
  off: '自動填還沒開通，請先自己填。',
  denied: '只有這趟旅程的家人可以用。',
  bad: '內容太多了，分成幾次貼。',
  quota: '今天的免費次數用完了，明天早上 8 點後再試，或先自己填。',
  failed: '現在讀不到，等一下再按一次，或先自己填。',
}

const titleOf = (item: ReadItem) => (item.kind === 'stay' ? item.name : [item.no, [item.from, item.to].filter(Boolean).join('到')].filter(Boolean).join(' '))
const whenOf = (item: ReadItem) => {
  if (!item.date) return '沒看到日期'
  if (item.kind === 'stay') return item.nights ? `${shortDate(item.date)} 到 ${shortDate(checkOut(item)!)}，${item.nights} 晚` : `${shortDate(item.date)} 入住`
  return `${shortDate(item.date)}${item.start === null ? '' : ` ${toTime(item.start)}`}${item.end === null ? '' : ` 到 ${toTime(item.end)}`}`
}

type Props = { dayId: string; onClose(): void; onAdded?(dayId: string): void }

/** 貼上訂位文字或照片，讀出航班和住宿。每一筆都打開表單看過才加入，這裡不會直接改行程 */
export function ReadSheet({ dayId, onClose, onAdded }: Props) {
  const { view, connected } = useTripContext()
  const [text, setText] = useState('')
  const [photos, setPhotos] = useState<string[][]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [items, setItems] = useState<ReadItem[]>([])
  const [open, setOpen] = useState<ReadItem | null>(null)
  const [done, setDone] = useState<ReadItem[]>([])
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
        const shot = await readable(file)
        setPhotos((old) => [...old, shot])
      } catch {
        setMessage('這張照片打不開，換一張或改用截圖。')
      }
    }
  }

  async function read(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage('')
    setItems([])
    setDone([])
    const answer = await askReading(view.trip.id, text, photos.flat())
    setBusy(false)
    if (!answer.ok) return setMessage(WHY[answer.why])
    setItems(answer.items)
    if (answer.items.length === 0) setMessage('沒有讀到航班或住宿。換一張清楚一點的照片，或多貼一點文字。')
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
          <textarea rows={5} maxLength={MAX_TEXT} value={text} placeholder="訂房信、機票明細，或 LINE 上的訊息" onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
              if (files.length === 0) return
              e.preventDefault()
              void add(files)
            }} />
        </label>
        <div className="shots">
          {photos.map((shot, i) => (
            <button key={shot[0]} type="button" aria-label={`拿掉第 ${i + 1} 張`} onClick={() => setPhotos(photos.filter((p) => p !== shot))}>
              <img src={shot[0]} alt="" />
              <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#14161d" /><path d="M7.5 7.5l9 9m0-9l-9 9" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></svg>
            </button>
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
          <section className="stack" aria-label="讀到的資料">
            <h3>{fresh ? `${fresh} 筆新的，點開看過再加入` : done.length ? '都加好了' : '這些行程裡都已經有了'}</h3>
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
        <button className={items.length ? 'btn' : 'btn main'} disabled={busy || !connected || (!text.trim() && photos.length === 0)}>{busy ? '讀取中…' : '讀出航班和住宿'}</button>
      </form>
      {open?.kind === 'flight' && <StopForm key={JSON.stringify(open)} {...form!} start="flight" draft={open} />}
      {open?.kind === 'stay' && <StayForm key={JSON.stringify(open)} {...form!} draft={open} />}
    </Sheet>
  )
}
