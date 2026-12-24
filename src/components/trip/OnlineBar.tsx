import { Avatar } from '@/components/Avatar'
import { useTripContext } from './context'

export function OnlineBar() {
  const { view, online, avatars } = useTripContext()
  return (
    <ul className="faces" aria-label="成員">
      {view.members.map((m) => {
        const here = online.includes(m.id)
        return (
          <li key={m.id} className={here ? 'here' : undefined} aria-label={m.name + (here ? '，在線' : m.joined ? '' : '，還沒加入')}>
            <Avatar memberId={m.id} name={m.name} src={avatars[m.id]} />
            <span>{m.name}</span>
          </li>
        )
      })}
    </ul>
  )
}
