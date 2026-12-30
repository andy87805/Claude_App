import { useRef, useState } from 'react'
import { askMapsLink } from '@/lib/api'
import { isComposingKey } from '@/lib/ime'
import { findMapsLink, type MapsPlace, type PlaceAnswer } from '@/lib/mapsLink'
import { useTripContext } from './context'

const MAX_NAME = 40

export const LINK_WRONG: Record<Extract<PlaceAnswer, { ok: false }>['why'], string> = {
  none: '這個連結讀不出是哪個地點。請在 Google 地圖點開那個地點，按「分享」，再拷貝一次。',
  failed: '現在讀不到這個連結，等一下再貼一次。',
  denied: '現在讀不到這個連結，重新整理後再貼一次。',
}

/** 剛貼上了 Google 地圖的連結。一個字一個字打的不算 */
export const pastedLink = (before: string, after: string) => (before.includes('https://') ? null : findMapsLink(after))

type Props = {
  label: string
  value: string
  placeholder: string
  autoFocus?: boolean
  /** 讀到的地點；貼別的或把名稱清空就沒有了 */
  link: MapsPlace | null
  onChange(name: string, link: MapsPlace | null): void
}

/** 地點名稱。也可以貼 Google 地圖的連結，名稱和位置會自己填好 */
export function NameField({ label, value, placeholder, autoFocus, link, onChange }: Props) {
  const { view } = useTripContext()
  const [state, setState] = useState<'' | 'reading' | keyof typeof LINK_WRONG>('')
  const turn = useRef(0)

  async function type(text: string, composing: boolean) {
    const mine = ++turn.current
    const pasted = pastedLink(value, text)
    if (!pasted) {
      setState('')
      return onChange(composing ? text : text.slice(0, MAX_NAME), text || !link?.name ? link : null)
    }
    setState('reading')
    const got = await askMapsLink(view.trip.id, pasted)
    if (mine !== turn.current) return
    setState(got.ok ? '' : got.why)
    if (got.ok) onChange(got.place.name.slice(0, MAX_NAME) || value, got.place)
  }

  const wrong = state && state !== 'reading' ? LINK_WRONG[state] : ''
  const say = state === 'reading' ? '正在讀 Google 地圖的連結…'
    : wrong || (link ? (link.name ? '從 Google 地圖讀到了，名稱可以改。下一步看位置對不對。' : '從 Google 地圖讀到位置了，請自己填名稱。') : '也可以貼 Google 地圖的連結：在地點頁按「分享」，再拷貝連結。')
  return (
    <div className="stack tight">
      <label className="field">
        <span>{label}</span>
        <input value={value} placeholder={placeholder} autoComplete="off" autoFocus={autoFocus} required
          onChange={(e) => void type(e.target.value, (e.nativeEvent as InputEvent).isComposing)}
          onCompositionEnd={(e) => onChange(e.currentTarget.value.slice(0, MAX_NAME), link)}
          onKeyDown={(e) => e.key === 'Enter' && isComposingKey(e) && e.preventDefault()} />
      </label>
      <p role="status" className={wrong ? 'note warn' : 'note'}>{say}</p>
    </div>
  )
}
