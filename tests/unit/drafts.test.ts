// @vitest-environment jsdom
import { draftKey, resendDrafts, saveDraft } from '@/lib/drafts'
import type { Op } from '@/lib/types'
import type { SaveResult } from '@/lib/tripStore'
import { snapshot, stop } from './fixtures'

const NOTE = draftKey('t', 'stop', 'a', 'note')
const view = (note = '') => snapshot({ stops: [{ ...stop('a', 'a0'), note }] })
let result: SaveResult
const send = vi.fn(async (_: Op) => result)
const notify = vi.fn()
const resend = (note = '', now = Date.now()) => resendDrafts({ tripId: 't', view: view(note), dispatch: send, notify, now })

beforeEach(() => {
  localStorage.clear()
  result = 'saved'
  send.mockClear()
  notify.mockClear()
})

test('重新整理後，把上次沒送出的字補送，成功後清掉', async () => {
  saveDraft(NOTE, { text: '帶傘', base: '' })
  await resend()
  expect(send.mock.calls).toEqual([[{ t: 'stop.update', id: 'a', patch: { note: '帶傘' } }]])
  expect(localStorage.getItem(NOTE)).toBeNull()
})

test('沒送成就留著，30 秒內不重送', async () => {
  saveDraft(NOTE, { text: '帶傘', base: '' })
  result = 'retry'
  const now = Date.now() + 3600_000
  await resend('', now)
  await resend('', now + 29_000)
  expect(send).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem(NOTE)).not.toBeNull()
  result = 'saved'
  await resend('', now + 31_000)
  expect(send).toHaveBeenCalledTimes(2)
})

test('家人改過同一格：不蓋掉，只提醒一次', async () => {
  saveDraft(NOTE, { text: '帶傘', base: '' })
  await resend('家人寫的')
  await resend('家人寫的')
  expect(send).not.toHaveBeenCalled()
  expect(notify).toHaveBeenCalledTimes(1)
  expect(notify.mock.calls[0]![0]).toContain('「a」')
  expect(localStorage.getItem(NOTE)).not.toBeNull()
})

test('已經存到的、地點已經不在的、別趟旅程的', async () => {
  const gone = draftKey('t', 'stop', 'zzz', 'note')
  const other = draftKey('別趟', 'stop', 'a', 'note')
  saveDraft(NOTE, { text: '帶傘', base: '' })
  saveDraft(gone, { text: '帶傘', base: '' })
  saveDraft(other, { text: '帶傘', base: '' })
  await resend('帶傘')
  expect(send).not.toHaveBeenCalled()
  expect([NOTE, gone, other].map((k) => localStorage.getItem(k) !== null)).toEqual([false, false, true])
})
