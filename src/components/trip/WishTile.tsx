import { type FormEvent, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { isComposingKey } from '@/lib/ime'
import { calm, play, SPRING } from '@/lib/motion'
import { localDate } from '@/lib/next'
import { dayStops } from '@/lib/ops'
import { rankAt } from '@/lib/rank'
import { shortDate } from '@/lib/stays'
import { guessSticker } from '@/lib/stickers'
import type { At, Wish } from '@/lib/types'
import { useNear } from '@/lib/useNear'
import { type NearDay, nearDays, wishesLeft } from '@/lib/wishes'
import { useTripContext } from './context'
import { PlacePicker } from './PlacePicker'
import { DateBlock } from './TripDays'
import { useAddStop } from './useAddStop'

const FIRST = 3
/** 和資料庫的上限一樣 */
const MAX_WISHES = 100

/** 想去清單：先說想去，之後再決定哪一天 */
export function WishTile() {
  const { view, editable, notify } = useTripContext()
  const [all, setAll] = useState(false)
  const [adding, setAdding] = useState(false)
  const [placing, setPlacing] = useState<string | null>(null)
  const list = wishesLeft(view)
  const chosen = list.find((w) => w.id === placing)
  return (
    <section className="tile wish" aria-label="想去清單">
      <header className="tile-head">
        <h2>想去清單</h2>
        {list.length > 0 && <span className="pill">{list.length} 個還沒排</span>}
      </header>
      {list.length === 0 && <p>看到想去的地方先加進來，全家一起按愛心，之後再決定哪一天去。</p>}
      {list.length > 0 && <ul>{(all ? list : list.slice(0, FIRST)).map((w) => <Row key={w.id} wish={w} onPlace={() => setPlacing(w.id)} />)}</ul>}
      {list.length > FIRST && <button type="button" className="btn more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? `只看前 ${FIRST} 個` : `看全部 ${list.length} 個`}</button>}
      <button type="button" className="btn dark" disabled={!editable} onClick={() => ((view.wishes?.length ?? 0) >= MAX_WISHES ? notify(`清單最多放 ${MAX_WISHES} 個`) : setAdding(true))}>加一個想去的地方</button>
      {adding && <AddWish onClose={() => setAdding(false)} onAdded={() => setAll(true)} />}
      {chosen && <ChooseDay wish={chosen} onClose={() => setPlacing(null)} />}
    </section>
  )
}

function Row({ wish, onPlace }: { wish: Wish; onPlace(): void }) {
  const { view, avatars, editable, dispatch } = useTripContext()
  const on = wish.likes.includes(view.me)
  const nearest = nearDays(view, wish, localDate(view.trip.tz)).find((r) => r.best)
  // 客人看不到沒去的家人是誰，只算在數字裡
  const people = [...view.members, ...(view.away ?? [])]
  const fans = wish.likes.flatMap((id) => people.find((m) => m.id === id) ?? [])
  return (
    <li aria-label={wish.name}>
      <Sticker id={guessSticker(wish.name)} size={50} />
      <span>
        <b>{wish.name}</b>
        {nearest && <small>離 {shortDate(nearest.day.date)} 的住宿最近</small>}
      </span>
      <button type="button" className={on ? 'heart on' : 'heart'} aria-pressed={on} aria-label={`我也想去${wish.name}，${wish.likes.length} 個人想去`} disabled={!editable} onClick={(e) => {
        if (!on && !calm()) play(e.currentTarget.querySelector('svg')!, [{ transform: 'scale(.6)' }, { transform: 'scale(1.35) rotate(-10deg)' }, { transform: 'none' }], { duration: 420, easing: SPRING })
        void dispatch({ t: 'wish.like', id: wish.id, on: !on })
      }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5C5 15.5 2.5 12 2.5 8.3A5 5 0 0 1 12 6.2a5 5 0 0 1 9.5 2.1c0 3.7-2.5 7.2-9.5 12.2z" strokeLinejoin="round" /></svg>
        {wish.likes.length}
      </button>
      <div className="foot">
        <span className="riders">{fans.map((m) => <span key={m.id}><Avatar memberId={m.id} name={m.name} src={avatars[m.id]} size={32} /><span className="sr">{m.name}</span></span>)}</span>
        <button type="button" className="btn" disabled={!editable} onClick={onPlace}>排進哪一天</button>
      </div>
    </li>
  )
}

function AddWish({ onClose, onAdded }: { onClose(): void; onAdded(): void }) {
  const { view, dispatch, notify } = useTripContext()
  const [text, setText] = useState('')
  const [picking, setPicking] = useState(false)
  const near = useNear(view.days[0]!.id, view.stops.filter((s) => !s.deleted)) ?? null
  const name = text.trim()

  const save = (at?: At) => {
    void dispatch({ t: 'wish.add', id: crypto.randomUUID(), name, ...(at && { at }) })
    onAdded()
    onClose()
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name) return
    if (wishesLeft(view).some((w) => w.name === name)) {
      notify(`「${name}」已經在清單裡了`)
      return onClose()
    }
    setPicking(true)
  }
  return (
    <Sheet title="加一個想去的地方" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label className="field">
          <span>名稱</span>
          <input value={text} maxLength={40} placeholder="例如：淺草寺、想吃的拉麵店" autoComplete="off" autoFocus required
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && isComposingKey(e) && e.preventDefault()} />
        </label>
        <p className="note">下一步選好位置，就能看出排哪一天最順路。</p>
        <button className="btn main" disabled={!name}>下一步：選位置</button>
      </form>
      {picking && (
        <PlacePicker title={`想去哪一個「${name}」？`} name={name} sticker={guessSticker(name)} near={near} wide action="加入清單"
          onPick={(at) => save(at)} onSkip={() => save()} onClose={() => setPicking(false)} />
      )}
    </Sheet>
  )
}

const kmText = (km: number) => (km < 1 ? '不到 1 公里' : `${Math.round(km)} 公里`)

function ChooseDay({ wish, onClose }: { wish: Wish; onClose(): void }) {
  const { view, dispatch, notify } = useTripContext()
  const addStop = useAddStop()
  const [asking, setAsking] = useState(false)
  const rows = nearDays(view, wish, localDate(view.trip.tz))
  const measured = rows.some((r) => r.km !== null)

  const place = ({ day, index }: NearDay) => {
    const stops = dayStops(view, day.id)
    void addStop({
      t: 'stop.add', wish: wish.id, ...(wish.lat !== null && wish.lon !== null && { at: { lat: wish.lat, lon: wish.lon, pinned: wish.pinned } }),
      stop: { id: crypto.randomUUID(), dayId: day.id, rank: rankAt(stops, stops.length), name: wish.name, placeId: null, stayMin: 60, fixedMin: null, sticker: guessSticker(wish.name), note: '', kind: 'place' },
    })
    onClose()
    notify(`「${wish.name}」排進第 ${index + 1} 天了`)
  }
  return (
    <Sheet title={`「${wish.name}」排哪一天？`} onClose={onClose}>
      <p className="note">{measured ? '離那天住的地方越近，排越上面。距離是直線。' : wish.lat === null ? '這個地方沒有選位置，所以照日期排。' : '住宿還沒有位置，所以照日期排。'}</p>
      <ul className="choose" aria-label="可以排的日子">
        {rows.map((r) => (
          <li key={r.day.id}>
            <button type="button" className={r.best ? 'best' : undefined} onClick={() => place(r)}>
              <DateBlock day={r.day} index={r.index} />
              <span><b>{r.stay?.name ?? '還沒有住宿'}</b> <small>{r.stops.map((s) => s.name).join('、') || '那天還是空的'}</small></span>
              {r.km !== null && <strong>{kmText(r.km)}</strong>}
            </button>
          </li>
        ))}
      </ul>
      {(view.family || wish.memberId === view.me) && <button type="button" className="btn" onClick={() => setAsking(true)}>不去了，從清單拿掉</button>}
      {asking && (
        <ConfirmDialog title={`拿掉「${wish.name}」？`} action="拿掉" onClose={() => setAsking(false)} onConfirm={() => {
          void dispatch({ t: 'wish.remove', id: wish.id })
          onClose()
        }}>
          <p>大家按的愛心也會一起不見。</p>
        </ConfirmDialog>
      )}
    </Sheet>
  )
}
