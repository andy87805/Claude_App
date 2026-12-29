import { useEffect, useState } from 'react'
import { savedTheme, setTheme, type Theme } from '@/lib/theme'

const CHOICES: [Theme, string][] = [['auto', '跟手機'], ['light', '淺色'], ['dark', '深色']]

/** 畫面要淺色還是深色 */
export function ThemeChoice() {
  const [theme, setChosen] = useState<Theme | null>(null)
  useEffect(() => setChosen(savedTheme()), [])
  return (
    <section className="stack" aria-label="畫面顏色">
      <h2>畫面顏色</h2>
      <fieldset className="kinds">
        <legend className="sr">畫面顏色</legend>
        {CHOICES.map(([id, label]) => (
          <label key={id}><input type="radio" name="theme" checked={theme === id} onChange={() => (setChosen(id), setTheme(id))} />{label}</label>
        ))}
      </fieldset>
      <p className="note">「跟手機」會在手機變成深色時一起變深。只影響這支手機。</p>
    </section>
  )
}
