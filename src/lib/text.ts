import { codeOf } from './apiError'

/** 2027-02-10 → 2 月 10 日（三） */
export function dateText(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  return `${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日（${'日一二三四五六'[d.getUTCDay()]}）`
}

export function rangeText(start: string, end: string): string {
  return start === end ? dateText(start) : `${dateText(start)}到 ${dateText(end)}`
}

export const dayCount = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1

const MESSAGES: Partial<Record<ReturnType<typeof codeOf>, string>> = {
  network: '現在連不上，請檢查網路後再試一次',
  invite_invalid: '這條連結已經換新了，請家人再傳一次',
  recovery_required: '請輸入救援碼',
  recovery_invalid: '救援碼不對，請再檢查一次',
  trip_full: '這趟旅程已經有 10 個人了，沒辦法再加',
  not_owner: '只有建立旅程的人可以這樣做',
  not_member: '這支手機不在這趟旅程裡',
}

export const errorText = (e: unknown) => MESSAGES[codeOf(e)] ?? '剛才沒有成功，請再試一次'

export const MODE_LABEL = { drive: '開車', transit: '大眾運輸', walk: '走路' } as const

/** 90 → 1 小時 30 分 */
export function durationText(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return [h && `${h} 小時`, (m || !h) && `${m} 分`].filter(Boolean).join(' ')
}

/** '09:30' ↔ 570 */
export const toMinutes = (time: string): number | null => {
  const m = /^(\d{2}):(\d{2})$/.exec(time)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}
export const toTime = (min: number): string => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

export const dayLabel = (date: string, index: number) => `第 ${index + 1} 天 ${dateText(date)}`

/** 手機當地時間：今天 15:20、12/24 15:20 */
export function whenText(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const time = toTime(d.getHours() * 60 + d.getMinutes())
  return d.toDateString() === now.toDateString() ? `今天 ${time}` : `${d.getMonth() + 1}/${d.getDate()} ${time}`
}
