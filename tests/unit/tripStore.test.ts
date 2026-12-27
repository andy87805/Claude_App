// @vitest-environment jsdom
import { ApiError } from '@/lib/apiError'
import { applyOp, dayStops } from '@/lib/ops'
import { sendQueued } from '@/lib/queue'
import { cachedTrips, createTripStore, type TripStore } from '@/lib/tripStore'
import type { Op, Snapshot } from '@/lib/types'
import { snapshot, stop } from './fixtures'

/** 假的伺服器：規則與真的一樣（同一個 id 只生效一次、每次修改版本加 1） */
class FakeServer {
  snap: Snapshot = snapshot({ stops: [stop('a', 'a0')], legs: [] })
  seen = new Map<string, number>()
  sent: { id: string; op: Op }[] = []
  gets = 0
  /** 每次送出前依序取用：'lost' 表示已生效但回應沒收到 */
  sendPlan: ('ok' | 'network' | 'lost' | 'gone' | 'trip_changed')[] = []
  getPlan: (() => Promise<Snapshot>)[] = []
  cb: { onChange(rev: number): void; onOnline(ids: string[]): void; onStatus(up: boolean): void; onFailed(): void } | null = null
  announces = true

  apply(id: string, op: Op) {
    const old = this.seen.get(id)
    if (old) return old
    const next = applyOp(this.snap, op)
    const rev = this.snap.trip.rev + 1
    this.snap = { ...next, trip: { ...next.trip, rev } }
    this.seen.set(id, rev)
    if (this.announces) this.cb?.onChange(rev)
    return rev
  }
  deps = {
    storage: localStorage,
    getTrip: async () => {
      this.gets++
      const plan = this.getPlan.shift()
      return plan ? plan() : this.snap
    },
    sendOp: async (_: string, id: string, op: Op) => {
      this.sent.push({ id, op })
      const plan = this.sendPlan.shift() ?? 'ok'
      if (plan === 'network' || plan === 'gone' || plan === 'trip_changed') throw new ApiError(plan)
      const rev = this.apply(id, op)
      if (plan === 'lost') throw new ApiError('network')
      return rev
    },
    undoChange: vi.fn(async (): Promise<number> => 0),
    subscribeTrip: (_t: string, _m: string, cb: NonNullable<FakeServer['cb']>) => {
      this.cb = cb
      cb.onStatus(true)
      return () => {
        this.cb = null
      }
    },
  }
}

const add = (id: string): Op => {
  const { deleted: _, ...s } = stop(id, 'a5')
  return { t: 'stop.add', stop: s }
}
const ids = (store: TripStore) => dayStops(store.getState().view!, 'd1').map((s) => s.id)
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

let server: FakeServer
let store: TripStore
let onLine: { mockReturnValue(v: boolean): unknown }

