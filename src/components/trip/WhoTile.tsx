import { Avatar } from '@/components/Avatar'
import { useTripContext } from './context'

/** 標題下的一排大頭貼，正在看這趟旅程的人有綠點 */
export function WhoTile() {
  const { view, online, avatars } = useTripContext()
  const here = view.members.filter((m) => online.includes(m.id)).length
  return (
    <section className="who-strip" aria-label="誰在線上">
      <ul className={`crew ${view.members.length > 8 ? 'many' : ''}`} aria-label="成員">
        {view.members.map((m) => {
          const on = online.includes(m.id)
          return (
            <li key={m.id} data-member={m.id} className={on ? 'here' : undefined} aria-label={m.name + (on ? '，在線' : '')} title={m.name}>
              <Avatar memberId={m.id} name={m.name} src={avatars[m.id]} size={44} />
              <span className="sr">{m.name}</span>
            </li>
          )
        })}
      </ul>
      {here > 1 && <p>{here} 人在線上</p>}
    </section>
  )
}
