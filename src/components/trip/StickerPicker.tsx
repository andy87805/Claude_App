import { useId, useRef, useState } from 'react'
import { Sticker } from '@/components/Sticker'
import { STICKERS, stickerLabel } from '@/lib/stickers'

type Props = { value: string; disabled: boolean; onPick(id: string): void }

export function StickerPicker({ value, disabled, onPick }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  return (
    <div className="picker" onKeyDown={(e) => open && e.key === 'Escape' && close()}>
      <button ref={button} type="button" className="btn pick-button" disabled={disabled} aria-expanded={open} aria-controls={id}
        aria-label={`貼紙：${stickerLabel(value)}，點一下更換`} onClick={() => setOpen(!open)}>
        <Sticker id={value} size={38} />
        <span>換貼紙</span>
      </button>
      {open && (
        <div id={id} className="choices" role="group" aria-label="選一張貼紙">
          {STICKERS.map((s) => (
            <button key={s.id} type="button" aria-label={s.label} aria-pressed={s.id === value} disabled={disabled}
              onClick={() => {
                if (s.id !== value) onPick(s.id)
                close()
              }}>
              <Sticker id={s.id} size={44} />
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
