import type { Ref } from 'react'

type Props = { title: string; open: boolean; panel: string; onToggle(open: boolean): void; ref?: Ref<HTMLButtonElement> }

/** 可以收合的卡片標題，點一下打開或收起 */
export function FoldHead({ title, open, panel, onToggle, ref }: Props) {
  return (
    <h2>
      <button type="button" ref={ref} aria-expanded={open} aria-controls={panel} onClick={() => onToggle(!open)}>
        {title}
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    </h2>
  )
}
