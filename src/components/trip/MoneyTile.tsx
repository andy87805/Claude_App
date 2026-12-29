import { type FormEvent, useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import { isComposingKey } from '@/lib/ime'
import { balances, COST_KINDS, costText, currencies, EVEN, guessKind, inTwd, kindsOf, moneyName, type Payment, peopleOf, rateText, refreshRates, savedRate, settle, spent, twd } from '@/lib/money'
import { localDate } from '@/lib/next'
import { everyone } from '@/lib/people'
import { shortDate } from '@/lib/stays'
import { dayLabel } from '@/lib/text'
import type { Cost, CostKind, Currency, Snapshot } from '@/lib/types'
import { useTripContext } from './context'

/** 記帳時先選好的日子：旅行期間是今天，還沒出發是出發前，回來後是最後一天 */
function dateNow({ trip }: Snapshot): string | null {
  const today = localDate(trip.tz)
  return today < trip.startDate ? null : today > trip.endDate ? trip.endDate : today
}
/** 新的排上面，出發前的在最後 */
const newestFirst = (costs: Cost[]) => costs.map((c, i) => ({ c, i })).sort((a, b) => (b.c.date ?? '').localeCompare(a.c.date ?? '') || b.i - a.i).map(({ c }) => c)

function useMembers() {
  const { view, avatars } = useTripContext()
  const people = everyone(view)
  const name = (id: string) => people.find((m) => m.id === id)?.name ?? '已移除的人'
  const face = (id: string, size: number) => <Avatar memberId={id} name={name(id)} src={avatars[id]} size={size} />
  return { name, face }
}

/** 今天的匯率。先用這支手機存過的，再查新的 */
function useRate(currency: Currency): number | null {
  const [, redraw] = useState(0)
  useEffect(() => void refreshRates().then(() => redraw((n) => n + 1)), [])
  return savedRate(currency)
}

/** 記帳分帳：花了多少，自己該收還是該給 */
export function MoneyTile() {
  const { view } = useTripContext()
  const [open, setOpen] = useState<'add' | 'book' | null>(null)
  const costs = view.costs ?? []
  const mine = balances(costs)[view.me] ?? 0
  const even = Math.abs(mine) < EVEN
  return (
    <section className="tile purse" aria-label="記帳分帳">
      <header className="tile-head">
        <h2>記帳分帳</h2>
        {costs.length > 0 && <span className="pill">{costs.length} 筆</span>}
      </header>
      {costs.length === 0 ? <p>誰先付了什麼，記在這裡，會自動算好誰要給誰多少。</p> : (
        <div className="sum">
          <p><small>大家花了</small><b>{twd(spent(costs))}</b><small>元</small></p>
          <p className="mine">{even ? <><small>你的部分</small><b>都清了</b></> : <><small>{mine > 0 ? '別人要給你' : '你要給別人'}</small><b>{twd(Math.abs(mine))}</b><small>元</small></>}</p>
        </div>
      )}
      <div className="two">
        <button type="button" className="btn dark" onClick={() => setOpen('add')}>記一筆</button>
        <button type="button" className="btn" disabled={costs.length === 0} onClick={() => setOpen('book')}>看帳目</button>
      </div>
      {open === 'add' && <CostForm onClose={() => setOpen(null)} />}
      {open === 'book' && <Ledger onClose={() => setOpen(null)} />}
    </section>
  )
}

function Ledger({ onClose }: { onClose(): void }) {
  const { view, dispatch } = useTripContext()
  const { name, face } = useMembers()
  const costs = view.costs ?? []
  const plan = settle(costs)
  const foreign = currencies(view.trip.tz)[0]!
  const rate = useRate(foreign)
  const [form, setForm] = useState<Cost | 'add' | null>(null)
  const [paying, setPaying] = useState<Payment | null>(null)
  const [undoing, setUndoing] = useState<Cost | null>(null)
  const mayEdit = (c: Cost) => view.family || c.memberId === view.me

  return (
    <Sheet title="帳目" onClose={onClose}>
      <div className="ledger">
        <section className="settle" aria-label="怎麼還">
          <h3>{plan.length ? `這樣還，${plan.length} 次就清` : '都清了，誰也不欠誰'}</h3>
          {plan.length > 0 && (
            <ul>
              {plan.map((p) => (
                <li key={p.from + p.to}>
                  {face(p.from, 44)}
                  <span className="give">
                    <b>{twd(p.amount)} 元</b>
                    <svg viewBox="0 0 60 16" width="52" height="16" aria-hidden="true"><path d="M2 8h52M46 2l8 6-8 6" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    <small>{name(p.from)} 給 {name(p.to)}</small>
                  </span>
                  {face(p.to, 44)}
                  <button type="button" className="btn" aria-label={`${name(p.from)}還給${name(p.to)}了`} onClick={() => setPaying(p)}>還了</button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {costs.some((c) => !c.repay) && <Where costs={costs} />}
        <section className="receipt" aria-label="每一筆">
          <ul>
            {newestFirst(costs).map((c) => <li key={c.id} aria-label={c.name}><Entry cost={c} onOpen={mayEdit(c) ? () => (c.repay ? setUndoing(c) : setForm(c)) : null} /></li>)}
          </ul>
          <footer><span>合計</span><b>{twd(spent(costs))} 元</b></footer>
        </section>
        {foreign !== 'TWD' && rate && <p className="note">今天的匯率 {rateText(foreign, rate)}，會自動更新。記過的帳照當時的匯率，不會變。</p>}
        <button type="button" className="btn main" onClick={() => setForm('add')}>記一筆</button>
      </div>
      {form && <CostForm {...(form !== 'add' && { cost: form })} onClose={() => setForm(null)} />}
      {paying && (
        <ConfirmDialog title={`${name(paying.from)}給${name(paying.to)} ${twd(paying.amount)} 元了？`} action="還了" onClose={() => setPaying(null)}
          onConfirm={() => void dispatch({ t: 'cost.add', id: crypto.randomUUID(), name: '還錢', amount: paying.amount, currency: 'TWD', rate: 1, payer: paying.from, split: [paying.to], date: dateNow(view), repay: true })}>
          <p>會記進帳目，按錯了可以再刪掉。</p>
        </ConfirmDialog>
      )}
      {undoing && (
        <ConfirmDialog title="刪掉這筆還錢？" action="刪掉" onClose={() => setUndoing(null)} onConfirm={() => void dispatch({ t: 'cost.remove', id: undoing.id })}>
          <p>{name(undoing.payer)}給{name(undoing.split[0]!)} {twd(undoing.amount)} 元會當作還沒還。</p>
        </ConfirmDialog>
      )}
    </Sheet>
  )
}

/** 花在哪裡、每個人花了多少。每一條都寫出金額，不用猜長度 */
function Where({ costs }: { costs: Cost[] }) {
  const { name, face } = useMembers()
  const kinds = kindsOf(costs)
  const people = peopleOf(costs)
  const total = spent(costs)
  const bar = (part: number, most: number) => <i className="share-bar" aria-hidden="true"><i style={{ width: `${(part / most) * 100}%` }} /></i>
  return (
    <>
      <section className="where" aria-labelledby="where-kinds">
        <h3 id="where-kinds">花在哪裡</h3>
        <ul>
          {kinds.map(({ kind, amount }) => (
            <li key={kind}>
              <Sticker id={COST_KINDS[kind][1]} size={36} />
              <span><b>{COST_KINDS[kind][0]}</b><small>{Math.round((amount / total) * 100)}%</small></span>
              <strong>{twd(amount)} 元</strong>
              {bar(amount, kinds[0]!.amount)}
            </li>
          ))}
        </ul>
      </section>
      <section className="where" aria-labelledby="where-people">
        <h3 id="where-people">每個人花了多少</h3>
        <ul>
          {people.map(({ id, share, paid }) => (
            <li key={id}>
              {face(id, 36)}
              <span><b>{name(id)}</b>{paid > 0 && <small>先付了 {twd(paid)} 元</small>}</span>
              <strong>{twd(share)} 元</strong>
              {bar(share, people[0]!.share)}
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

function Entry({ cost: c, onOpen }: { cost: Cost; onOpen: (() => void) | null }) {
  const { view, unsent } = useTripContext()
  const { name, face } = useMembers()
  const day = c.date ? shortDate(c.date) : '出發前'
  const all = view.members.length === c.split.length && view.members.every((m) => c.split.includes(m.id))
  const body = (
    <>
      {c.repay ? face(c.payer, 42) : <Sticker id={COST_KINDS[c.kind ?? guessKind(c.name)][1]} size={42} />}
      <span className="what">
        <b>{c.repay ? `${name(c.payer)}還給${name(c.split[0]!)}` : c.name}</b>
        <small>{c.repay ? day : `${day}，${name(c.payer)}先付`}</small>
        {unsent.has(c.id) && <small className="wait">等著送出</small>}
      </span>
      <span className="cost"><b>{costText(c.amount, c.currency)}</b>{c.currency !== 'TWD' && <small>約 {twd(inTwd(c))} 元</small>}</span>
      {!c.repay && (
        <span className="split">
          {all ? '大家平分' : <>{c.split.length > 1 ? '只分給' : '只算'} <span className="riders">{c.split.map((id) => <span key={id}>{face(id, 28)}<span className="sr">{name(id)}</span></span>)}</span></>}
        </span>
      )}
    </>
  )
  return onOpen ? <button type="button" className="entry" onClick={onOpen}>{body}<span className="sr">{c.repay ? '刪掉' : '修改'}</span></button> : <div className="entry">{body}</div>
}

/** 記一筆，或修改記過的 */
function CostForm({ cost: old, onClose }: { cost?: Cost; onClose(): void }) {
  const { view, dispatch, notify } = useTripContext()
  const { face } = useMembers()
  const choices = [...new Set([...currencies(view.trip.tz), ...(old ? [old.currency] : [])])]
  // 記過的人就算這次沒去，也還是能選
  const people = everyone(view).filter((m) => view.members.includes(m) || old?.payer === m.id || old?.split.includes(m.id))
  const [f, setF] = useState({
    name: old?.name ?? '', amount: old ? String(old.amount) : '', currency: old?.currency ?? choices[0]!,
    payer: old?.payer ?? (view.members.find((m) => m.id === view.me) ?? view.members[0]!).id,
    split: old?.split ?? view.members.map((m) => m.id), date: old ? old.date : dateNow(view), kind: old?.kind ?? null as CostKind | null,
  })
  const set = (patch: Partial<typeof f>) => setF((now) => ({ ...now, ...patch }))
  const [asking, setAsking] = useState(false)
  const today = useRate(f.currency)
  // 記過的用當時的匯率；換了幣別，或新的一筆，就用今天的。自己改過的優先
  const auto = old && old.currency === f.currency ? old.rate : today
  const [own, setOwn] = useState<string | null>(null)
  const rate = f.currency === 'TWD' ? 1 : own === null ? auto : Number(own)
  const amount = Number(f.amount)
  const name = f.name.trim()
  // 沒自己選過就跟著名稱猜
  const kind = f.kind ?? guessKind(name)
  const ok = Boolean(name && amount > 0 && rate && rate > 0 && rate <= 1000 && f.split.length)
  const total = amount * (rate ?? 0)
  const digits = (text: string, places: number) => new RegExp(`^\\d{0,9}(\\.\\d{0,${places}})?$`).test(text)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!ok) return
    void dispatch({
      t: old ? 'cost.edit' : 'cost.add', id: old?.id ?? crypto.randomUUID(), name, amount, currency: f.currency, rate: rate!, payer: f.payer,
      split: people.map((m) => m.id).filter((id) => f.split.includes(id)), date: f.date, repay: false, kind,
    })
    notify(old ? '改好了' : `記好了：${name}`)
    onClose()
  }

  return (
    <Sheet title={old ? '修改這一筆' : '記一筆'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="amount">
          {choices.length > 1 && (
            <fieldset className="kinds">
              <legend className="sr">哪一種錢</legend>
              {choices.map((c) => <label key={c}><input type="radio" name="currency" checked={c === f.currency} onChange={() => (set({ currency: c }), setOwn(null))} />{moneyName(c)}</label>)}
            </fieldset>
          )}
          <input aria-label="金額" inputMode="decimal" autoComplete="off" placeholder="0" autoFocus={!old} required value={f.amount}
            onChange={(e) => digits(e.target.value.replaceAll(',', ''), 2) && set({ amount: e.target.value.replaceAll(',', '') })} />
          {f.currency === 'TWD' ? <small>元</small> : <small>約 {twd(total)} 元</small>}
          {f.currency !== 'TWD' && (own === null && auto ? (
            <p className="rate"><span>匯率 {rateText(f.currency, auto)}</span><button type="button" onClick={() => setOwn(String(auto))}>改匯率</button></p>
          ) : (
            <label className="rate">
              <span>1 {moneyName(f.currency)} 等於幾元台幣</span>
              <input inputMode="decimal" autoComplete="off" required value={own ?? ''} onChange={(e) => digits(e.target.value, 8) && setOwn(e.target.value)} />
            </label>
          ))}
        </div>
        <label className="field">
          <span>買了什麼</span>
          <input value={f.name} maxLength={40} required autoComplete="off" placeholder="例如：晚餐、門票、計程車" onChange={(e) => set({ name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && isComposingKey(e) && e.preventDefault()} />
        </label>
        <fieldset className="kinds">
          <legend>哪一類</legend>
          {(Object.keys(COST_KINDS) as CostKind[]).map((k) => <label key={k}><input type="radio" name="kind" checked={k === kind} onChange={() => set({ kind: k })} />{COST_KINDS[k][0]}</label>)}
        </fieldset>
        <fieldset className="who-grid five">
          <legend>誰先付</legend>
          {people.map((m) => <label key={m.id} className="who"><input type="radio" name="payer" checked={f.payer === m.id} onChange={() => set({ payer: m.id })} />{face(m.id, 52)}{m.name}</label>)}
        </fieldset>
        <fieldset className="who-grid five">
          <legend>分給誰{f.split.length > 0 && total > 0 && `（每人 ${twd(total / f.split.length)} 元）`}</legend>
          {people.map((m) => <label key={m.id} className="who"><input type="checkbox" checked={f.split.includes(m.id)} onChange={(e) => set({ split: e.target.checked ? [...f.split, m.id] : f.split.filter((id) => id !== m.id) })} />{face(m.id, 52)}{m.name}</label>)}
        </fieldset>
        <label className="field">
          <span>哪一天</span>
          <select value={f.date ?? ''} onChange={(e) => set({ date: e.target.value || null })}>
            <option value="">出發前</option>
            {f.date && !view.days.some((d) => d.date === f.date) && <option value={f.date}>{shortDate(f.date)}</option>}
            {view.days.map((d, i) => <option key={d.id} value={d.date}>{dayLabel(d.date, i)}</option>)}
          </select>
        </label>
        {old && <button type="button" className="btn" onClick={() => setAsking(true)}>刪除這一筆</button>}
        <button className="btn main" disabled={!ok}>存起來</button>
      </form>
      {asking && (
        <ConfirmDialog title={`刪除「${old!.name}」？`} action="刪除" onClose={() => setAsking(false)} onConfirm={() => {
          void dispatch({ t: 'cost.remove', id: old!.id })
          onClose()
        }}>
          <p>誰要給誰多少會重新算。刪掉後沒辦法復原。</p>
        </ConfirmDialog>
      )}
    </Sheet>
  )
}
