import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DraftField } from '@/components/DraftField'
import { PicturePicker } from '@/components/PicturePicker'
import { RecoveryCode } from '@/components/RecoveryCode'
import { ShareLink } from '@/components/ShareLink'
import { deleteTrip, newRecovery, removeMember, rotateInvite, saveMember } from '@/lib/api'
import { codeOf } from '@/lib/apiError'
import { errorText } from '@/lib/text'
import type { SaveResult } from '@/lib/tripStore'
import type { Member } from '@/lib/types'
import { useTripContext } from './context'
import { TripBasics } from './TripBasics'

type Ask = { title: string; action: string; body: ReactNode; run(): Promise<unknown> }

/** 新救援碼只顯示這一次，所以由外層保管，去打包頁再回來還看得到 */
type Props = { recovery: string | null; onRecovery(code: string): void }

export function TripSettings({ recovery, onRecovery }: Props) {
  const { view, editable, notify, refresh, avatars } = useTripContext()
  const router = useRouter()
  const { id: tripId, name: tripName } = view.trip
  const inviteKey = `invite:${tripId}`
  const [invite, setInvite] = useState<string | null>(null)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => setInvite(localStorage.getItem(inviteKey)), [inviteKey])

  const me = view.members.find((m) => m.id === view.me)
  const owner = view.members.find((m) => m.isOwner)
  const isOwner = me?.isOwner ?? false
  const locked = !editable || busy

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

  function keepInvite(code: string) {
    localStorage.setItem(inviteKey, code)
    setInvite(code)
  }

  const askRemove = (m: Member) => {
    setAsk({
      title: `移除${m.name}？`,
      action: '移除',
      body: <p>{m.name}會立刻看不到行程。邀請連結也會一起換新，還沒加入的家人要重新收一次連結。</p>,
      run: async () => keepInvite(await removeMember(tripId, m.id)),
    })
  }

  const editor = (m: Member) => (
    <li key={m.id} className="person">
      <PicturePicker memberId={m.id} name={m.name} label={`${m.name}的大頭貼`} src={avatars[m.id]} disabled={locked}
        onPick={(picture) => run(() => saveMember(tripId, m.id, null, picture))} onError={notify} />
      <DraftField label={`${m.name}的名字`} required value={m.name} maxLength={40} disabled={!editable}
        onCommit={(name) => run(() => saveMember(tripId, m.id, name, null))} />
      {isOwner && !m.isOwner && (
        <button type="button" className="btn icon" aria-label={`移除${m.name}`} disabled={locked} onClick={() => askRemove(m)}>✕</button>
      )}
    </li>
  )

  return (
    <section className="tile stack setup" aria-label="旅程設定">
      <h2>旅程設定</h2>
      <TripBasics />
      <h3>成員</h3>
      <ul className="stack">{(isOwner ? view.members : me ? [me] : []).map(editor)}</ul>

      {isOwner ? (
        <>
          {view.members.length < 10 && (
            <form className="add" onSubmit={async (e) => {
              e.preventDefault()
              if (newName.trim() && (await run(() => saveMember(tripId, null, newName.trim(), null))) === 'saved') setNewName('')
            }}>
              <label className="field">
                <span>新成員的名字</span>
                <input value={newName} maxLength={40} disabled={locked} onChange={(e) => setNewName(e.target.value)} />
              </label>
              <button className="btn" disabled={locked || !newName.trim()}>加這位家人</button>
            </form>
          )}
          {invite ? <ShareLink code={invite} tripName={tripName} /> : <p className="note">這支手機沒有存到邀請連結，要再邀請家人的話，請換一條新的。</p>}
          {recovery && <RecoveryCode code={recovery} />}
          <div className="row">
            <button type="button" className="btn" disabled={locked} onClick={() => setAsk({
              title: '換一條新的邀請連結？', action: '換新連結', run: async () => keepInvite(await rotateInvite(tripId)),
              body: <p>舊連結會立刻失效。已經加入的家人不受影響。</p>,
            })}>換新連結</button>
            <button type="button" className="btn" disabled={locked} onClick={() => setAsk({
              title: '換一組新的救援碼？', action: '換新救援碼', run: async () => onRecovery(await newRecovery(tripId)),
              body: <p>找不到原本的救援碼時使用。舊的那組會立刻失效。</p>,
            })}>換新救援碼</button>
            <button type="button" className="btn" disabled={locked} onClick={() => setAsk({
              title: `刪除「${tripName}」？`, action: '刪除旅程',
              body: <p>全家都會看不到這趟行程，而且沒辦法救回來。</p>,
              run: async () => {
                await deleteTrip(tripId)
                router.replace('/')
              },
            })}>刪除旅程</button>
          </div>
        </>
      ) : (
        <p className="note">邀請連結、成員名單和刪除旅程由{owner?.name}管理。</p>
      )}

      {ask && (
        <ConfirmDialog title={ask.title} action={ask.action} onClose={() => setAsk(null)} onConfirm={() => run(ask.run)}>{ask.body}</ConfirmDialog>
      )}
    </section>
  )
}
