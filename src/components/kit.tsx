'use client'
import type { CSSProperties } from 'react'
import { Unfold } from './Unfold'

/** 數字像轉盤一樣滾到新的值。給眼睛看的，外層要有 aria-label 或別的文字 */
export function Roll({ text }: { text: string }) {
  const chars = [...text]
  return (
    <span className="roll" aria-hidden="true">
      {chars.map((c, i) => /\d/.test(c)
        ? <span className="reel" key={chars.length - i}><i style={{ transform: `translateY(${-Number(c) * 10}%)` }}>{[...'0123456789'].map((n) => <b key={n}>{n}</b>)}</i></span>
        : <span key={`${chars.length - i}${c}`}>{c}</span>)}
    </span>
  )
}

/** 格子裡會滑過去的選取圈。col、row 是第幾格，gap 是多出來的距離 */
export const Mark = ({ col, row, gap = 0, hide }: { col: number; row: number; gap?: number; hide?: boolean }) => (
  <i className="mark" aria-hidden="true" style={{ '--c': Math.max(0, col), '--r': Math.max(0, row), '--g': `${gap}px`, opacity: hide ? 0 : 1 } as CSSProperties} />
)

type SegProps<T extends string> = { label: string; items: [T, string][]; value: T; onPick?: (v: T) => void; children?: React.ReactNode }
/** 分頁切換，底色會滑過去 */
export function Seg<T extends string>({ label, items, value, onPick, children }: SegProps<T>) {
  return (
    <div className="pill seg" role="group" aria-label={label}>
      <i className="thumb" aria-hidden="true" style={{ transform: `translateX(${items.findIndex(([v]) => v === value) * 100}%)` }} />
      {items.map(([v, name]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onPick?.(v)}>{name}</button>)}
      {children}
    </div>
  )
}

export const Check = () => <svg className="check" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M6 12.5l4 4 8-9" /></svg>

type DropProps = { label: string; items: [string, string][]; value: string; open: boolean; onOpen: () => void; onPick: (v: string) => void }
/** 一行設定，點了在下面展開選項 */
export function Drop({ label, items, value, open, onOpen, onPick }: DropProps) {
  const name = items.find(([v]) => v === value)?.[1] ?? ''
  return (
    <>
      <div className="line"><span>{label}</span><button type="button" className="pick fold" value={value} aria-expanded={open} aria-label={`${label}：${name}`} onClick={onOpen}>{name}<i aria-hidden="true" /></button></div>
      {open && <Unfold><Options label={label} items={items} value={value} onPick={onPick} /></Unfold>}
    </>
  )
}
export const Options = ({ label, items, value, onPick }: Pick<DropProps, 'label' | 'items' | 'value'> & { onPick?: (v: string) => void }) => (
  <div className="options" role="radiogroup" aria-label={label}>
    {items.map(([v, n]) => <button type="button" role="radio" key={v} aria-checked={v === value} onClick={() => onPick?.(v)}><i aria-hidden="true" />{n}</button>)}
  </div>
)
