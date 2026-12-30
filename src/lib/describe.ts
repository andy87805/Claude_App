import { isRide, kindOf } from './kinds'
import { dateText, durationText, MODE_LABEL, rangeText, toTime } from './text'
import type { Change, DayPatch, Snapshot, Stop, StopPatch, TripPatch } from './types'
import { zoneName } from './zones'

/** 一筆修改紀錄的說明，例如「乙把「安平古堡」移到第 2 天」 */
export function describe(change: Change, s: Snapshot): string {
  const { op, memberName: who } = change
  /** 改日期後，那一天可能已經不在 */
  const dayNo = (id: string) => {
    const index = s.days.findIndex((d) => d.id === id)
    return index < 0 ? null : `第 ${index + 1} 天`
  }
  const what = op.t === 'day.update' ? (dayNo(op.id) ?? ` ${dateText(change.label)}`) : `「${change.label}」`
  if (change.undoOf) return `${who}復原了${what}的修改`

  switch (op.t) {
    case 'stop.add':
      return `${who}加了${what}`
    case 'stop.update':
      return who + stopText(what, op.patch, s.stops.find((x) => x.id === op.id))
    case 'stop.move': {
      if (change.sameDay) return `${who}調整了${what}的順序`
      const day = dayNo(op.dayId)
      return day ? `${who}把${what}移到${day}` : `${who}移動了${what}`
    }
    case 'stop.remove':
      return `${who}刪除了${what}`
    case 'stop.restore':
      return `${who}救回了${what}`
    case 'day.update':
      return who + dayText(what, op.patch)
    case 'trip.update':
      return who + tripText(op.patch)
    case 'leg.set':
      return `${who}把${what}改成${MODE_LABEL[op.mode]}${op.minutes === null ? '' : ` ${durationText(op.minutes)}`}`
  }
}

function stopText(what: string, p: StopPatch, stop: Stop | undefined): string {
  const todo = stop && kindOf(stop) === 'todo'
  if (Object.keys(p).length > 1) return `改了${what}的內容`
  if (p.stamped !== undefined && todo) return p.stamped ? `做完了${what}` : `把${what}改回還沒做`
  if (p.stamped !== undefined) return p.stamped ? `在${what}蓋章了` : `取消了${what}的蓋章`
  if (p.stay !== undefined) return `改了${what}的住宿資料`
  if (p.photo !== undefined) return p.photo ? `放了${what}的照片` : `拿掉了${what}的照片`
  if (p.name !== undefined) return `把${what}改名為「${p.name}」`
  if (p.stayMin !== undefined && stop && isRide(stop)) return p.stayMin ? `改了${what}的抵達時間` : `拿掉${what}的抵達時間`
  if (p.stayMin !== undefined) return `把${what}停留改成 ${durationText(p.stayMin)}`
  if (p.fixedMin === null) return `拿掉${what}的時間`
  if (p.fixedMin !== undefined) return `把${what}的時間改成 ${toTime(p.fixedMin)}`
  if (p.note !== undefined) return `改了${what}的備註`
  if (p.placeId !== undefined) return `改了${what}的位置`
  if (p.sticker !== undefined) return `換了${what}的貼紙`
  return `改了${what}的內容`
}

function dayText(what: string, p: DayPatch): string {
  if (Object.keys(p).length > 1) return `改了${what}的內容`
  if (p.title !== undefined) return p.title ? `把${what}的標題改成「${p.title}」` : `清掉了${what}的標題`
  if (p.city !== undefined) return p.city ? `把${what}的城市改成「${p.city}」` : `清掉了${what}的城市`
  if (p.startMin !== undefined) return `把${what}改成 ${toTime(p.startMin)} 出發`
  if (p.mode !== undefined) return `把${what}的交通改成${MODE_LABEL[p.mode]}`
  return `改了${what}的內容`
}

function tripText({ name, startDate, endDate, tz, place, album, upload }: TripPatch): string {
  if (album !== undefined) return album ? '放了共用相簿' : '拿掉了共用相簿'
  if (upload !== undefined) return upload ? '放了上傳照片的連結' : '拿掉了上傳照片的連結'
  const parts = [name && '名稱', startDate && '日期', place ? '目的地' : tz && '時區'].filter(Boolean)
  if (parts.length > 1) return `改了旅程的${parts.join('、')}`
  if (name) return `把旅程改名為「${name}」`
  if (startDate && endDate) return `把日期改成 ${rangeText(startDate, endDate)}`
  if (place) return `把目的地改成「${place}」`
  return tz ? `把時區改成${zoneName(tz)}` : '改了旅程的設定'
}
