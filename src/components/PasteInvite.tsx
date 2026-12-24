'use client'

import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'
import { inviteCode } from '@/lib/invite'

/** 從手機桌面打開時沒有網址列，所以可以直接貼上家人傳的訊息 */
export function PasteInvite() {
  const router = useRouter()
  const [text, setText] = useState('')
  const [wrong, setWrong] = useState(false)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const code = inviteCode(text)
    setWrong(!code)
    if (code) router.push(`/join#${code}`)
  }

  return (
    <form className="tile stack paste" onSubmit={submit}>
      <label className="field">
        <span>貼上家人傳的連結</span>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="整段訊息貼上也可以" autoComplete="off" autoCapitalize="none" spellCheck={false} required />
      </label>
      {wrong && <p className="note warn" role="alert">這不是邀請連結。請貼上家人傳給你的整段訊息，裡面有一長串英文和數字。</p>}
      <button className="btn dark">加入旅程</button>
    </form>
  )
}
