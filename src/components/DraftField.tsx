'use client'

import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { isComposingKey } from '@/lib/ime'

const IDLE_MS = 800

type Props = {
  label: string
  value: string
  onCommit(value: string): void
  maxLength?: number
  required?: boolean
  /** 不能修改時（例如離線）保留打到一半的字，恢復後再送出 */
  disabled?: boolean
  multiline?: boolean
  type?: 'text' | 'time'
  placeholder?: string
  hideLabel?: boolean
  className?: string
}

/**
 * 會自動儲存的欄位：停止輸入 0.8 秒或離開時送出。
 * 打字期間顯示自己的草稿，不會被家人同時的修改蓋掉。
 */
export function DraftField(props: Props) {
  const { label, value, maxLength, disabled = false, multiline = false, type = 'text', placeholder, hideLabel, className } = props
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const composing = useRef(false)
  const focused = useRef(false)
  /** 還沒送出的內容；null 表示都送出了 */
  const unsent = useRef<string | null>(null)
  const latest = useRef(props)
  latest.current = props

  const commit = useRef(() => {
    clearTimeout(timer.current)
    const { value, onCommit, required, disabled, multiline } = latest.current
    if (unsent.current === null || disabled) return
    const next = multiline ? unsent.current : unsent.current.trim()
    if (required && !next) return
    unsent.current = null
    if (next !== value) onCommit(next)
  }).current

  useEffect(() => {
    if (disabled || focused.current) return
    commit()
    setDraft(null)
  }, [disabled, commit])

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && commit()
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      commit()
    }
  }, [commit])

  const schedule = () => {
    clearTimeout(timer.current)
    // 時間欄位打到一半時內容是空的，等離開欄位才當作清除
    const halfTyped = latest.current.type === 'time' && unsent.current === ''
    if (!composing.current && !halfTyped) timer.current = setTimeout(commit, IDLE_MS)
  }

  const input = {
    id,
    value: draft ?? value,
    maxLength,
    placeholder,
    readOnly: disabled,
    onChange: (e: { target: { value: string } }) => {
      setDraft(e.target.value)
      unsent.current = e.target.value
      schedule()
    },
    onCompositionStart: () => {
      composing.current = true
      clearTimeout(timer.current)
    },
    onCompositionEnd: () => {
      composing.current = false
      if (unsent.current !== null) schedule()
    },
    onFocus: () => {
      focused.current = true
    },
    onBlur: () => {
      focused.current = false
      composing.current = false
      if (latest.current.disabled && unsent.current !== null) return
      commit()
      unsent.current = null
      setDraft(null)
    },
  }

  return (
    <div className={`field ${className ?? ''}`}>
      <label htmlFor={id} className={hideLabel ? 'sr' : undefined}>{label}</label>
      {multiline ? (
        <textarea rows={3} {...input} />
      ) : (
        <input type={type} {...input} onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          if (e.key === 'Enter' && !isComposingKey(e)) e.currentTarget.blur()
        }} />
      )}
    </div>
  )
}
