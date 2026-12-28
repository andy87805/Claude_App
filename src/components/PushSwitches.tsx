import { useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { Sticker } from '@/components/Sticker'
import type { Person, PushOn } from '@/lib/api'
import { codeOf } from '@/lib/apiError'
import { ALL_OFF, pushState, readPush, savePush } from '@/lib/push'
import { errorText, toTime } from '@/lib/text'
import { usePeopleFaces } from '@/lib/useFaces'

const SWITCHES: ['tomorrow' | 'soon' | 'edits', name: string, about: string][] = [
  ['tomorrow', '明天的行程', '旅行期間，每晚 20:00'],
  ['soon', '快到時間了', '有訂時間的行程前 30 分鐘，飛機前 3 小時'],
  ['edits', '家人改了行程', '10 分鐘內的改動合成一則'],
]
const WARNING = {
  install: 'iPhone 要先把這個 APP 加到主畫面：用 Safari 打開，按「分享」，選「加入主畫面」。再從主畫面打開，回到這裡就能開通知。',
  blocked: '這支手機擋掉了通知。到手機的「設定」找到這個 APP（或瀏覽器）的通知，改成允許，再回來這裡打開。',
  unsupported: '這個瀏覽器不能收通知。Android 用 Chrome 打開，iPhone 要 iOS 16.4 以上。',
}

const STARTS = [18, 19, 20, 21, 22, 23, 0, 1, 2, 3]
const ENDS = [4, 5, 6, 7, 8, 9, 10, 11, 12]

/** 「家人改了行程」晚上幾點到幾點不吵，平日和假日分開 */
function Quiet({ value, busy, onChange }: { value: number[]; busy: boolean; onChange: (quiet: number[]) => void }) {
  const on = value.length > 0
  const pick = (name: string, i: number, hours: number[]) => (
    <select aria-label={name} value={value[i]} disabled={busy} onChange={(e) => onChange(value.with(i, Number(e.target.value)))}>
      {hours.map((h) => <option key={h} value={h}>{toTime(h * 60)}</option>)}
    </select>
  )
  return (
    <div className="quiet">
      <label className="switch">
        <span><b>晚上不吵</b><small>{on ? '這段時間的改動，時間到了再一起通知' : '半夜有人改也會馬上通知'}</small></span>
        <input type="checkbox" role="switch" aria-label="晚上不吵" checked={on} disabled={busy} onChange={(e) => onChange(e.target.checked ? ALL_OFF.quiet : [])} />
      </label>
      {on && (
        <>
          {['平日', '假日'].map((day, i) => <p key={day}><b>{day}</b>{pick(`${day}幾點開始不吵`, i * 2, STARTS)}<span>到</span>{pick(`${day}早上幾點結束`, i * 2 + 1, ENDS)}</p>)}
          <small>假日是星期六、日。星期五晚上照平日開始，星期六早上照假日結束。</small>
        </>
      )}
    </div>
  )
}

/** 這支手機要收哪些通知，預設都不收。people：別的家人，拿第一位當通知的例子 */
export function PushSwitches({ people }: { people: Person[] }) {
  const other = people[0]
  const faces = usePeopleFaces(people.slice(0, 1))
  const [state, setState] = useState(pushState)
  const [on, setOn] = useState<PushOn | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    if (state === 'ready') readPush().then(setOn, (e) => setProblem(errorText(e)))
  }, [state])

  async function change(next: PushOn) {
    const before = on
    setOn(next)
    setBusy(true)
    setProblem('')
    try {
      if ((await savePush(next)) === 'denied') {
        setOn(before)
        if (pushState() === 'blocked') setState('blocked')
        else setProblem('要按「允許」才能收到通知。')
      }
    } catch (e) {
      setOn(before)
      setProblem(codeOf(e) === 'network' ? errorText(e) : '這支手機現在沒辦法收通知，請再試一次。')
    }
    setBusy(false)
  }

  return (
    <section className="stack push" aria-labelledby="push">
      <h2 id="push">手機通知</h2>
      <div className="lock" role="img" aria-label="通知的樣子，例如：明天 09:00 出發">
        <time aria-hidden="true">20:00</time>
        <div className="bubble" aria-hidden="true"><Sticker id="hsr" size={46} /><span><b>明天 09:00 出發</b>第 2 天：車站、水族館</span></div>
        {other && <div className="bubble" aria-hidden="true"><Avatar memberId={other.id} name={other.name} src={faces[other.id]} size={44} /><span><b>{other.name}改了行程</b>第 3 天加了「泡溫泉」</span></div>}
      </div>
      {state !== 'ready' && <p className="warn">{WARNING[state]}</p>}
      <div className="switches">
        {SWITCHES.map(([id, name, about]) => (
          <label key={id} className="switch">
            <span><b>{name}</b><small>{about}</small></span>
            <input type="checkbox" role="switch" aria-label={name} checked={on?.[id] ?? false} disabled={state !== 'ready' || !on || busy} onChange={(e) => void change({ ...(on ?? ALL_OFF), [id]: e.target.checked })} />
          </label>
        ))}
        {on?.edits && state === 'ready' && <Quiet value={on.quiet} busy={busy} onChange={(quiet) => void change({ ...on, quiet })} />}
      </div>
      <p className="note" role="status">{problem || '只管這支手機，每個人自己開。'}</p>
    </section>
  )
}
