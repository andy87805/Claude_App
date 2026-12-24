'use client'

import { useEffect } from 'react'

/** 沒有網路時也能打開看過的旅程，見 public/sw.js */
export function OfflineReady() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker
      .register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then((r) => r.active?.postMessage('save'))
      .catch(() => {}) // 無痕模式等情況不支援，只是離線時打不開
    void navigator.storage?.persist?.().catch(() => {})
  }, [])
  return null
}
