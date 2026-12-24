import { useEffect, useState } from 'react'
import { type Avatars, getAvatars } from './api'
import type { Member } from './types'

function load(key: string): Avatars {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') as Avatars
  } catch {
    return {}
  }
}

/** 每位成員的大頭貼（成員編號 → 圖片）。存在手機裡，只重抓有變的 */
export function useAvatars(tripId: string, members: Member[]): Record<string, string> {
  const key = `avatars:${tripId}`
  const [avatars, setAvatars] = useState<Avatars>({})
  useEffect(() => setAvatars(load(key)), [key])

  const wanted = members.filter((m) => m.avatarRev > 0).map((m) => `${m.id}:${m.avatarRev}`).join()
  useEffect(() => {
    const have = load(key)
    const stale = wanted.split(',').filter(Boolean).map((w) => w.split(':')).filter(([id, rev]) => have[id!]?.rev !== Number(rev))
    if (stale.length === 0) return
    let current = true
    getAvatars(tripId, stale.map(([id]) => id!))
      .then((fresh) => {
        const next = { ...load(key), ...fresh }
        try {
          localStorage.setItem(key, JSON.stringify(next))
        } catch {
          // 空間不足就每次重抓
        }
        if (current) setAvatars((old) => ({ ...old, ...fresh }))
      })
      .catch(() => {}) // 沒抓到就先顯示名字的第一個字，下次再試
    return () => {
      current = false
    }
  }, [key, tripId, wanted])

  return Object.fromEntries(Object.entries(avatars).map(([id, a]) => [id, a.data]))
}
