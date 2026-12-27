import { type Family, familyHome, isSignedIn, myTrips, type Trashed, trashedTrips, type TripSummary } from './api'
import { cachedTrips } from './tripStore'

/** stale：現在連不上，內容是這支手機之前存的 */
export type Home = { family: Family | null; trips: TripSummary[]; trash: Trashed[]; stale: boolean }

const KEY = 'family'

export async function loadFamily(): Promise<Family | null> {
  // 只是路過的人不用建立身分
  const family = (await isSignedIn()) ? await familyHome() : null
  if (family) localStorage.setItem(KEY, JSON.stringify(family))
  else localStorage.removeItem(KEY)
  return family
}

export async function loadHome(): Promise<Home> {
  try {
    const family = await loadFamily()
    const [trips, trash] = await Promise.all([(await isSignedIn()) ? myTrips() : [], family ? trashedTrips() : []])
    forget(trips)
    return { family, trips, trash, stale: false }
  } catch {
    return { family: JSON.parse(localStorage.getItem(KEY) ?? 'null'), trips: cachedTrips(localStorage), trash: [], stale: true }
  }
}

/** 已經看不到的旅程（登出、被移除、刪除），不要留在這支手機裡 */
function forget(trips: TripSummary[]) {
  const keep = new Set(trips.map((t) => `trip:${t.id}`))
  for (const k of Object.keys(localStorage)) if (k.startsWith('trip:') && !keep.has(k)) localStorage.removeItem(k)
  if (trips.length === 0 && !localStorage.getItem(KEY)) localStorage.removeItem('faces')
}
