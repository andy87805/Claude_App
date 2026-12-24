import type { TripStore, SaveResult } from './tripStore'
import type { Snapshot } from './types'

/**
 * 還沒存到伺服器的字，先放在這支手機裡。
 * 這樣關掉卡片、重新整理、訊號不好時，打的字都不會不見。
 */
export type Draft = {
  text: string
  /** 開始打字時的內容。送出前如果已經不是這個，就是家人同時改過了 */
  base: string
}

type Target = 'stop' | 'day'
const FIELD_NAME: Record<string, string> = { name: '名稱', note: '備註', title: '標題', city: '城市' }
const RETRY_AFTER_MS = 30_000

/** 畫面上開著的欄位，自己會處理草稿 */
export const openFields = new Set<string>()
const sending = new Set<string>()
const triedAt = new Map<string, number>()
const warned = new Map<string, string>()

export const draftKey = (tripId: string, target: Target, id: string, field: string) => `draft:${tripId}:${target}:${id}:${field}`

export function readDraft(key: string | undefined): Draft | null {
  if (!key) return null
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as Draft | null
  } catch {
    return null
  }
}

export function saveDraft(key: string | undefined, draft: Draft) {
  if (!key) return
  try {
    localStorage.setItem(key, JSON.stringify(draft))
  } catch {
    // 空間不足：畫面上的字還在，只是重新整理後會不見
  }
}

export function clearDraft(key: string | undefined) {
  if (key) localStorage.removeItem(key)
}

/** 送出一份草稿。存到了，或伺服器不接受時，才從手機裡清掉 */
export async function sendDraft(key: string | undefined, text: string, send: () => Promise<SaveResult>): Promise<SaveResult> {
  if (key) sending.add(key)
  try {
    const result = await send()
    // 送出途中又打了新的字，就留給下一次送
    if (result !== 'retry' && readDraft(key)?.text === text) clearDraft(key)
    return result
  } finally {
    if (key) sending.delete(key)
  }
}

type Resend = Pick<TripStore, 'dispatch' | 'notify'> & { tripId: string; view: Snapshot; now?: number }

/** 補送上次沒存到、欄位又已經關掉的字 */
export async function resendDrafts({ tripId, view, dispatch, notify, now = Date.now() }: Resend): Promise<void> {
  const prefix = `draft:${tripId}:`
  const keys = Object.keys(localStorage).filter((k) => k.startsWith(prefix) && !openFields.has(k) && !sending.has(k))
  await Promise.all(
    keys.map(async (key) => {
      const [target, id, field] = key.slice(prefix.length).split(':') as [Target, string, string]
      const draft = readDraft(key)
      const stop = target === 'stop' ? view.stops.find((s) => s.id === id && !s.deleted) : undefined
      const day = target === 'day' ? view.days.find((d) => d.id === id) : undefined
      const item = (stop ?? day) as Record<string, unknown> | undefined
      const text = field === 'note' ? draft?.text : draft?.text.trim()
      const current = item?.[field]
      if (!draft || text === undefined || current === undefined || current === text || (field === 'name' && !text)) return clearDraft(key)

      if (current !== draft.base) {
        if (warned.get(key) === current) return
        warned.set(key, current as string)
        const where = stop ? `「${stop.name}」` : `第 ${view.days.indexOf(day!) + 1} 天`
        return notify(`你打的${where}${FIELD_NAME[field] ?? ''}還沒送出，家人剛好也改了。打開來選要留哪一個`)
      }
      if (now - (triedAt.get(key) ?? -Infinity) < RETRY_AFTER_MS) return
      triedAt.set(key, now)
      const patch = { [field]: text }
      await sendDraft(key, draft.text, () =>
        dispatch(target === 'stop' ? { t: 'stop.update', id, patch } : { t: 'day.update', id, patch }),
      )
    }),
  )
}
