import { durationText, MODE_LABEL, toTime } from './text'
import type { Change, DayPatch, Snapshot, StopPatch } from './types'

/** 一筆修改紀錄的說明，例如「乙把「安平古堡」移到第 2 天」 */
export function describe(change: Change, s: Snapshot): string {
  const { op, memberName: who } = change
  const dayNo = (test: (d: Snapshot['days'][number]) => boolean) => `第 ${s.days.findIndex(test) + 1} 天`
  const what = op.t === 'day.update' ? dayNo((d) => d.id === op.id) : `「${change.label}」`
  if (change.undoOf) return `${who}復原了${what}的修改`

  switch (op.t) {
    case 'stop.add':
      return `${who}加了${what}`
    case 'stop.update':
      return who + stopText(what, op.patch)
    case 'stop.move':
      return change.sameDay ? `${who}調整了${what}的順序` : `${who}把${what}移到${dayNo((d) => d.id === op.dayId)}`
    case 'stop.remove':
      return `${who}刪除了${what}`
    case 'stop.restore':
      return `${who}救回了${what}`
    case 'day.update':
      return who + dayText(what, op.patch)
    case 'leg.set':
      return `${who}把${what}改成${MODE_LABEL[op.mode]}${op.minutes === null ? '' : ` ${durationText(op.minutes)}`}`
  }
}

function stopText(what: string, p: StopPatch): string {
  if (Object.keys(p).length > 1) return `改了${what}的內容`
  if (p.stamped !== undefined) return p.stamped ? `在${what}蓋章了` : `取消了${what}的蓋章`
  if (p.name !== undefined) return `把${what}改名為「${p.name}」`
  if (p.stayMin !== undefined) return `把${what}停留改成 ${durationText(p.stayMin)}`
  if (p.fixedMin === null) return `取消${what}的固定時間`
  if (p.fixedMin !== undefined) return `把${what}固定在 ${toTime(p.fixedMin)}`
  if (p.note !== undefined) return `改了${what}的備註`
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
