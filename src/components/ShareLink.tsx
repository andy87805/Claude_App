'use client'

import { useEffect, useState } from 'react'

export const inviteUrl = (code: string) => `${location.origin}/join#${code}`

export function ShareLink({ code, tripName }: { code: string; tripName: string }) {
  const url = inviteUrl(code)
  const [copied, setCopied] = useState(false)
  const [canShare, setCanShare] = useState(false)
  useEffect(() => setCanShare('share' in navigator), [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      document.querySelector<HTMLInputElement>('#invite-url')?.select()
    }
  }

  return (
    <div className="stack">
      <label className="field">
        <span>邀請連結</span>
        <input id="invite-url" readOnly value={url} onFocus={(e) => e.target.select()} />
      </label>
      <div className="row">
        <button type="button" className="btn dark" onClick={copy}>
          {copied ? '已複製' : '複製連結'}
        </button>
        {canShare && (
          <button type="button" className="btn" onClick={() => navigator.share({ title: tripName, text: `一起排「${tripName}」的行程`, url }).catch(() => {})}>
            傳給朋友
          </button>
        )}
      </div>
      <p className="sr" role="status">{copied ? '已複製邀請連結' : ''}</p>
    </div>
  )
}
