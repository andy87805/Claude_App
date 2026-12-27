import { type Family, familyHome, isSignedIn, myTrips, sendOp, type Trashed, trashedTrips, type TripSummary } from './api'
import { isQueue, sendQueued, tripOfQueue } from './queue'
import { cachedTrips } from './tripStore'

/** stale：現在連不上，內容是這支手機之前存的 */
export type Home = { family: Family | null; trips: TripSummary[]; trash: Trashed[]; stale: boolean; /** 沒網路時改的，沒被接受的是哪幾項 */ lost: string[] }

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
    const lost = (await isSignedIn()) ? await sendQueued(localStorage, sendOp) : []
    const family = await loadFamily()
    const [trips, trash] = await Promise.all([(await isSignedIn()) ? myTrips() : [], family ? trashedTrips() : []])
    forget(trips)
    return { family, trips, trash, stale: false, lost }
  } catch {
    return { family: JSON.parse(localStorage.getItem(KEY) ?? 'null'), trips: cachedTrips(localStorage), trash: [], stale: true, lost: [] }
  }
}

/** 已經看不到的旅程（登出、被移除、刪除），不要留在這支手機裡 */
function forget(trips: TripSummary[]) {
  const keep = new Set(trips.map((t) => `trip:${t.id}`))
  for (const k of Object.keys(localStorage)) {
    if ((k.startsWith('trip:') && !keep.has(k)) || (isQueue(k) && !keep.has(`trip:${tripOfQueue(k)}`))) localStorage.removeItem(k)
  }
  if (trips.length === 0 && !localStorage.getItem(KEY)) localStorage.removeItem('faces')
}

/** 還沒結束的由近到遠；結束的隔天起算去過，由新到舊 */
export function splitTrips(trips: TripSummary[], today: string): { coming: TripSummary[]; past: TripSummary[] } {
  return { coming: trips.filter((t) => t.endDate >= today), past: trips.filter((t) => t.endDate < today).sort((a, b) => b.startDate.localeCompare(a.startDate)) }
}

/** 改好名稱後，畫面上的也換掉 */
export const renamed = (home: Home, id: string, name: string): Home => ({ ...home, trips: home.trips.map((t) => (t.id === id ? { ...t, name } : t)) })
