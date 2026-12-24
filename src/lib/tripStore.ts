import { type ApiErrorCode, codeOf } from './apiError'
import type * as Api from './api'
import { applyOp } from './ops'
import type { Op, Snapshot } from './types'

export type TripStatus = 'loading' | 'live' | 'offline' | 'gone' | 'unavailable'

export type TripState = {
  /** 伺服器的行程，加上這支手機還沒確認的修改 */
  view: Snapshot | null
  status: TripStatus
  /** 目前行程是什麼時候從伺服器讀到的 */
  savedAt: string | null
  /** 正在看這趟旅程的成員 */
  online: string[]
  notice: string | null
}

export type TripStore = {
  start(): void
  stop(): void
  dispatch(op: Op): void
  undo(changeId: string, force?: boolean): Promise<'ok' | 'conflict' | 'failed'>
  notify(message: string): void
  clearNotice(): void
  refresh(): void
  getState(): TripState
  subscribe(fn: () => void): () => void
}

export type TripStoreDeps = Pick<typeof Api, 'getTrip' | 'sendOp' | 'undoChange' | 'subscribeTrip'> & { storage: Storage }

/** rev：伺服器確認後的版本號，還沒確認時為 null */
type Pending = { id: string; op: Op; rev: number | null }

const RETRY_MS = [1000, 2000, 4000]
/** 即時通知偶爾會漏，所以連上後補讀一次，平常每分鐘也讀一次 */
const AFTER_CONNECT_MS = 5000
const POLL_MS = 60_000
const RECOVER_MS = 10_000

const OFFLINE = '目前離線，連上網路後才能修改'
const NOT_SAVED = '剛才的修改沒有存到，請再試一次'
const OP_FAILED: Partial<Record<ApiErrorCode, string>> = { gone: '這個地點剛才被家人刪除了' }
const UNDO_FAILED: Partial<Record<ApiErrorCode, string>> = { gone: '這項修改已經沒辦法復原了' }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function withRetry<T>(run: () => Promise<T>): Promise<T> {
  for (const wait of RETRY_MS) {
    try {
      return await run()
    } catch (e) {
      if (codeOf(e) !== 'network') throw e
      await sleep(wait)
    }
  }
  return run()
}

/** 這支手機存過的旅程，連不上時顯示在首頁 */
export function cachedTrips(storage: Storage): Api.TripSummary[] {
  return Object.keys(storage)
    .filter((k) => k.startsWith('trip:'))
    .flatMap((k) => {
      try {
        const { trip } = JSON.parse(storage.getItem(k)!).snapshot as Snapshot
        return [{ id: trip.id, name: trip.name, startDate: trip.startDate, endDate: trip.endDate }]
      } catch {
        return []
      }
    })
    .sort((a, b) => (a.startDate < b.startDate ? -1 : 1))
}

