import { useId, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { describe } from '@/lib/describe'
import { whenText } from '@/lib/text'
import { useTripContext } from './context'
import { FoldHead } from './FoldHead'

const FIRST = 5

/** 最近的修改，平常收起來 */
export function RecentChanges() {
  const [open, setOpen] = useState(false)
  const panel = useId()
  return (
    <section className={open ? 'tile folds changes-tile open' : 'tile folds changes-tile'} aria-label="最近修改">
      <FoldHead title="最近修改" open={open} panel={panel} onToggle={setOpen} />
      {open && <div className="stack" id={panel}><Changes /></div>}
    </section>
  )
}

function Changes() {
  const { view, undo, notify, connected, avatars } = useTripContext()
  const [all, setAll] = useState(false)
  const [conflict, setConflict] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const shown = all ? view.changes : view.changes.slice(0, FIRST)

  async function run(id: string, force = false) {
    setBusy(id)
    const result = await undo(id, force)
    setBusy(null)
    if (result === 'conflict') setConflict(id)
    if (result === 'ok') notify('復原好了')
  }

  return (
    <>
      {shown.length === 0 && <p className="note">還沒有人改過行程。</p>}
      <ul className="changes">
        {shown.map((c) => (
          <li key={c.id}>
            <Avatar memberId={c.memberId} name={c.memberName} src={avatars[c.memberId]} size={38} />
            <span className="what">
              {describe(c, view)}
              <small>{whenText(c.at)}</small>
            </span>
            {c.undone ? (
              <small>已復原</small>
            ) : c.op.t !== 'trip.update' && (
              <button type="button" className="chip" disabled={!connected || busy !== null} onClick={() => run(c.id)}>復原</button>
            )}
          </li>
        ))}
      </ul>
      {!all && view.changes.length > FIRST && (
        <button type="button" className="btn" onClick={() => setAll(true)}>看更多</button>
      )}
      {conflict && (
        <ConfirmDialog title="這裡後來又被改過了" action="還是要復原" onClose={() => setConflict(null)} onConfirm={() => run(conflict, true)}>
          <p>現在復原，會蓋掉後來的修改。</p>
        </ConfirmDialog>
      )}
    </>
  )
}
