'use client'

import { useId, useState } from 'react'
import { isComposingKey } from '@/lib/ime'

type Props = {
  label: string
  placeholder: string
  onAdd(name: string): void
  disabled: boolean
}

/** 打一個名稱就加入，可以連續加 */
export function AddField({ label, placeholder, onAdd, disabled }: Props) {
  const id = useId()
  const [name, setName] = useState('')

  const add = () => {
    const clean = name.trim()
    if (!clean || disabled) return
    onAdd(clean)
    setName('')
  }

  return (
    <div className="add">
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <input id={id} value={name} maxLength={40} readOnly={disabled} placeholder={placeholder} enterKeyHint="done"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || isComposingKey(e)) return
            e.preventDefault() // 不然同一下 Enter 會按到剛打開的視窗的「關閉」
            add()
          }} />
      </div>
      <button type="button" className="btn dark" disabled={disabled} onClick={add}>加入</button>
    </div>
  )
}