export function createTripStore(tripId: string, deps: TripStoreDeps): TripStore {
  const cacheKey = `trip:${tripId}`
  const listeners = new Set<() => void>()
  let base: Snapshot | null = null
  let pending: Pending[] = []
  let state: TripState = { view: null, status: 'loading', savedAt: null, online: [], notice: null }

  let running = false
  let reading = false
  let readAgain = false
  let wantRev = 0
  let sending = false
  let unsubscribe: (() => void) | null = null
  let pollTimer: ReturnType<typeof setTimeout> | undefined
  let connectTimer: ReturnType<typeof setTimeout> | undefined

  function emit(patch: Partial<TripState> = {}) {
    const view = base && pending.reduce((s, p) => applyOp(s, p.op), base)
    state = { ...state, ...patch, view }
    listeners.forEach((fn) => fn())
  }

  function loadCache() {
    try {
      const saved = JSON.parse(deps.storage.getItem(cacheKey) ?? 'null') as { savedAt: string; snapshot: Snapshot } | null
      if (!saved) return
      base = saved.snapshot
      emit({ savedAt: saved.savedAt })
    } catch {
      // 快取壞掉就當作沒有
    }
  }

  function saveCache(savedAt: string) {
    try {
      deps.storage.setItem(cacheKey, JSON.stringify({ savedAt, snapshot: base }))
    } catch {
      // 空間不足或無痕模式：只是離線時看不到，不影響使用
    }
  }

  function dropConfirmed() {
    const rev = base?.trip.rev ?? 0
    pending = pending.filter((p) => p.rev === null || p.rev > rev)
  }

  function schedulePoll() {
    clearTimeout(pollTimer)
    if (!running || document.visibilityState === 'hidden' || state.status === 'gone') return
    pollTimer = setTimeout(() => refresh(), state.status === 'live' ? POLL_MS : RECOVER_MS)
  }

  /** 重新讀取整份行程。同時間只跑一個，期間又有要求時，結束後再讀一次 */
  async function refresh(rev?: number) {
    if (rev !== undefined) wantRev = Math.max(wantRev, rev)
    if (reading) {
      if (rev === undefined) readAgain = true
      return
    }
    reading = true
    try {
      // 最多連續讀 3 次，避免版本號對不上時停不下來
      for (let i = 0; i < 3; i++) {
        readAgain = false
        const next = await deps.getTrip(tripId)
        if (!base || next.trip.rev >= base.trip.rev) base = next
        dropConfirmed()
        const savedAt = new Date().toISOString()
        saveCache(savedAt)
        emit({ status: 'live', savedAt })
        connect()
        if (!readAgain && base.trip.rev >= wantRev) break
      }
    } catch (e) {
      const code = codeOf(e)
      if (code === 'not_member') {
        base = null
        pending = []
        deps.storage.removeItem(cacheKey)
        disconnect()
        emit({ status: 'gone', savedAt: null, online: [] })
      } else {
        emit({ status: navigator.onLine ? 'unavailable' : 'offline' })
      }
    } finally {
      reading = false
      wantRev = 0
      schedulePoll()
    }
  }

  function connect() {
    if (unsubscribe || !running || !base) return
    unsubscribe = deps.subscribeTrip(tripId, base.me, {
      onChange: (rev) => {
        if (rev > (base?.trip.rev ?? 0)) void refresh(rev)
      },
      onOnline: (online) => emit({ online }),
      onStatus: (up) => {
        clearTimeout(connectTimer)
        if (!up) return emit({ online: [] })
        void refresh()
        connectTimer = setTimeout(() => void refresh(), AFTER_CONNECT_MS)
      },
    })
  }

  function disconnect() {
    clearTimeout(connectTimer)
    unsubscribe?.()
    unsubscribe = null
  }

  /** 依順序一次送一個 */
  async function flush() {
    if (sending) return
    sending = true
    for (let next = pending.find((p) => p.rev === null); next; next = pending.find((p) => p.rev === null)) {
      const { id, op } = next
      try {
        const rev = await withRetry(() => deps.sendOp(tripId, id, op))
        pending = pending.map((p) => (p.id === id ? { ...p, rev } : p))
        dropConfirmed()
        if (pending.some((p) => p.id === id)) void refresh(rev)
      } catch (e) {
        const code = codeOf(e)
        // 連不上時，後面排隊的修改也送不出去，一起退回
        pending = pending.filter((p) => (code === 'network' ? p.rev !== null : p.id !== id))
        emit({ notice: OP_FAILED[code] ?? NOT_SAVED })
        void refresh()
      }
    }
    sending = false
  }

  function canEdit(): boolean {
    if (!base || state.status === 'gone') return false
    if (navigator.onLine && (state.status === 'live' || state.status === 'loading')) return true
    emit({ notice: OFFLINE })
    return false
  }

  const onVisible = () => {
    if (document.visibilityState === 'visible') void refresh()
    else clearTimeout(pollTimer)
  }
  const onOnline = () => void refresh()
  const onOffline = () => {
    if (state.status !== 'gone') emit({ status: 'offline', online: [] })
  }

  return {
    start() {
      if (running) return
      running = true
      if (!base) loadCache()
      document.addEventListener('visibilitychange', onVisible)
      window.addEventListener('online', onOnline)
      window.addEventListener('offline', onOffline)
      connect()
      void refresh()
    },
    stop() {
      running = false
      clearTimeout(pollTimer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      disconnect()
    },
    dispatch(op) {
      if (!canEdit()) return
      pending = [...pending, { id: crypto.randomUUID(), op, rev: null }]
      emit()
      void flush()
    },
    async undo(changeId, force = false) {
      if (!canEdit()) return 'failed'
      const id = crypto.randomUUID()
      try {
        void refresh(await withRetry(() => deps.undoChange(tripId, changeId, id, force)))
        return 'ok'
      } catch (e) {
        const code = codeOf(e)
        if (code === 'undo_conflict') return 'conflict'
        emit({ notice: UNDO_FAILED[code] ?? NOT_SAVED })
        void refresh()
        return 'failed'
      }
    },
    notify: (notice) => emit({ notice }),
    clearNotice: () => emit({ notice: null }),
    refresh: () => void refresh(),
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
