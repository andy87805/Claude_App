'use client'
import type { CSSProperties } from 'react'
import type { Color } from '@/lib/prefs'
import { dot, paint } from './prefs'
import { Unfold } from './Unfold'

export const ICONS = {
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4', clock: 'M12 7v5l3 2M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z', close: 'M7 7l10 10M17 7L7 17', plus: 'M12 5v14M5 12h14',
  day: 'M4 6h16v14H4zM4 11h16M8 3v4M16 3v4', repeat: 'M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 15l-3 3 3 3', note: 'M5 6h14M5 11h14M5 16h8', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
}
export const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d={d} /></svg>

/** 分類標籤：選到的填滿顏色，小圓點變成勾 */
export const Tags = ({ items, on, onPick }: { items: { id: string; name: string; color: Color }[]; on: string[]; onPick?: (id: string) => void }) => (
  <div className="tags" role="radiogroup" aria-label="分類">
    {items.map(({ id, name, color }) => (
      <button type="button" role="radio" key={id} aria-checked={on.includes(id)} className="chip tone" style={paint(color)} onClick={() => onPick?.(id)}>
        <i className="tone" style={dot(color)} aria-hidden="true">{on.includes(id) && <Check />}</i>{name}
      </button>
    ))}
  </div>
)

type FaceProps = { icon: string; label: string; name: string; value: string; on: boolean; open: boolean; onOpen: () => void }
/** 半格的設定卡：圖示、名稱、現在的值。on 是有設定，圖示會亮起來 */
export const Face = ({ icon, label, name, value, on, open, onOpen }: FaceProps) => (
  <button type="button" className="face fold" value={value} aria-expanded={open} aria-label={`${label}：${name}`} onClick={onOpen}>
    <span className={on ? 'disc lit' : 'disc'}><Icon d={icon} /></span><i aria-hidden="true" />
    <small>{label}</small><b key={name}>{name}</b>
  </button>
)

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
