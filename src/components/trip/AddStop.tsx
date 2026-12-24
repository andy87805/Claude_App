'use client'

import { useId, useState } from 'react'
import { isComposingKey } from '@/lib/ime'

export function AddStop({ onAdd, disabled }: { onAdd(name: string): void; disabled: boolean }) {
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
        <label htmlFor={id}>加一個地點</label>
        <input id={id} value={name} maxLength={40} readOnly={disabled} placeholder="例如：安平古堡" enterKeyHint="done"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !isComposingKey(e)) add()
          }} />
      </div>
      <button type="button" className="btn dark" disabled={disabled} onClick={add}>加入</button>
    </div>
  )
}
