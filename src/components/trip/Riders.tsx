import { Avatar } from '@/components/Avatar'
import { useTripContext } from './context'

/** 誰搭這班，一排小大頭貼。空的就是全部的人 */
export function Riders({ who, size, names = false }: { who: string[]; size: number; names?: boolean }) {
  const { view, avatars } = useTripContext()
  const people = who.length ? [...view.members, ...(view.away ?? [])].filter((m) => who.includes(m.id)) : view.members
  return (
    <span className={names ? 'riders named' : 'riders'}>
      {people.map((m) => <span key={m.id}><Avatar memberId={m.id} name={m.name} src={avatars[m.id]} size={size} /><span className={names ? undefined : 'sr'}>{m.name}</span></span>)}
    </span>
  )
}