beforeEach(async () => {
  vi.useFakeTimers()
  localStorage.clear()
  onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
  server = new FakeServer()
  store = createTripStore('t', server.deps)
  store.start()
  await settle(6000)
})
afterEach(() => {
  store.stop()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

test('修改立刻出現在畫面，確認後不會閃回舊資料', async () => {
  const seen: string[] = []
  store.subscribe(() => seen.push(ids(store).join()))
  const stale = server.snap
  server.getPlan = [async () => stale] // 確認後第一次讀到的還是舊版本
  store.dispatch(add('n'))
  expect(ids(store)).toEqual(['a', 'n'])
  await settle(1000)
  expect(new Set(seen)).toEqual(new Set(['a,n']))
  expect(store.getState().view!.trip.rev).toBe(2)
  expect(server.sent).toHaveLength(1)
})

test('送出後斷線：用同一個 id 重試，成功後只有一筆', async () => {
  server.sendPlan = ['lost', 'network']
  store.dispatch(add('n'))
  await settle(1000 + 2000 + 100)
  expect(server.sent).toHaveLength(3)
  expect(new Set(server.sent.map((s) => s.id)).size).toBe(1)
  expect(ids(store)).toEqual(['a', 'n'])
  expect(store.getState().notice).toBeNull()
})

test('重試 3 次都失敗：留在畫面上等著送，恢復後依順序送出，編號不變', async () => {
  server.sendPlan = ['network', 'network', 'network', 'network']
  store.dispatch(add('n'))
  store.dispatch({ t: 'stop.update', id: 'n', patch: { note: '跟著一起等' } })
  await settle(6900)
  expect(store.getState().waiting).toEqual([])
  await settle(200)
  expect(ids(store)).toEqual(['a', 'n'])
  expect(store.getState().waiting.map((op) => op.t)).toEqual(['stop.add', 'stop.update'])
  expect(store.getState().notice).toBeNull()
  await settle(10_000)
  expect(server.sent.map((s) => s.op.t)).toEqual([...Array(5).fill('stop.add'), 'stop.update'])
  expect(new Set(server.sent.map((s) => s.id)).size).toBe(2)
  expect(store.getState().waiting).toEqual([])
  expect(server.snap.stops.find((s) => s.id === 'n')!.note).toBe('跟著一起等')
})

test('伺服器說 gone：退回該操作，後面排隊的照送', async () => {
  server.sendPlan = ['gone']
  store.dispatch({ t: 'stop.update', id: 'a', patch: { note: '改' } })
  store.dispatch(add('n'))
  await settle(100)
  expect(store.getState().view!.stops[0]!.note).toBe('')
  expect(ids(store)).toEqual(['a', 'n'])
  expect(store.getState().notice).toBe('這個地點剛才被家人刪除了')
})

test('等待確認時收到家人的修改，兩者都在畫面上', async () => {
  server.sendPlan = ['network']
  store.dispatch(add('n'))
  await settle(100)
  server.apply('family', { t: 'stop.update', id: 'a', patch: { note: '家人寫的' } })
  await settle(100)
  expect(store.getState().view!.stops.find((s) => s.id === 'a')!.note).toBe('家人寫的')
  expect(ids(store)).toEqual(['a', 'n'])
  await settle(2000)
  expect(ids(store)).toEqual(['a', 'n'])
})

test('手機鎖屏後再打開會重新讀取', async () => {
  server.announces = false
  const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
  const before = server.gets
  await settle(3 * 3600_000)
  expect(server.gets).toBe(before) // 鎖屏時不浪費流量
  server.apply('family', add('n'))
  visible.mockReturnValue('visible')
  document.dispatchEvent(new Event('visibilitychange'))
  await settle(10)
  expect(server.gets).toBe(before + 1)
  expect(ids(store)).toEqual(['a', 'n'])
})

test('通知漏掉時，1 分鐘內仍會自己更新', async () => {
  server.announces = false
  server.apply('family', add('n'))
  await settle(60_000)
  expect(ids(store)).toEqual(['a', 'n'])
})

test('連上頻道後 5 秒會再讀一次，補上剛連線時漏掉的通知', async () => {
  server.announces = false
  server.cb!.onStatus(false)
  server.cb!.onStatus(true)
  await settle(10)
  server.apply('family', add('n'))
  await settle(5000)
  expect(ids(store)).toEqual(['a', 'n'])
})

test('即時連線被拒絕時馬上重讀：剛進來就被移除的人不用等一分鐘', async () => {
  server.getPlan = [async () => { throw new ApiError('not_member') }]
  server.cb!.onStatus(false)
  await settle(1000)
  expect(store.getState().status).toBe('gone')
})

test('讀取中又收到 5 次通知，只再讀 1 次', async () => {
  const before = server.gets
  const old = server.snap
  let release!: () => void
  server.getPlan = [() => new Promise((r) => (release = () => r(old)))]
  server.apply('f0', add('n0'))
  await settle()
  for (let i = 1; i <= 5; i++) server.apply(`f${i}`, add(`n${i}`))
  release()
  await settle()
  expect(server.gets).toBe(before + 2)
  expect(ids(store)).toHaveLength(7)
})

test('舊的讀取結果晚到，不會蓋掉較新的 rev', async () => {
  const old = server.snap
  server.apply('family', add('n'))
  await settle()
  server.getPlan = [async () => old]
  window.dispatchEvent(new Event('online'))
  await settle()
  expect(store.getState().view!.trip.rev).toBe(2)
  expect(ids(store)).toEqual(['a', 'n'])
})

const goOffline = () => {
  onLine.mockReturnValue(false)
  window.dispatchEvent(new Event('offline'))
}
const goOnline = () => {
  onLine.mockReturnValue(true)
  window.dispatchEvent(new Event('online'))
}
const queued = () => Object.keys(localStorage).filter((k) => k.startsWith('queue:'))
/** 關掉 APP 再打開 */
const reopen = async () => {
  store.stop()
  store = createTripStore('t', server.deps)
  store.start()
  await settle()
}

test('離線啟動：顯示快取與存檔時間，照樣可以改', async () => {
  server.getPlan = [async () => Promise.reject(new ApiError('network'))]
  goOffline()
  await reopen()
  const s = store.getState()
  expect(s.status).toBe('offline')
  expect(Date.parse(s.savedAt!)).toBeLessThanOrEqual(Date.now())
  expect(await store.dispatch(add('n'))).toBe('queued')
  expect(ids(store)).toEqual(['a', 'n'])
  expect(store.getState().waiting).toHaveLength(1)
  expect(server.sent).toEqual([])
})

test('離線時改的，關掉 APP 再打開還在；有網路就依順序送出並清掉', async () => {
  goOffline()
  server.getPlan = [async () => Promise.reject(new ApiError('network'))]
  for (const id of ['n1', 'n2', 'n3']) void store.dispatch(add(id))
  void store.dispatch({ t: 'stop.remove', id: 'n2' })
  await reopen()
  expect(ids(store)).toEqual(['a', 'n1', 'n3'])
  expect(store.getState().waiting).toHaveLength(4)
  goOnline()
  await settle(100)
  expect(server.sent.map(({ op }) => (op.t === 'stop.add' ? op.stop.id : op.t))).toEqual(['n1', 'n2', 'n3', 'stop.remove'])
  expect(store.getState()).toMatchObject({ status: 'live', waiting: [] })
  expect(queued()).toEqual([])
})

test('離線時改的，伺服器有幾項不接受：說明是哪幾項，其他的照存', async () => {
  goOffline()
  void store.dispatch({ t: 'stop.update', id: 'a', patch: { note: '改' } })
  void store.dispatch(add('n'))
  void store.dispatch({ t: 'stop.update', id: 'a', patch: { stayMin: 30 } })
  server.sendPlan = ['gone', 'ok', 'gone']
  goOnline()
  await settle(100)
  expect(ids(store)).toEqual(['a', 'n'])
  expect(store.getState().notice).toBe('沒網路時改的「a」沒有存到，可能已經被家人刪除了')
  expect(queued()).toEqual([])
})

test('有網路時改的不會寫成「等著送」', async () => {
  const seen: number[] = []
  store.subscribe(() => seen.push(store.getState().waiting.length))
  void store.dispatch(add('n'))
  await settle(100)
  expect(Math.max(...seen)).toBe(0)
  expect(queued()).toEqual([])
})

test('讀得到但一直送不出去：每 10 秒再試，不用等一分鐘', async () => {
  server.sendPlan = Array(4).fill('network')
  void store.dispatch(add('n'))
  await settle(7100)
  const before = server.sent.length
  await settle(10_100)
  expect(server.sent.length).toBeGreaterThan(before)
})

test('離線時不能復原別人的修改', async () => {
  goOffline()
  expect(await store.undo('c1')).toBe('failed')
  expect(store.getState().notice).toBe('連上網路後才能復原')
  expect(server.deps.undoChange).not.toHaveBeenCalled()
})

test('被移除後，等著送的也一起清掉', async () => {
  goOffline()
  void store.dispatch(add('n'))
  expect(queued()).toHaveLength(1)
  server.getPlan = [async () => Promise.reject(new ApiError('not_member'))]
  goOnline()
  await settle()
  expect(queued()).toEqual([])
})

test('沒打開那趟旅程，首頁也會把等著送的送出去；送不出去的留著', async () => {
  goOffline()
  void store.dispatch(add('n1'))
  void store.dispatch(add('n2'))
  store.stop()
  server.sendPlan = ['ok', 'network']
  await sendQueued(localStorage, server.deps.sendOp)
  expect(queued()).toHaveLength(1)
  server.sendPlan = ['gone']
  await sendQueued(localStorage, server.deps.sendOp)
  expect(queued()).toEqual([])
  expect(server.snap.stops.map((s) => s.id)).toEqual(['a', 'n1'])
})

test('用到一半斷線會標示離線，恢復後看到這段期間的修改', async () => {
  onLine.mockReturnValue(false)
  window.dispatchEvent(new Event('offline'))
  expect(store.getState().status).toBe('offline')
  server.announces = false
  server.apply('family', add('n'))
  onLine.mockReturnValue(true)
  window.dispatchEvent(new Event('online'))
  await settle()
  expect(store.getState().status).toBe('live')
  expect(ids(store)).toEqual(['a', 'n'])
})

test('被移除後狀態為 gone，快取已清除', async () => {
  expect(localStorage.getItem('trip:t')).not.toBeNull()
  server.getPlan = [async () => Promise.reject(new ApiError('not_member'))]
  server.cb!.onChange(99)
  await settle()
  expect(store.getState()).toMatchObject({ status: 'gone', view: null })
  expect(localStorage.getItem('trip:t')).toBeNull()
})

test('有網路但伺服器連不上：狀態為 unavailable，仍顯示快取，恢復後自動回來', async () => {
  store.stop()
  const down = async () => Promise.reject(new ApiError('network'))
  server.getPlan = Array(6).fill(down)
  store = createTripStore('t', server.deps)
  store.start()
  await settle(3000)
  expect(store.getState().status).toBe('unavailable')
  expect(ids(store)).toEqual(['a'])
  await settle(25_000)
  expect(store.getState().status).toBe('live')
})

test('復原：衝突時回傳 conflict，其他失敗顯示通知，斷線時用同一個 id 重試', async () => {
  const undo = server.deps.undoChange
  undo.mockRejectedValueOnce(new ApiError('undo_conflict'))
  expect(await store.undo('c1')).toBe('conflict')
  undo.mockRejectedValueOnce(new ApiError('network')).mockResolvedValueOnce(2)
  const again = store.undo('c1', true)
  await settle(1500)
  expect(await again).toBe('ok')
  const calls = undo.mock.calls as unknown as [string, string, string, boolean][]
  expect(calls[1]).toEqual(calls[2])
  expect(calls[2]![3]).toBe(true)
  undo.mockRejectedValueOnce(new ApiError('gone'))
  expect(await store.undo('c1')).toBe('failed')
  expect(store.getState().notice).toBe('這項修改已經沒辦法復原了')
})

test('嚴格模式：start、stop、start 之後仍正常運作', async () => {
  store.stop()
  store.start()
  await settle()
  store.dispatch(add('n'))
  await settle()
  expect(ids(store)).toEqual(['a', 'n'])
  expect(server.cb).not.toBeNull()
})

test('快取壞掉或存不進去時照常運作', async () => {
  store.stop()
  localStorage.setItem('trip:t', '{壞掉')
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('QuotaExceededError')
  })
  store = createTripStore('t', server.deps)
  store.start()
  await settle()
  expect(store.getState().status).toBe('live')
})

