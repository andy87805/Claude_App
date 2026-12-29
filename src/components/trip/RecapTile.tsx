import { useEffect, useId, useMemo, useState } from 'react'
import { colorOf } from '@/components/Avatar'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { giveFile } from '@/lib/backup'
import { recapOf, recapText } from '@/lib/recap'
import { drawRecap } from '@/lib/recapImage'
import { rangeText } from '@/lib/text'
import { useToday } from '@/lib/useToday'
import { flagsOf } from '@/lib/zones'
import { useTripContext } from './context'

/** 最後一天開始，可以把整趟做成一張圖 */
export function RecapTile() {
  const { view } = useTripContext()
  const title = useId()
  const [open, setOpen] = useState(false)
  const today = useToday(view.trip.tz)
  if (today < view.trip.endDate) return null
  return (
    <section className="tile recap" aria-labelledby={title}>
      <Sticker id="mountain" size={56} />
      <div>
        <h2 id={title}>旅行回顧</h2>
        <p>{recapText(recapOf(view))}</p>
      </div>
      <button type="button" className="btn dark" onClick={() => setOpen(true)}>做成一張圖</button>
      {open && <RecapSheet onClose={() => setOpen(false)} />}
    </section>
  )
}

function RecapSheet({ onClose }: { onClose(): void }) {
  const { view, avatars } = useTripContext()
  const recap = useMemo(() => recapOf(view), [view])
  const [cost, setCost] = useState(false)
  const [image, setImage] = useState<{ file: File; url: string } | null>(null)
  const [failed, setFailed] = useState(false)
  // 先畫好，按下去才能馬上打開分享選單
  useEffect(() => {
    let on = true
    let url = ''
    const { trip, members } = view
    setImage(null)
    setFailed(false)
    drawRecap({ name: trip.name, when: rangeText(trip.startDate, trip.endDate), tz: trip.tz, flags: flagsOf(trip) }, recap, members.map((m) => ({ name: m.name, color: colorOf(m.id), src: avatars[m.id] })), cost)
      .then((blob) => {
        if (!on) return
        url = URL.createObjectURL(blob)
        const name = trip.name.replace(/[\\/:*?"<>|]/g, ' ').trim() || '旅程'
        setImage({ url, file: new File([blob], `${name}.png`, { type: 'image/png' }) })
      })
      .catch(() => on && setFailed(true))
    return () => {
      on = false
      URL.revokeObjectURL(url)
    }
  }, [view, recap, avatars, cost])
  const share = typeof navigator !== 'undefined' && matchMedia('(pointer: coarse)').matches && image && navigator.canShare?.({ files: [image.file] })
  return (
    <Sheet title="旅行回顧" onClose={onClose}>
      <div className="stack scrolls">
        {image ? <img className="recap-image" src={image.url} alt={`${view.trip.name}：${recapText(recap)}${cost ? `，大家一共花了 ${recap.cost}` : ''}`} /> : <div className="recap-image" />}
        {!image && <p className="note" role="status">{failed ? '圖做不出來，關掉再試一次。' : '畫圖中…'}</p>}
        {recap.cost && (
          <div className="switches">
            <label className="switch">
              <span><b>寫上花了多少錢</b><small>傳給朋友前可以關掉</small></span>
              <input type="checkbox" role="switch" checked={cost} onChange={(e) => setCost(e.target.checked)} />
            </label>
          </div>
        )}
        <button type="button" className="btn main" disabled={!image} onClick={() => image && void giveFile(image.file)}>{share ? '分享這張圖' : '存成圖片'}</button>
      </div>
    </Sheet>
  )
}
