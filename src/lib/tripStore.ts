import { type ApiErrorCode, codeOf } from './apiError'
import type * as Api from './api'
import { applyOp } from './ops'
import { clearQueued, dropQueued, labelOf, loadQueued, lostText, type Queued, saveQueued, stamp } from './queue'
import type { Op, Snapshot } from './types'

export type TripStatus = 'loading' | 'live' | 'offline' | 'gone' | 'unavailable'

/** saved：存到了；queued：記在這支手機裡，連上網路會自動送；retry：沒送到，可以再試；rejected：伺服器不接受（例如地點已經被刪除） */
export type SaveResult = 'saved' | 'queued' | 'retry' | 'rejected'

export type TripState = {
  /** 伺服器的行程，加上這支手機還沒確認的修改 */
  view: Snapshot | null
  status: TripStatus
  /** 目前行程是什麼時候從伺服器讀到的 */
  savedAt: string | null
  /** 正在看這趟旅程的成員 */
  online: string[]
  notice: string | null
  /** 等著送出的修改。有網路時正在送的不算 */
  waiting: Op[]
}

export type TripStore = {
  start(): void
  stop(): void
  dispatch(op: Op): Promise<SaveResult>
  undo(changeId: string, force?: boolean): Promise<'ok' | 'conflict' | 'failed'>
  notify(message: string): void
  clearNotice(): void
  refresh(): void
  getState(): TripState
  subscribe(fn: () => void): () => void
}

export type TripStoreDeps = Pick<typeof Api, 'getTrip' | 'sendOp' | 'undoChange' | 'subscribeTrip'> & { storage: Storage }

/** rev：伺服器確認後的版本號，還沒確認時為 null */
type Pending = Queued & { rev: number | null; /** 要等網路 */ late: boolean; done(result: SaveResult): void }

const RETRY_MS = [1000, 2000, 4000]
/** 即時通知偶爾會漏，所以連上後補讀一次，平常每分鐘也讀一次 */
const AFTER_CONNECT_MS = 5000
const POLL_MS = 60_000
const RECOVER_MS = 10_000
/** 讀取失敗一兩次很常見，先重試，不要馬上鎖住畫面 */
const READ_RETRY_MS = [300, 1500]
/** 打開時等這麼久還讀不到，就說明現在看到的是存下來的行程 */
const SLOW_START_MS = 5000

const NEED_NET = '連上網路後才能復原'
const NOT_SAVED = '剛才的修改沒有存到，請再試一次'
const OP_FAILED: Partial<Record<ApiErrorCode, string>> = { gone: '這個地點剛才被家人刪除了', trip_changed: '家人剛才也改了日期，請再看一次' }
/** 「剛才被刪除」對打包、想去清單的意思不一樣 */
function failText(op: Op, code: ApiErrorCode): string {
  if (op.t.startsWith('pack')) return NOT_SAVED
  if (code === 'gone' && op.t === 'stop.add') return '家人剛才已經先排好了'
  if (code === 'gone' && op.t.startsWith('wish')) return '這個地方剛才被拿掉了'
  if (code === 'gone' && op.t.startsWith('cost')) return '這筆帳剛才被刪掉了'
  return OP_FAILED[code] ?? NOT_SAVED
}
const UNDO_FAILED: Partial<Record<ApiErrorCode, string>> = { gone: '這項修改已經沒辦法復原了', invalid_input: '這項修改已經沒辦法復原了' }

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
        return [{ id: trip.id, name: trip.name, startDate: trip.startDate, endDate: trip.endDate, tz: trip.tz, place: trip.place, country: trip.country }]
      } catch {
        return []
      }
    })
    .sort((a, b) => (a.startDate < b.startDate ? -1 : 1))
}

/** 加上這支手機還沒送出的修改 */
export const withWaiting = (storage: Storage, base: Snapshot) => loadQueued(storage, base.trip.id).reduce((s, q) => applyOp(s, q.op), base)

/** 這支手機存過的一趟旅程，沒存過是 null */
export function savedTrip(storage: Storage, tripId: string): Snapshot | null {
  try {
    const saved = JSON.parse(storage.getItem(`trip:${tripId}`) ?? 'null') as { snapshot: Snapshot } | null
    return saved && withWaiting(storage, saved.snapshot)
  } catch {
    return null
  }
}