test('連不上時，首頁可以列出這支手機存過的旅程', () => {
  localStorage.setItem('trip:壞掉', '{')
  localStorage.setItem('invite:t', 'x')
  expect(cachedTrips(localStorage)).toMatchObject([{ id: 't', name: '測試旅程', startDate: '2027-02-10', endDate: '2027-02-11', tz: 'Asia/Taipei' }])
})

test('只有一次讀取失敗時馬上重試，不會鎖住畫面', async () => {
  const seen = new Set<string>()
  store.subscribe(() => seen.add(store.getState().status))
  server.getPlan = [async () => Promise.reject(new ApiError('network'))]
  store.refresh()
  await settle(1000)
  server.apply('family', add('n'))
  await settle(1000)
  expect([...seen]).toEqual(['live'])
  expect(ids(store)).toEqual(['a', 'n'])
})

test('讀取卡住又失敗時，等著的重讀會立刻進行', async () => {
  let fail!: () => void
  server.getPlan = [() => new Promise((_, reject) => (fail = () => reject(new ApiError('network'))))]
  store.refresh()
  server.announces = false
  server.apply('family', add('n'))
  store.refresh()
  fail()
  await settle(1000)
  expect(ids(store)).toEqual(['a', 'n'])
})

test('即時連線啟動失敗：之後會自己再連', async () => {
  server.cb!.onFailed()
  expect(server.cb).toBeNull()
  await settle(10_000)
  expect(server.cb).not.toBeNull()
  server.apply('family', add('n'))
  await settle(10)
  expect(ids(store)).toEqual(['a', 'n'])
})

