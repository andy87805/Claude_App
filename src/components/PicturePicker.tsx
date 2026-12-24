'use client'

import { shrinkAvatar } from '@/lib/avatar'
import { Avatar } from './Avatar'

type Props = {
  memberId: string
  name: string
  label: string
  src?: string | null | undefined
  size?: number
  disabled?: boolean
  onPick(picture: string): void
  onError(message: string): void
}

export function PicturePicker({ memberId, name, label, src, size = 52, disabled, onPick, onError }: Props) {
  return (
    <label className="pick" title="選大頭貼">
      <Avatar memberId={memberId} name={name} src={src} size={size} />
      <input type="file" accept="image/*" aria-label={label} disabled={disabled} onChange={async (e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file) return
        try {
          onPick(await shrinkAvatar(file))
        } catch {
          onError('這張圖打不開，請換一張')
        }
      }} />
    </label>
  )
}
