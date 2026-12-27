import { useRef, useState } from 'react'
import { findZone } from '@/lib/geo'
import { ALL_ZONES, countriesIn, guessZone, OTHER_ZONES, zoneCountry, zoneName } from '@/lib/zones'
import { Flags } from './Flags'

type Where = { place: string; tz: string; country: string }
type Props = Where & { disabled?: boolean; onChange(where: Where): void }

/** 「去哪裡」填國家或城市，時區自動帶出來；真的找不到，或帶錯了，可以自己選 */
export function WhereFields({ place, tz, country, disabled, onChange }: Props) {
  const [before] = useState({ place, tz, country })
  const [note, setNote] = useState('')
  const typed = useRef(place)
  const picked = useRef('')

  const type = (text: string) => {
    typed.current = text
    const guess = guessZone(text)
    setNote(guess?.wide ? `${guess.name}有好幾個時區，寫上城市會更準。` : '')
    // 改回原本的字，時間也回到原本的
    onChange(text.trim() === before.place ? { ...before, place: text } : { place: text, tz: guess?.tz ?? '', country: countriesIn(text).join(' ') })
  }
  // 沒內建的地名，打完字離開這一格才上網查（查詢服務不准邊打邊查）
  const look = async () => {
    if (tz || !place.trim()) return
    setNote('正在查這個地方…')
    const found = await findZone(place).catch(() => null)
    if (typed.current !== place) return
    // 找不到就用回他之前自己選的
    const next = found?.tz ?? picked.current
    if (next) onChange({ place, tz: next, country: found?.code ?? zoneCountry(next) })
    setNote(!found && next ? '' : found ? `查到在${found.country}。不對的話，自己選一個。` : '找不到這個地方，請自己選。寫國家或大一點的城市比較找得到。')
  }

  const listed = [...ALL_ZONES, ...OTHER_ZONES].some(([zone]) => zone === tz)
  return (
    <>
      <label className="field">
        <span className="flagged">去哪裡（國家或城市）{place && <Flags trip={{ place, country }} />}</span>
        <input value={place} maxLength={40} required disabled={disabled} placeholder="例如：群馬、巴西、法國巴黎" onChange={(e) => type(e.target.value)} onBlur={look} />
      </label>
      <div className="field">
        <label>
          <span>時區</span>
          <select value={tz} required disabled={disabled} onChange={(e) => {
            picked.current = e.target.value
            typed.current = '' // 自己選了，還在查的就不要蓋掉
            setNote('')
            onChange({ place, tz: e.target.value, country: countriesIn(place).join(' ') || zoneCountry(e.target.value) })
          }}>
            {!tz && <option value="">填好上面會自動帶出來</option>}
            {tz && !listed && <option value={tz}>{zoneName(tz)}</option>}
            {ALL_ZONES.map(([zone, label]) => <option key={zone} value={zone}>{label}</option>)}
            <optgroup label="其他國家">
              {OTHER_ZONES.map(([zone, label]) => <option key={zone} value={zone}>{label}</option>)}
            </optgroup>
          </select>
        </label>
        <small role="status">{note}</small>
      </div>
    </>
  )
}
