import { type FormEvent, useEffect, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { albumProblem } from '@/lib/album'
import { calendarLink } from '@/lib/api'
import { errorText } from '@/lib/text'
import { useTripContext } from './context'

/** 手機行事曆和共用相簿：都是打開別的 APP */
export function ExtrasTile() {
  const { view, connected } = useTripContext()
  const [open, setOpen] = useState<'calendar' | 'album' | null>(null)
  const { album } = view.trip
  const close = () => setOpen(null)
  return (
    <section className="tile extras" aria-label="行事曆和相簿">
      <h2>行事曆和相簿</h2>
      <ul>
        <li>
          <Sticker id="memo" size={44} />
          <span><b>手機行事曆</b><small>航班、交通和住宿</small></span>
          <button type="button" className="btn" disabled={!connected} aria-label="加到手機行事曆" onClick={() => setOpen('calendar')}>加入</button>
        </li>
        <li>
          <Sticker id="mountain" size={44} />
          <span><b>共用相簿</b><small>{album ? '大家的照片放一起' : '貼上相簿的連結'}</small></span>
          {album
            ? <span className="row"><a className="btn dark" href={album} target="_blank" rel="noopener noreferrer" aria-label="打開共用相簿">打開</a><button type="button" className="btn" disabled={!connected} aria-label="改共用相簿的連結" onClick={() => setOpen('album')}>改</button></span>
            : <button type="button" className="btn" disabled={!connected} aria-label="放共用相簿的連結" onClick={() => setOpen('album')}>放連結</button>}
        </li>
      </ul>
      {open === 'calendar' && <CalendarSheet onClose={close} />}
      {open === 'album' && <AlbumSheet onClose={close} />}
    </section>
  )
}

/** iPad 會說自己是 Mac，兩種都用同一個行事曆 */
const isApple = () => /iPhone|iPad|Macintosh/.test(navigator.userAgent)

function CalendarSheet({ onClose }: { onClose(): void }) {
  const { view } = useTripContext()
  const [token, setToken] = useState<string | null>(null)
  const [say, setSay] = useState('準備中…')
  useEffect(() => {
    let on = true
    calendarLink(view.trip.id).then((t) => on && (setToken(t), setSay('')), (e) => on && setSay(errorText(e)))
    return () => {
      on = false
    }
  }, [view.trip.id])
  const path = `${location.host}/api/calendar/${token}`
  const web = `webcal://${path}`
  return (
    <Sheet title="加到手機行事曆" onClose={onClose}>
      <div className="stack scrolls">
        <p>會放進你搭的航班、有時間的交通，和每一晚的住宿。訂位代號和備註不會放進去。</p>
        {!token && <p className="note" role="status">{say}</p>}
        {token && (isApple() ? (
          <>
            <a className="btn main" href={web}>加到 iPhone 行事曆</a>
            <p className="note">跳出來時按「訂閱」。之後這裡改了行程，行事曆會自己跟著改，不過可能要等幾小時。</p>
          </>
        ) : (
          <>
            <a className="btn main" href={`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(web)}`} target="_blank" rel="noopener noreferrer">加到 Google 行事曆</a>
            <p className="note">之後這裡改了行程，行事曆會自己跟著改，不過可能要等到隔天。手機上打不開的話，用電腦打開這一頁再按。</p>
            <a className="btn" href={`/api/calendar/${token}?save`} download>下載行事曆檔</a>
            <p className="note">下載的檔案打開後加進行事曆，之後改了行程不會跟著改。</p>
          </>
        ))}
        {token && <p className="note">這個連結是你自己的，不要傳給別人。</p>}
      </div>
    </Sheet>
  )
}

function AlbumSheet({ onClose }: { onClose(): void }) {
  const { view, dispatch, notify } = useTripContext()
  const old = view.trip.album ?? ''
  const [url, setUrl] = useState(old)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(next: string) {
    const wrong = albumProblem(next)
    if (wrong) return setError(wrong)
    setBusy(true)
    const done = await dispatch({ t: 'trip.update', patch: { album: next.trim() } })
    setBusy(false)
    if (done === 'rejected') return
    notify(next.trim() ? '共用相簿放好了' : '共用相簿的連結拿掉了')
    onClose()
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void save(url)
  }
  return (
    <Sheet title="共用相簿" onClose={onClose}>
      <form className="stack scrolls" onSubmit={submit}>
        <label className="field">
          <span>相簿的分享連結</span>
          <input value={url} inputMode="url" autoCapitalize="none" autoComplete="off" maxLength={450} placeholder="https://photos.app.goo.gl/…" aria-invalid={Boolean(error)} onChange={(e) => (setUrl(e.target.value), setError(''))} />
        </label>
        {error && <p className="note warn" role="alert">{error}</p>}
        <ol className="tips">
          <li>在 Google 相簿或 iPhone 的照片裡，開一本共享相簿。</li>
          <li>打開讓大家都能加照片。iPhone 要再打開「公開網站」。</li>
          <li>複製分享連結，貼在上面。</li>
        </ol>
        <p className="note">這趟旅程的每個人，包含朋友，都會看到這個連結。</p>
        {old && <button type="button" className="btn" disabled={busy} onClick={() => save('')}>拿掉連結</button>}
        <button className="btn main" disabled={busy || !url.trim() || url.trim() === old}>存起來</button>
      </form>
    </Sheet>
  )
}
