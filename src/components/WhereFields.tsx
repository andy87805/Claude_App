import { useState } from 'react'
import { ALL_ZONES, guessZone } from '@/lib/zones'

type Where = { place: string; tz: string }
/** fallback：認不出來時用的時區，空字串是要人自己選 */
type Props = Where & { fallback: string; disabled?: boolean; onChange(where: Where): void }

/** 「去哪裡」自己填，當地時間跟著自動選好；認不出來或選錯了，可以自己選 */
export function WhereFields({ place, tz, fallback, disabled, onChange }: Props) {
  const [chosen, setChosen] = useState('')
  const [lost, setLost] = useState(false)
  const type = (text: string) => {
    const guess = guessZone(text)
    setLost(!guess && Boolean(text.trim()))
    if (guess) setChosen('')
    onChange({ place: text, tz: guess ?? (chosen || fallback) })
  }
  return (
    <>
      <label className="field">
        <span>去哪裡</span>
        <input value={place} maxLength={40} required disabled={disabled} placeholder="例如：群馬、台南、法國巴黎" onChange={(e) => type(e.target.value)} />
      </label>
      <label className="field">
        <span>當地時間</span>
        <select value={tz} required disabled={disabled} onChange={(e) => {
          setChosen(e.target.value)
          onChange({ place, tz: e.target.value })
        }}>
          {!tz && <option value="">{lost ? '請選一個' : '填好上面會自動選'}</option>}
          {!ALL_ZONES.some(([zone]) => zone === tz) && tz && <option value={tz}>{tz}</option>}
          {ALL_ZONES.map(([zone, label]) => <option key={zone} value={zone}>{label}</option>)}
        </select>
        {lost && !chosen && <small role="status">認不出這個地方在哪一國，請自己選時間一樣的地方。</small>}
      </label>
    </>
  )
}
