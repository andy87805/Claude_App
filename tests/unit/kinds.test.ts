import { dayUrls } from '@/lib/gmaps'
import { slotFor } from '@/lib/kinds'
import { dayStops } from '@/lib/ops'
import { travelText } from '@/lib/road'
import { schedule } from '@/lib/schedule'
import { driveLegs } from '@/lib/traffic'
import type { Kind, Leg, Stop } from '@/lib/types'
import { day, snapshot, stop } from './fixtures'

const of = (kind: Kind, id: string, more: Partial<Stop> = {}) => stop(id, id, { kind, stayMin: 0, ...more })
const leg = (fromStop: string, toStop: string, minutes: number | null): Leg => ({ fromStop, toStop, mode: 'drive', minutes })
const at = { lat: 23, lon: 120 }

test('票券、待辦、備註不影響時間：路程還是前一個地點到下一個地點', () => {
  const list = [stop('a', 'a', at), of('todo', 'b'), of('ticket', 'c', { fixedMin: 700 }), stop('d', 'd', at)]
  const timed = schedule(day('d1'), list, [leg('a', 'd', 20)])
  expect(timed.map((t) => [t.arrive, t.from?.id ?? null, t.number])).toEqual([[540, null, 1], [null, null, null], [700, null, null], [620, 'a', 2]])
  expect(driveLegs(day('d1'), timed).map((l) => [l.from.id, l.to.id])).toEqual([['a', 'd']])
  expect(travelText(timed)).toBe('路上 20 分')
})

test('航班和交通就是路程：到站時間接著算，前後不用再填路上時間', () => {
  const list = [stop('a', 'a', at), of('flight', 'b', { fixedMin: 660, stayMin: 190 }), stop('c', 'c', at), stop('d', 'd', at)]
  const timed = schedule(day('d1'), list, [leg('c', 'd', 15)])
  expect(timed.map((t) => [t.arrive, t.leave, t.from?.id ?? null])).toEqual([[540, 600, null], [660, 850, null], [850, 910, null], [925, 985, 'c']])
  expect(travelText(timed)).toBe('路上 15 分')
  // Google 地圖的路線在搭飛機的地方斷開
  expect(dayUrls(list, 'drive').map((u) => new URL(u).searchParams.get('origin'))).toEqual(['c'])
})

test('先寫待辦再排地點，第一個地點還是從出發時間開始', () => {
  expect(schedule(day('d1'), [of('memo', 'a'), stop('b', 'b')], []).map((t) => t.arrive)).toEqual([null, 540])
})

test('住宿不排在當天的順序裡', () => {
  const view = snapshot({ stops: [stop('a', 'a0'), of('stay', 'h')] })
  expect(dayStops(view, 'd1').map((s) => s.id)).toEqual(['a'])
})

test('有填時間就插在對的位置，沒填就排最後', () => {
  const timed = schedule(day('d1'), [stop('a', 'a'), stop('b', 'b', { fixedMin: 720 }), of('memo', 'c')], [])
  expect([slotFor(timed, 600), slotFor(timed, 500), slotFor(timed, 720), slotFor(timed, null)]).toEqual([1, 0, 3, 3])
})

test('少數人搭的航班不影響大家的時間；大部分的人搭的才算', () => {
  const flight = (who: string[]) => ({ no: 'JL 802', from: '桃園', to: '成田', code: '', who })
  const list = [stop('a', 'a'), of('flight', 'b', { fixedMin: 640, stayMin: 240, flight: flight(['m8']) }), stop('c', 'c')]
  const run = (stops: Stop[], people?: number) => schedule(day('d1'), stops, [leg('a', 'c', 30)], people).map((t) => [t.arrive, t.leave, t.lateBy])
  expect(run(list, 8)).toEqual([[540, 600, 0], [640, 880, 0], [630, 690, 0]])
  expect(run([list[0]!, { ...list[1]!, flight: flight(['1', '2', '3', '4', '5', '6', '7']) }, list[2]!], 8)[2]).toEqual([880, 940, 0])
  expect(run([list[0]!, { ...list[1]!, flight: flight([]) }, list[2]!], 8)[2]).toEqual([880, 940, 0])
})
