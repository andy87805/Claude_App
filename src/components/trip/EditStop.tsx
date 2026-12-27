import { useEffect, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { dayStops } from '@/lib/ops'
import { schedule } from '@/lib/schedule'
import { useTripContext } from './context'
import { StayForm } from './StayForm'
import { StopDetails } from './StopCard'
import { StopForm } from './StopForm'

/** 從總覽直接修改某一筆：住宿和航班是表單，其他的打開它的詳細。刪掉或移到別天後自己關掉 */
export function EditStop({ id, onClose }: { id: string; onClose(): void }) {
  const { view } = useTripContext()
  const stop = view.stops.find((s) => s.id === id && !s.deleted)
  const [dayId] = useState(stop?.dayId)
  const gone = !stop || stop.dayId !== dayId
  useEffect(() => {
    if (gone) onClose()
  }, [gone, onClose])
  if (gone) return null
  if (stop.stay) return <StayForm dayId={stop.dayId} stop={stop} onClose={onClose} />
  if (stop.flight) return <StopForm dayId={stop.dayId} flight={stop} onClose={onClose} />
  const day = view.days.find((d) => d.id === stop.dayId)!
  const timed = schedule(day, dayStops(view, day.id), view.legs, view.members.length).find((t) => t.stop.id === id)!
  return <Sheet title={`修改「${stop.name}」`} onClose={onClose}><StopDetails id={`edit-${id}`} timed={timed} /></Sheet>
}
