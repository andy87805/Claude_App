import { Avatar } from '@/components/Avatar'
import { useTripContext } from './context'

/** 全家的大頭貼，正在看這趟旅程的人有綠點 */
export function WhoTile() {
  const { view, online, avatars } = useTripContext()
  return (
    <section className="tile who-tile">
      <h2>誰在線上</h2>
      <ul className={`crew ${view.members.length > 8 ? 'many' : ''}`} aria-label="成員">
        {view.members.map((m) => {
          const here = online.includes(m.id)
          return (
            <li key={m.id} data-member={m.id} className={here ? 'here' : undefined} aria-label={m.name + (here ? '，在線' : m.joined ? '' : '，還沒加入')}>
              <Avatar memberId={m.id} name={m.name} src={avatars[m.id]} size={60} />
              <span>{m.name}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
