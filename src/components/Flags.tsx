import { countryName } from '@/lib/countries'
import { flagsOf } from '@/lib/zones'

/** 旅程的國旗，像貼紙一樣有白邊。圖來自 flag-icons（MIT），見 public/flags/LICENSE */
export function Flags({ trip }: { trip: Parameters<typeof flagsOf>[0] }) {
  const codes = flagsOf(trip)
  if (codes.length === 0) return null
  return (
    <span className="flags">
      {codes.map((c) => <img key={c} src={`/flags/${c.toLowerCase()}.svg`} width={28} height={21} alt={countryName(c)} />)}
    </span>
  )
}
