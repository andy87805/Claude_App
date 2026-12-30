import { describe as say } from '@/lib/describe'
import type { Change, TripOp as Op, TripPatch } from '@/lib/types'
import { snapshot, stop } from './fixtures'

const change = (op: Op, more: Partial<Change> = {}): Change => ({
  id: 'c', rev: 2, memberId: 'm2', memberName: '乙', at: '2027-02-10T03:00:00Z', op, label: '安平古堡', sameDay: false, undone: false, undoOf: null, ...more,
})
const { deleted: _, ...added } = stop('a', 'a0')
const update = (patch: Extract<Op, { t: 'stop.update' }>['patch']): Op => ({ t: 'stop.update', id: 'a', patch })
const dayUpdate = (patch: Extract<Op, { t: 'day.update' }>['patch']): Op => ({ t: 'day.update', id: 'd2', patch })
const tripUpdate = (patch: TripPatch): Op => ({ t: 'trip.update', patch })
const onDay2 = { label: '2027-02-11' }

test.each<[Op, Partial<Change>, string]>([
  [{ t: 'stop.add', stop: added }, {}, '乙加了「安平古堡」'],
  [update({ stayMin: 90 }), {}, '乙把「安平古堡」停留改成 1 小時 30 分'],
  [update({ name: '安平樹屋' }), {}, '乙把「安平古堡」改名為「安平樹屋」'],
  [update({ note: '帶傘' }), {}, '乙改了「安平古堡」的備註'],
  [update({ fixedMin: 1080 }), {}, '乙把「安平古堡」的時間改成 18:00'],
  [update({ fixedMin: null }), {}, '乙拿掉「安平古堡」的時間'],
  [update({ sticker: 'temple' }), {}, '乙換了「安平古堡」的貼紙'],
  [update({ stamped: true }), {}, '乙在「安平古堡」蓋章了'],
  [update({ stamped: false }), {}, '乙取消了「安平古堡」的蓋章'],
  [update({ stayMin: 90, note: '帶傘' }), {}, '乙改了「安平古堡」的內容'],
  [{ t: 'stop.move', id: 'a', dayId: 'd2', rank: 'a0' }, {}, '乙把「安平古堡」移到第 2 天'],
  [{ t: 'stop.move', id: 'a', dayId: 'd2', rank: 'a0' }, { sameDay: true }, '乙調整了「安平古堡」的順序'],
  [{ t: 'stop.remove', id: 'a' }, {}, '乙刪除了「安平古堡」'],
  [{ t: 'stop.restore', id: 'a' }, {}, '乙救回了「安平古堡」'],
  [tripUpdate({ album: 'https://ug.link/a', upload: 'https://ug.link/b' }), {}, '乙放了共用相簿'],
  [tripUpdate({ upload: 'https://ug.link/b' }), {}, '乙放了上傳照片的連結'],
  [tripUpdate({ upload: '' }), {}, '乙拿掉了上傳照片的連結'],
  [dayUpdate({ title: '老城' }), onDay2, '乙把第 2 天的標題改成「老城」'],
  [dayUpdate({ title: '' }), onDay2, '乙清掉了第 2 天的標題'],
  [dayUpdate({ city: '台南' }), onDay2, '乙把第 2 天的城市改成「台南」'],
  [dayUpdate({ startMin: 570 }), onDay2, '乙把第 2 天改成 09:30 出發'],
  [dayUpdate({ mode: 'transit' }), onDay2, '乙把第 2 天的交通改成大眾運輸'],
  [{ t: 'leg.set', fromStop: 'a', toStop: 'b', mode: 'walk', minutes: 5 }, { label: '甲地 → 乙地' }, '乙把「甲地 → 乙地」改成走路 5 分'],
  [{ t: 'leg.set', fromStop: 'a', toStop: 'b', mode: 'walk', minutes: null }, { label: '甲地 → 乙地' }, '乙把「甲地 → 乙地」改成走路'],
  [update({ stayMin: 60 }), { undoOf: 'c0' }, '乙復原了「安平古堡」的修改'],
  [dayUpdate({ city: '' }), { ...onDay2, undoOf: 'c0' }, '乙復原了第 2 天的修改'],
  [tripUpdate({ name: '東京五天' }), {}, '乙把旅程改名為「東京五天」'],
  [tripUpdate({ tz: 'Asia/Tokyo' }), {}, '乙把時區改成日本'],
  [tripUpdate({ place: '群馬', tz: 'Asia/Tokyo' }), {}, '乙把目的地改成「群馬」'],
  [tripUpdate({ place: '群馬', tz: 'Asia/Tokyo', country: 'JP' }), {}, '乙把目的地改成「群馬」'],
  [tripUpdate({ startDate: '2027-02-11', endDate: '2027-02-13' }), {}, '乙把日期改成 2 月 11 日（四）到 2 月 13 日（六）'],
  [tripUpdate({ name: '東京', tz: 'Asia/Tokyo', startDate: '2027-02-11', endDate: '2027-02-13' }), {}, '乙改了旅程的名稱、日期、時區'],
  // 那一天後來被拿掉了
  [{ t: 'day.update', id: '不在了', patch: { title: '老城' } }, { label: '2027-02-12' }, '乙把 2 月 12 日（五）的標題改成「老城」'],
  [{ t: 'stop.move', id: 'a', dayId: '不在了', rank: 'a0' }, {}, '乙移動了「安平古堡」'],
])('%j %j → %s', (op, more, text) => {
  expect(say(change(op, more), snapshot())).toBe(text)
})

test('交通和航班改的是抵達時間，不是停留', () => {
  const view = snapshot()
  view.stops = [{ ...stop('a', 'a0'), kind: 'ride' }]
  expect(say(change(update({ stayMin: 90 })), view)).toBe('乙改了「安平古堡」的抵達時間')
  expect(say(change(update({ stayMin: 0 })), view)).toBe('乙拿掉「安平古堡」的抵達時間')
})
