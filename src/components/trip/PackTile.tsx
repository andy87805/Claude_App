import { CatInCase } from '@/components/Cat'
import { packOf, packText } from '@/lib/pack'
import { useTripContext } from './context'

/** 「整趟」裡的一格：我的行李裝了多少，點進去是清單 */
export function PackTile({ onOpen }: { onOpen(): void }) {
  const { view } = useTripContext()
  const going = view.members.some((m) => m.id === view.me)
  const items = packOf(view, view.me)
  return (
    <button type="button" className="tile pack-tile" onClick={onOpen}>
      <CatInCase />
      <span><b>打包行李</b>{going ? packText(items) : '看看大家的行李'}</span>
      {going && <span className="pill">{items.filter((p) => p.done).length} / {items.length}</span>}
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  )
}
