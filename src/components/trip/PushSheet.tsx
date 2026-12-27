import { useEffect, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { Sheet } from '@/components/Sheet'
import { Sticker } from '@/components/Sticker'
import type { PushOn } from '@/lib/api'
import { codeOf } from '@/lib/apiError'
import { ALL_OFF, pushState, readPush, savePush } from '@/lib/push'
import { errorText } from '@/lib/text'
import { useTripContext } from './context'

const SWITCHES: [keyof PushOn, name: string, about: string][] = [
  ['tomorrow', '明天的行程', '旅行期間，每晚 8 點'],
  ['soon', '快到時間了', '有訂時間的行程前 30 分鐘，飛機前 3 小時'],
  ['edits', '家人改了行程', '10 分鐘內的改動合成一則，晚上 10 點到早上 7 點不吵'],
]
const WARNING = {
  install: 'iPhone 要先把這個 APP 加到主畫面：用 Safari 打開，按「分享」，選「加入主畫面」。再從主畫面打開，回到這裡就能開通知。',
  blocked: '這支手機擋掉了通知。到手機的「設定」找到這個 APP（或瀏覽器）的通知，改成允許，再回來這裡打開。',
  unsupported: '這個瀏覽器不能收通知。Android 用 Chrome 打開，iPhone 要 iOS 16.4 以上。',
}

/** 這支手機要收哪些通知，預設都不收 */
export function PushSheet({ onClose }: { onClose(): void }) {
  const { view, avatars } = useTripContext()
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

  const other = view.members.find((m) => m.id !== view.me)
  return (
    <Sheet title="手機通知" onClose={onClose}>
      <div className="push">
        <div className="lock" role="img" aria-label="通知的樣子，例如：明天 09:00 出發">
          <time aria-hidden="true">20:00</time>
          <div className="bubble" aria-hidden="true"><Sticker id="hsr" size={46} /><span><b>明天 09:00 出發</b>第 2 天：車站、水族館</span></div>
          {other && <div className="bubble" aria-hidden="true"><Avatar memberId={other.id} name={other.name} src={avatars[other.id]} size={44} /><span><b>{other.name}改了行程</b>第 3 天加了「泡溫泉」</span></div>}
        </div>
        {state !== 'ready' && <p className="warn">{WARNING[state]}</p>}
        <div className="switches">
          {SWITCHES.map(([id, name, about]) => (
            <label key={id} className="switch">
              <span><b>{name}</b><small>{about}</small></span>
              <input type="checkbox" role="switch" aria-label={name} checked={on?.[id] ?? false} disabled={state !== 'ready' || !on || busy} onChange={(e) => void change({ ...(on ?? ALL_OFF), [id]: e.target.checked })} />
            </label>
          ))}
        </div>
        <p className="note" role="status">{problem || '只管這支手機，每個人自己開。'}</p>
      </div>
    </Sheet>
  )
}