test('打開時遲遲讀不到：5 秒後說明現在看到的是存下來的行程', async () => {
  store.stop()
  let answer!: () => void
  server.getPlan = [() => new Promise((r) => (answer = () => r(server.snap)))]
  store = createTripStore('t', server.deps)
  store.start()
  await settle(4900)
  expect(store.getState().status).toBe('loading')
  await settle(200)
  expect(store.getState().status).toBe('unavailable')
  answer()
  await settle(10)
  expect(store.getState().status).toBe('live')
})

test('dispatch 回報有沒有存到', async () => {
  const note = (text: string): Op => ({ t: 'stop.update', id: 'a', patch: { note: text } })
  expect(await store.dispatch(note('1'))).toBe('saved')
  server.sendPlan = ['gone']
  expect(await store.dispatch(note('2'))).toBe('rejected')
  server.sendPlan = ['network', 'network', 'network', 'network']
  const both = Promise.all([store.dispatch(note('3')), store.dispatch(note('4'))])
  await settle(7100)
  expect(await both).toEqual(['queued', 'queued'])
  onLine.mockReturnValue(false)
  expect(await store.dispatch(note('5'))).toBe('queued')
})

test('改日期時家人先改過了：說明原因，不套用', async () => {
  server.sendPlan = ['trip_changed']
  const { startDate, endDate } = server.snap.trip
  const result = store.dispatch({ t: 'trip.update', patch: { startDate: '2027-03-01', endDate: '2027-03-02' }, keep: 'order', was: { startDate, endDate } })
  await settle(100)
  expect(await result).toBe('rejected')
  expect(store.getState().notice).toBe('家人剛才也改了日期，請再看一次')
})

test('復原已經沒辦法做的修改（那一天被拿掉了）：說明原因', async () => {
  server.deps.undoChange.mockRejectedValueOnce(new ApiError('invalid_input'))
  expect(await store.undo('c1')).toBe('failed')
  expect(store.getState().notice).toBe('這項修改已經沒辦法復原了')
})
