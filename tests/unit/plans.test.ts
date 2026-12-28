import { planOps } from '@/lib/plans'
import type { ReadPlan } from '@/lib/reading'
import type { Op, Snapshot, Stop } from '@/lib/types'
import { day, stop } from './fixtures'

const plan = (name: string, more: Partial<ReadPlan> = {}): ReadPlan => ({ kind: 'place', name, date: null, part: '', start: null, end: null, note: '', ...more })
const view = (stops: Stop[], wishes: object[] = []) => ({ days: [day('d1'), day('d2')], stops, wishes }) as unknown as Snapshot
const added = (ops: Op[]) => ops.flatMap((op) => (op.t === 'stop.add' ? [op.stop] : []))
/** 加完以後那一天的順序 */
const order = (stops: Stop[], picks: ReadPlan[]) =>
  [...stops, ...added(planOps(view(stops), picks.map((item) => ({ item, to: 'd1' }))))].sort((a, b) => (a.rank < b.rank ? -1 : 1)).map((s) => s.name)

test('一次加很多個，照資料上的順序；有時間或寫早上下午的，插在對的地方', () => {
  expect(order([], [plan('甲'), plan('乙', { start: 720 }), plan('丙')])).toEqual(['甲', '乙', '丙'])
  const old = [stop('飛機', 'a0', { name: '飛機', fixedMin: 855 })]
  expect(order(old, [plan('逛街', { part: '早上' }), plan('買藥妝'), plan('晚餐', { part: '晚上' })])).toEqual(['逛街', '買藥妝', '飛機', '晚餐'])
  expect(order(old, [plan('散步'), plan('午餐', { start: 720 }), plan('咖啡')])).toEqual(['散步', '午餐', '咖啡', '飛機'])
  expect(order(old, [plan('散步'), plan('咖啡')])).toEqual(['飛機', '散步', '咖啡'])
})

test('每一種該有的資料；沒寫時間的不編時間，只在備註寫早上', () => {
  const [a, b, c] = added(planOps(view([]), [
    { item: plan('淺草寺', { part: '早上', note: '求籤' }), to: 'd1' },
    { item: plan('新幹線 東京到京都', { kind: 'ride', start: 1380, end: 60 }), to: 'd2' },
    { item: plan('晴空塔門票', { kind: 'ticket' }), to: 'd1' },
  ]))
  expect(a).toMatchObject({ dayId: 'd1', kind: 'place', fixedMin: null, stayMin: 60, note: '早上\n求籤' })
  expect(b).toMatchObject({ dayId: 'd2', kind: 'ride', fixedMin: 1380, stayMin: 120, sticker: 'hsr', note: '' })
  expect(c).toMatchObject({ kind: 'ticket', fixedMin: null, stayMin: 0, sticker: 'ticket' })
})

test('沒有日期的放進想去清單；想去清單裡已經有的，排進行程時一起帶位置過去', () => {
  const wishes = [{ id: 'w1', name: '淺草寺', lat: 35, lon: 139, pinned: true, stopId: null, likes: [] }]
  const ops = planOps(view([], wishes), [{ item: plan('晴空塔'), to: 'wish' }, { item: plan('淺草寺'), to: 'd1' }])
  expect(ops[0]).toMatchObject({ t: 'wish.add', name: '晴空塔' })
  expect(ops[1]).toMatchObject({ t: 'stop.add', wish: 'w1', at: { lat: 35, lon: 139, pinned: true } })
})
