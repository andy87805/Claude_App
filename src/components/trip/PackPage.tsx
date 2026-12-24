import { useRef, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { CatInCase } from '@/components/Cat'
import { Sticker } from '@/components/Sticker'
import { flyTo, play } from '@/lib/motion'
import { COMMON, isRainGear, packIcon, packOf } from '@/lib/pack'
import type { PackItem } from '@/lib/types'
import { usePause } from '@/lib/usePause'
import { rainText } from '@/lib/weather'
import { AddField } from './AddField'
import { useTripContext } from './context'

/** 和資料庫的上限一樣 */
const MAX_ITEMS = 100

const count = (items: PackItem[]) => `${items.filter((p) => p.done).length} / ${items.length}`

/** 每個人自己的打包清單。別人的只能看；這趟沒去的人沒有自己的清單 */
export function PackPage({ rainy }: { rainy: number[] }) {
  const { view, avatars } = useTripContext()
  const [picked, setPicked] = useState(view.me)
  const bag = useRef<HTMLDivElement>(null)
  const who = view.members.find((m) => m.id === picked) ?? view.members.find((m) => m.id === view.me) ?? view.members[0]!
  const mine = who.id === view.me
  const items = packOf(view, who.id)
  const rain = rainText(rainy)

  return (
    <>
      <section className="tile luggage">
        <h2>{mine ? '我' : who.name}的行李</h2>
        <b>{count(items)}</b>
        <div className="bag" ref={bag}><CatInCase /></div>
      </section>
      <section className="tile faces">
        <h2>看誰的清單</h2>
        <ul>
          {view.members.map((m) => (
            <li key={m.id}>
              <button type="button" aria-pressed={m.id === who.id} onClick={() => setPicked(m.id)}>
                <Avatar memberId={m.id} name={m.name} src={avatars[m.id]} size={54} />
                <span>{m.name}</span>
                <small>{count(packOf(view, m.id))}</small>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="tile stack pack-list">
        <header className="tile-head">
          <h2>{mine ? '我' : who.name}的清單</h2>
          {!mine && <span className="pill">只能看</span>}
        </header>
        {mine ? <MyList items={items} rain={rain} onPacked={(icon) => packInto(icon, bag.current!)} /> : <TheirList items={items} rain={rain} />}
      </section>
    </>
  )
}

function MyList({ items, rain, onPacked }: { items: PackItem[]; rain: string; onPacked(icon: Element): void }) {
  const { dispatch, notify, editable } = useTripContext()
  const [added, setAdded] = useState<string[]>([])
  // 刪掉一樣，下一樣會補到手指下面
  const paused = usePause(items.length, 500)

  const add = (name: string) => {
    if (items.some((p) => p.name === name)) return notify(`「${name}」已經在清單裡了`)
    if (items.length >= MAX_ITEMS) return notify(`清單最多放 ${MAX_ITEMS} 樣`)
    const id = crypto.randomUUID()
    setAdded([...added, id])
    void dispatch({ t: 'pack.add', id, name })
  }
  const toggle = (item: PackItem, row: Element) => {
    if (!item.done) onPacked(row.querySelector('.stk')!)
    void dispatch({ t: 'pack.set', id: item.id, done: !item.done })
  }
  const more = COMMON.filter((name) => !items.some((p) => p.name === name))

  return (
    <>
      {rain && !items.some((p) => isRainGear(p.name)) && (
        <button type="button" className="btn rain-tip" disabled={!editable} onClick={() => add('雨傘')}>{rain}，加入雨傘</button>
      )}
      <ul>
        {items.map((p) => (
          <li key={p.id} className={`${p.done ? 'done' : ''} ${added.includes(p.id) ? 'new' : ''}`}>
            <button type="button" role="checkbox" aria-checked={p.done} className="pack-item" disabled={!editable} onClick={(e) => toggle(p, e.currentTarget)}>
              <Sticker id={packIcon(p.name)} />
              <Name item={p} rain={rain} />
              <i aria-hidden="true" />
            </button>
            <button type="button" className="drop" aria-label={`刪除${p.name}`} disabled={!editable} aria-disabled={paused} onClick={() => !paused && void dispatch({ t: 'pack.remove', id: p.id })}>✕</button>
          </li>
        ))}
      </ul>
      <AddField label="想帶什麼？" placeholder="例如：泳鏡" onAdd={add} disabled={!editable} />
      {more.length > 0 && (
        <fieldset className="common">
          <legend>常帶的東西</legend>
          {more.map((name) => (
            <button key={name} type="button" disabled={!editable} onClick={() => add(name)}>
              <Sticker id={packIcon(name)} size={34} />
              {name}
            </button>
          ))}
        </fieldset>
      )}
    </>
  )
}

const Name = ({ item, rain }: { item: PackItem; rain: string }) => (
  <span>
    {item.name}
    {rain && isRainGear(item.name) && <small>{rain}</small>}
  </span>
)

function TheirList({ items, rain }: { items: PackItem[]; rain: string }) {
  if (items.length === 0) return <p className="note">清單還是空的。</p>
  return (
    <ul>
      {items.map((p) => (
        <li key={p.id} className={p.done ? 'done' : undefined}>
          <div className="pack-item">
            <Sticker id={packIcon(p.name)} />
            <Name item={p} rain={rain} />
            {p.done && <span className="sr">裝好了</span>}
            <i aria-hidden="true" />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** 東西飛進行李箱，箱子縮一下，貓縮頭再探出來。箱子捲到畫面外時，飛進下方的「打包」 */
function packInto(icon: Element, bag: HTMLElement) {
  const box = bag.getBoundingClientRect()
  const visible = box.bottom > 80 && box.top < innerHeight - 80
  const goal = visible ? bag : document.querySelector<HTMLElement>('.to-pack')!
  const node = document.createElement('div')
  node.append(icon.cloneNode(true))
  flyTo(node, icon.getBoundingClientRect(), goal.getBoundingClientRect(), {
    size: 48, ms: 620, up: 100, spin: 200, pop: 0.5, end: 0.5,
    onLand: () => {
      play(goal, [{ transform: 'none' }, { transform: 'scale(1.08, .92)' }, { transform: 'scale(.96, 1.05)' }, { transform: 'none' }], { duration: 480 })
      for (const cat of bag.querySelectorAll('.peek')) {
        play(cat, [{ transform: 'none' }, { transform: 'translateY(9px)' }, { transform: 'translateY(-7px)' }, { transform: 'none' }], { duration: 520, easing: 'ease-out' })
      }
    },
  })
}
