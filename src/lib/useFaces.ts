import { useEffect, useState } from 'react'
import { type Faces, getFaces } from './api'

const KEY = 'faces'

function load(): Faces {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Faces
  } catch {
    return {}
  }
}

/** 大頭貼編號 → 圖片。存在手機裡，每趟旅程共用，只重抓有變的 */
export function useFaces(list: { face: string; avatarRev: number }[]): Record<string, string> {
  const [faces, setFaces] = useState<Faces>({})
  useEffect(() => setFaces(load()), [])

  const wanted = list.filter((m) => m.avatarRev > 0).map((m) => `${m.face}:${m.avatarRev}`).join()
  useEffect(() => {
    const have = load()
    const stale = wanted.split(',').filter(Boolean).map((w) => w.split(':')).filter(([id, rev]) => have[id!]?.rev !== Number(rev))
    if (stale.length === 0) return
    let current = true
    getFaces(stale.map(([id]) => id!))
      .then((fresh) => {
        try {
          localStorage.setItem(KEY, JSON.stringify({ ...load(), ...fresh }))
        } catch {
          // 空間不足就每次重抓
        }
        if (current) setFaces((old) => ({ ...old, ...fresh }))
      })
      .catch(() => {}) // 沒抓到就先顯示名字的第一個字，下次再試
    return () => {
      current = false
    }
  }, [wanted])

  return Object.fromEntries(Object.entries(faces).map(([id, f]) => [id, f.data]))
}

export const usePeopleFaces = (people: { id: string; avatarRev: number }[]) => useFaces(people.map((p) => ({ face: p.id, avatarRev: p.avatarRev })))