export function createTripStore(tripId: string, deps: TripStoreDeps): TripStore {
  const cacheKey = `trip:${tripId}`
  const listeners = new Set<() => void>()
  let base: Snapshot | null = null
  let pending: Pending[] = []
  let state: TripState = { view: null, status: 'loading', savedAt: null, online: [], notice: null, waiting: [] }
  let loaded = false
  /** 剛送失敗，到這個時間之前不再送 */
  let coolUntil = 0
  /** 沒網路時改的，伺服器不接受的 */
  let lost: string[] = []

  let running = false
  let reading = false
  let readAgain = false
  let wantRev = 0
  let sending = false
  let unsubscribe: (() => void) | null = null
  let pollTimer: ReturnType<typeof setTimeout> | undefined
  let connectTimer: ReturnType<typeof setTimeout> | undefined
  let slowTimer: ReturnType<typeof setTimeout> | undefined

  function emit(patch: Partial<TripState> = {}) {
    const view = base && pending.reduce((s, p) => applyOp(s, p.op), base)
    state = { ...state, ...patch, view, waiting: pending.filter((p) => p.late && p.rev === null).map((p) => p.op) }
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

  function loadQueue() {
    loaded = true
    const saved = loadQueued(deps.storage, tripId).map((q): Pending => ({ ...q, rev: null, late: true, done: () => {} }))
    if (!saved.length) return
    pending = [...saved, ...pending]
    emit()
  }

  /** 還沒送到的都改成等網路 */
  function postpone() {
    const waiting = pending.filter((p) => p.rev === null)
    waiting.forEach((p) => {
      p.late = true
      p.done('queued')
    })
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
    pollTimer = setTimeout(() => refresh(), state.status === 'live' && pending.every((p) => p.rev !== null) ? POLL_MS : RECOVER_MS)
  }

  const downStatus = () => (navigator.onLine ? 'unavailable' : 'offline')

  /** 讀一次，沒網路以外的失敗會重試。期間又有人要求重讀時，不用等 */
  async function read(): Promise<Snapshot> {
    for (const wait of READ_RETRY_MS) {
      try {
        return await deps.getTrip(tripId)
      } catch (e) {
        if (codeOf(e) !== 'network' || !navigator.onLine) throw e
        if (!readAgain) await sleep(wait)
        readAgain = false
      }
    }
    return deps.getTrip(tripId)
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
        const next = await read()
        if (!base || next.trip.rev >= base.trip.rev) base = next
        dropConfirmed()
        const savedAt = new Date().toISOString()
        saveCache(savedAt)
        emit({ status: 'live', savedAt })
        connect()
        void flush()
        if (!readAgain && base.trip.rev >= wantRev) break
      }
    } catch (e) {
      const code = codeOf(e)
      if (code === 'not_member') {
        base = null
        pending = []
        clearQueued(deps.storage, tripId)
        deps.storage.removeItem(cacheKey)
        disconnect()
        emit({ status: 'gone', savedAt: null, online: [] })
      } else {
        emit({ status: downStatus() })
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
        if (!up) emit({ online: [] })
        void refresh() // 沒連上也讀一次：可能是剛被移除，伺服器不讓連
        if (!up) return
        connectTimer = setTimeout(() => void refresh(), AFTER_CONNECT_MS)
      },
      onFailed: () => {
        // 還沒開始就失敗（例如換不到新憑證），不會自己重連。下次讀取成功時再連一次
        disconnect()
        emit({ online: [] })
        connectTimer = setTimeout(() => void refresh(), RECOVER_MS)
      },
    })
  }

  function disconnect() {
    clearTimeout(connectTimer)
    unsubscribe?.()
    unsubscribe = null
  }

  const canSend = () => navigator.onLine && (state.status === 'live' || state.status === 'loading')

  /** 依順序一次送一個 */
  async function flush() {
    if (sending || !canSend() || Date.now() < coolUntil) return
    sending = true
    for (let next = pending.find((p) => p.rev === null); next; next = pending.find((p) => p.rev === null)) {
      const { id, op, label } = next
      try {
        const rev = await withRetry(() => deps.sendOp(tripId, id, op))
        dropQueued(deps.storage, tripId, id)
        pending = pending.map((p) => (p.id === id ? { ...p, rev } : p))
        next.done('saved')
        dropConfirmed()
        if (next.late) emit()
        if (pending.some((p) => p.id === id)) void refresh(rev)
      } catch (e) {
        const code = codeOf(e)
        if (code === 'network') {
          // 後面排隊的也送不出去，全部留著，等一下再送
          coolUntil = Date.now() + RECOVER_MS
          postpone()
          emit()
          void refresh()
          break
        }
        dropQueued(deps.storage, tripId, id)
        pending = pending.filter((p) => p.id !== id)
        if (next.late) lost.push(label)
        emit(next.late ? {} : { notice: failText(op, code) })
        next.done('rejected')
        void refresh()
        if (code === 'not_member') break
      }
    }
    sending = false
    if (lost.length && state.status !== 'gone') emit({ notice: lostText([...new Set(lost)]) })
    lost = []
  }

  const onVisible = () => {
    if (document.visibilityState === 'visible') void refresh()
    else clearTimeout(pollTimer)
  }
  const onOnline = () => {
    coolUntil = 0
    void refresh()
  }
  const onOffline = () => {
    postpone()
    if (state.status !== 'gone') emit({ status: 'offline', online: [] })
  }

  return {
    start() {
      if (running) return
      running = true
      if (!base) loadCache()
      if (!loaded) loadQueue()
      document.addEventListener('visibilitychange', onVisible)
      window.addEventListener('online', onOnline)
      window.addEventListener('offline', onOffline)
      connect()
      slowTimer = setTimeout(() => state.status === 'loading' && emit({ status: downStatus() }), SLOW_START_MS)
      void refresh()
    },
    stop() {
      running = false
      clearTimeout(slowTimer)
      clearTimeout(pollTimer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      disconnect()
    },
    dispatch(op) {
      const { view } = state
      if (!view || state.status === 'gone') return Promise.resolve('retry')
      return new Promise((done) => {
        const late = !canSend() || pending.some((p) => p.late && p.rev === null)
        const item: Queued = { id: crypto.randomUUID(), op, at: stamp(), label: labelOf(op, view) }
        saveQueued(deps.storage, tripId, item)
        pending = [...pending, { ...item, rev: null, late, done }]
        if (late) done('queued')
        emit()
        void flush()
      })
    },
    async undo(changeId, force = false) {
      if (!canSend()) {
        emit({ notice: NEED_NET })
        return 'failed'
      }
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
