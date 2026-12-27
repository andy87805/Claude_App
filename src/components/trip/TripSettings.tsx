import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DraftField } from '@/components/DraftField'
import { PicturePicker } from '@/components/PicturePicker'
import { ShareLink } from '@/components/ShareLink'
import { deleteTrip, getInvite, removeGuest, rotateInvite, saveGuest, setGoing } from '@/lib/api'
import { codeOf } from '@/lib/apiError'
import { saveBackup } from '@/lib/backup'
import { calm } from '@/lib/motion'
import { errorText } from '@/lib/text'
import type { SaveResult } from '@/lib/tripStore'
import type { Member } from '@/lib/types'
import { useTripContext } from './context'
import { FoldHead } from './FoldHead'
import { PushSheet } from './PushSheet'
import { TripBasics } from './TripBasics'

type Ask = { title: string; action: string; body: ReactNode; run(): Promise<unknown> }

/** 標題列一直都在，點一下打開、再點一下收合 */
export function TripSettings({ open, onToggle }: { open: boolean; onToggle(open: boolean): void }) {
  const panel = useId()
  const head = useRef<HTMLButtonElement>(null)
  const close = () => {
    onToggle(false)
    head.current!.focus({ preventScroll: true })
    head.current!.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' })
  }
  return (
    <section className={open ? 'tile folds setup open' : 'tile folds setup'} aria-label="旅程設定">
      <FoldHead title="旅程設定" open={open} panel={panel} onToggle={onToggle} ref={head} />
      {open && (
        <div className="stack" id={panel}>
          <Panel />
          <button type="button" className="btn" onClick={close}>收起設定</button>
          {/* 天氣、照片、匯率的授權都要求寫出來源，所以集中放在這裡一行 */}
          <p className="credits">資料來源：<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>、<a href="https://commons.wikimedia.org/" target="_blank" rel="noopener noreferrer">維基共享資源</a>、<a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates By Exchange Rate API</a>、訂房網站</p>
        </div>
      )}
    </section>
  )
}

function Panel() {
  const { view, connected, notify, refresh, avatars } = useTripContext()
  const router = useRouter()
  const { id: tripId, name: tripName } = view.trip
  const family = view.family ?? false
  /** undefined 表示還沒讀到，null 表示還沒產生過 */
  const [invite, setInvite] = useState<string | null | undefined>(undefined)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [busy, setBusy] = useState(false)
  const [push, setPush] = useState(false)
  useEffect(() => {
    // rev：別的家人可能剛換新連結（移除客人時）
    if (family && connected) getInvite(tripId).then(setInvite, () => {})
  }, [family, connected, tripId, view.trip.rev])

  const locked = !connected || busy
  const guests = view.members.filter((m) => m.guest)
  const relatives = [...view.members.filter((m) => !m.guest), ...(view.away ?? [])].sort((a, b) => a.seq - b.seq)
  const isGoing = (m: Member) => view.members.includes(m)
  const goingCount = relatives.filter(isGoing).length

  async function run(work: () => Promise<unknown>): Promise<SaveResult> {
    setBusy(true)
    try {
      await work()
      refresh()
      return 'saved'
    } catch (e) {
      notify(errorText(e))
      return codeOf(e) === 'network' ? 'retry' : 'rejected'
    } finally {
      setBusy(false)
    }
  }

  const askRemove = (m: Member) => setAsk({
    title: `移除${m.name}？`,
    action: '移除',
    body: <p>{m.name}會立刻看不到這趟行程。邀請連結也會一起換新，還沒加入的朋友要重新收一次。</p>,
    run: async () => setInvite(await removeGuest(tripId, m.id)),
  })

  const editor = (m: Member) => (
    <li key={m.id} className="person">
      <PicturePicker memberId={m.id} name={m.name} label={`${m.name}的大頭貼`} src={avatars[m.id]} disabled={locked}
        onPick={(picture) => run(() => saveGuest(tripId, m.id, null, picture))} onError={notify} />
      <DraftField label={`${m.name}的名字`} required value={m.name} maxLength={40} disabled={!connected}
        onCommit={(name) => run(() => saveGuest(tripId, m.id, name, null))} />
      {family && <button type="button" className="btn icon" aria-label={`移除${m.name}`} disabled={locked} onClick={() => askRemove(m)}>✕</button>}
    </li>
  )

  return (
    <>
      <TripBasics />
      {family ? (
        <>
          <h3 id="going">哪些家人去？</h3>
          <div className="who-grid" role="group" aria-labelledby="going">
            {relatives.map((m) => (
              <label key={m.id} className="who">
                <input type="checkbox" checked={isGoing(m)} disabled={locked || (isGoing(m) && goingCount === 1)}
                  onChange={(e) => run(() => setGoing(tripId, m.id, e.target.checked))} />
                <Avatar memberId={m.id} name={m.name} src={avatars[m.id]} size={64} />
                <span>{m.name}</span>
              </label>
            ))}
          </div>
          <p className="note">沒去的家人還是看得到、也能一起排。</p>
          <Link className="btn" href="/family">改家人的名字和大頭貼</Link>

          <h3>邀請朋友</h3>
          <p className="note">朋友點開連結，自己取名字、放大頭貼，只看得到這一趟，也能一起排。</p>
          {guests.length > 0 && <ul className="stack">{guests.map(editor)}</ul>}
          {invite && <ShareLink code={invite} tripName={tripName} />}
          <div className="row">
            {invite === null && (
              <button type="button" className="btn dark" disabled={locked} onClick={() => run(async () => setInvite(await rotateInvite(tripId)))}>產生邀請連結</button>
            )}
            {invite && (
              <button type="button" className="btn" disabled={locked} onClick={() => setAsk({
                title: '換一條新的邀請連結？', action: '換新連結', run: async () => setInvite(await rotateInvite(tripId)),
                body: <p>舊連結會立刻失效。已經加入的朋友不受影響。</p>,
              })}>換新連結</button>
            )}
            <button type="button" className="btn" disabled={locked} onClick={() => setAsk({
              title: `刪除「${tripName}」？`, action: '刪除旅程',
              body: <p>全家和朋友都會看不到這趟行程。30 天內，家人可以在首頁最下面的「最近刪除」救回來。</p>,
              run: async () => {
                await deleteTrip(tripId)
                router.replace('/')
              },
            })}>刪除旅程</button>
          </div>
        </>
      ) : (
        <>
          <h3>我的名字和大頭貼</h3>
          <ul className="stack">{guests.filter((m) => m.id === view.me).map(editor)}</ul>
          <p className="note">邀請朋友和刪除旅程由家人管理。</p>
        </>
      )}

      <h3>手機通知</h3>
      <p className="note">明天的行程、快到時間了、家人改了行程。每支手機自己開。</p>
      <button type="button" className="btn" onClick={() => setPush(true)}>設定通知</button>
      {push && <PushSheet onClose={() => setPush(false)} />}

      <h3>自己存一份</h3>
      <p className="note">存成一個檔案，沒有網路、不開 app 也能看。裡面有訂位代號，傳給別人前先想一下。</p>
      <button type="button" className="btn" onClick={() => void saveBackup(view)}>下載備份</button>

      {ask && (
        <ConfirmDialog title={ask.title} action={ask.action} onClose={() => setAsk(null)} onConfirm={() => run(ask.run)}>{ask.body}</ConfirmDialog>
      )}
    </>
  )
}
