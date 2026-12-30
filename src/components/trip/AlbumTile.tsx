import { type FormEvent, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { albumProblem, isNas, tidyAlbum, uploadProblem } from '@/lib/album'
import { useTripContext } from './context'

/** 共用相簿：照片放在別的地方，這裡只存連結 */
export function AlbumTile() {
  const { view, connected } = useTripContext()
  const [open, setOpen] = useState(false)
  const { album, upload } = view.trip
  return (
    <section className="tile photos" aria-label="共用相簿">
      <Sticker id="mountain" size={44} />
      <div>
        <h2>共用相簿</h2>
        <p>{album ? '大家的照片放一起' : '貼上相簿的連結'}</p>
      </div>
      <span className="row">
        {album && <a className="btn dark" href={album} target="_blank" rel="noopener noreferrer" aria-label="打開共用相簿">{upload ? '看照片' : '打開'}</a>}
        {upload && <a className="btn dark up" href={upload} target="_blank" rel="noopener noreferrer">上傳照片</a>}
        <button type="button" className="btn" disabled={!connected} aria-label={album ? '改共用相簿的連結' : '放共用相簿的連結'} onClick={() => setOpen(true)}>{album ? '改' : '放連結'}</button>
      </span>
      {open && <AlbumSheet onClose={() => setOpen(false)} />}
    </section>
  )
}

function AlbumSheet({ onClose }: { onClose(): void }) {
  const { view, dispatch, notify } = useTripContext()
  const { album: old = '', upload: oldUpload = '' } = view.trip
  const [url, setUrl] = useState(old)
  const [upload, setUpload] = useState(oldUpload)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(next: string) {
    // 別的相簿本來就能直接加照片，用不到上傳的連結
    const send = isNas(next) ? upload : ''
    const wrong = albumProblem(next) || uploadProblem(send, next)
    if (wrong) return setError(wrong)
    setBusy(true)
    const done = await dispatch({ t: 'trip.update', patch: { ...(tidyAlbum(next) !== old && { album: tidyAlbum(next) }), ...(tidyAlbum(send) !== oldUpload && { upload: tidyAlbum(send) }) } })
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
        {isNas(url) && (
          <label className="field">
            <span>上傳照片的連結</span>
            <input value={upload} inputMode="url" autoCapitalize="none" autoComplete="off" maxLength={450} placeholder="可以不填" onChange={(e) => (setUpload(e.target.value), setError(''))} />
          </label>
        )}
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
          <li>複製連結（ug.link 開頭），貼在上面。這條連結只能看和下載。</li>
          <li>要讓大家也能加照片：在「照片」按「＋」，選「邀請朋友上傳」，新增至同一本相簿，再把那條連結貼到「上傳照片的連結」。</li>
        </ol>
        <p className="note">這趟旅程的每個人，包含朋友，都會看到這些連結。</p>
        {old && <button type="button" className="btn" disabled={busy} onClick={() => save('')}>拿掉連結</button>}
        <button className="btn main" disabled={busy || !url.trim() || (tidyAlbum(url) === old && (!isNas(url) || tidyAlbum(upload) === oldUpload))}>存起來</button>
      </form>
    </Sheet>
  )
}
