'use client'

import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { clearDraft, type Draft, openFields, readDraft, saveDraft, sendDraft } from '@/lib/drafts'
import { isComposingKey } from '@/lib/ime'
import type { SaveResult } from '@/lib/tripStore'

const IDLE_MS = 800

type Props = {
  label: string
  value: string
  /** 回報有沒有存到；'retry' 表示要再送一次 */
  onCommit(value: string): Promise<SaveResult>
  /** 有給的話，沒存到的字會留在這支手機裡 */
  draftKey?: string
  maxLength?: number
  required?: boolean
  /** 不能修改時（例如離線）保留打到一半的字，恢復後再送出 */
  disabled?: boolean
  multiline?: boolean
  type?: 'text' | 'time'
  placeholder?: string
  className?: string
}

type Typed = Draft & {
  /** 已經送出，之後沒有再打字 */
  sent: boolean
  failed: boolean
}

/**
 * 會自動儲存的欄位：停止輸入 0.8 秒或離開時送出。
 * 打到一半的字不會被家人的修改蓋掉；兩邊都改了就讓人選，也不會默默蓋掉家人的。
 */
export function DraftField(props: Props) {
  const { label, value, draftKey, maxLength, disabled = false, multiline = false, type = 'text', placeholder, className } = props
  const id = useId()
  const [, redraw] = useState(0)
  const typed = useRef<Typed | null | undefined>(undefined)
  if (typed.current === undefined) {
    const saved = readDraft(draftKey)
    typed.current = saved && { ...saved, sent: false, failed: false }
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const composing = useRef(false)
  const focused = useRef(false)
  const latest = useRef(props)
  latest.current = props

  const set = useRef((next: Typed | null) => {
    typed.current = next
    redraw((n) => n + 1)
  }).current

  const commit = useRef(async () => {
    clearTimeout(timer.current)
    const { value, onCommit, required, disabled, multiline, draftKey } = latest.current
    const now = typed.current
    if (!now || now.sent || disabled || composing.current) return
    const next = multiline ? now.text : now.text.trim()
    if (required && !next) return
    if (next === value) {
      clearDraft(draftKey)
      return set(focused.current ? { ...now, base: value, sent: true, failed: false } : null)
    }
    if (value !== now.base) return // 家人同時改過，等使用者選

    set({ ...now, base: next, sent: true, failed: false })
    const result = await sendDraft(draftKey, now.text, () => onCommit(next))
    const after = typed.current
    if (result === 'saved') return
    // 沒存到：畫面會退回 value，把打的字放回來
    if (after && !after.sent) set({ ...after, base: value })
    else set(result === 'retry' ? { ...now, sent: false, failed: true } : null)
  }).current

  useEffect(() => {
    if (!draftKey) return
    openFields.add(draftKey)
    return () => void openFields.delete(draftKey)
  }, [draftKey])

  // 打開欄位時有上次沒送出的字，或剛恢復連線
  useEffect(() => {
    if (!disabled && typed.current && !typed.current.sent) timer.current = setTimeout(commit, IDLE_MS)
    return () => clearTimeout(timer.current)
  }, [disabled, commit])

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && void commit()
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      void commit()
    }
  }, [commit])

  const schedule = () => {
    clearTimeout(timer.current)
    // 時間欄位打到一半時內容是空的，等離開欄位才當作清除
    const halfTyped = type === 'time' && typed.current?.text === ''
    if (!composing.current && !halfTyped) timer.current = setTimeout(commit, IDLE_MS)
  }

  const change = (text: string) => {
    const old = typed.current
    const base = old && !old.sent ? old.base : value
    set({ text, base, sent: false, failed: false })
    if (!composing.current) saveDraft(draftKey, { text, base })
    schedule()
  }

  const input = {
    id,
    maxLength,
    placeholder,
    readOnly: disabled,
    onChange: (e: { target: { value: string } }) => change(e.target.value),
    onCompositionStart: () => {
      composing.current = true
      clearTimeout(timer.current)
    },
    onCompositionEnd: () => {
      composing.current = false
      if (typed.current && !typed.current.sent) change(typed.current.text)
    },
    onFocus: () => {
      focused.current = true
    },
    onBlur: () => {
      focused.current = false
      composing.current = false
      void commit()
      const now = typed.current
      const empty = props.required && !now?.text.trim()
      if (now && (now.sent || empty)) {
        if (empty) clearDraft(draftKey)
        set(null)
      }
    },
  }

  const now = typed.current
  // 送出之後 value 又變了，表示家人改過，直接顯示新的
  const shown = now && !(now.sent && value !== now.base) ? now.text : value
  const conflict = now && !now.sent && value !== now.base && value !== now.text

  return (
    <div className={`field ${className ?? ''}`}>
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea rows={3} {...input} value={shown} />
      ) : (
        <input type={type} {...input} value={shown} onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          if (e.key === 'Enter' && !isComposingKey(e)) e.currentTarget.blur()
        }} />
      )}
      {conflict ? (
        <div className="conflict" role="alert">
          <p>{value ? <>家人剛改成「{value}」</> : '家人剛清空了這一格'}，要留哪一個？</p>
          <div className="row">
            <button type="button" className="btn dark" disabled={disabled} onClick={() => {
              set({ ...now, base: value })
              saveDraft(draftKey, { text: now.text, base: value })
              void commit()
            }}>用我的</button>
            <button type="button" className="btn" onClick={() => {
              clearDraft(draftKey)
              set(null)
            }}>用家人的</button>
          </div>
        </div>
      ) : (
        now?.failed && <small>還沒存到，會再試一次</small>
      )}
    </div>
  )
}
