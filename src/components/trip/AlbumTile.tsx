import { type FormEvent, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { albumProblem, tidyAlbum } from '@/lib/album'
import { useTripContext } from './context'

/** 共用相簿：照片放在別的地方，這裡只存連結 */
export function AlbumTile() {
  const { view, connected } = useTripContext()
  const [open, setOpen] = useState(false)
  const { album } = view.trip
  return (
    <section className="tile photos" aria-label="共用相簿">
      <Sticker id="mountain" size={44} />
      <div>
        <h2>共用相簿</h2>
        <p>{album ? '大家的照片放一起' : '貼上相簿的連結'}</p>
      </div>
      <span className="row">
        {album && <a className="btn dark" href={album} target="_blank" rel="noopener noreferrer" aria-label="打開共用相簿">打開</a>}
        <button type="button" className="btn" disabled={!connected} aria-label={album ? '改共用相簿的連結' : '放共用相簿的連結'} onClick={() => setOpen(true)}>{album ? '改' : '放連結'}</button>
      </span>
      {open && <AlbumSheet onClose={() => setOpen(false)} />}
    </section>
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
    const done = await dispatch({ t: 'trip.update', patch: { album: tidyAlbum(next) } })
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
        <h3>Google 相簿、iPhone</h3>
        <ol className="tips">
          <li>開一本共享相簿，打開讓大家都能加照片。iPhone 要再打開「公開網站」。</li>
          <li>複製分享連結，貼在上面。</li>
        </ol>
        <h3>綠聯 NAS</h3>
        <ol className="tips">
          <li>在「控制面板」的「遠端存取」打開 UGREENlink。</li>
          <li>在「照片」裡對相簿按「分享」，選外部分享，有效期選永久。</li>
          <li>複製連結（ug.link 開頭），貼在上面。這個連結只能看和下載，不能加照片。</li>
        </ol>
        <p className="note">這趟旅程的每個人，包含朋友，都會看到這個連結。</p>
        {old && <button type="button" className="btn" disabled={busy} onClick={() => save('')}>拿掉連結</button>}
        <button className="btn main" disabled={busy || !url.trim() || url.trim() === old}>存起來</button>
      </form>
    </Sheet>
  )
}
