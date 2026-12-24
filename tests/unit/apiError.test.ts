import { toApiError } from '@/lib/apiError'

test.each([
  ['not_member', 400, 'not_member'],
  ['undo_conflict', 400, 'undo_conflict'],
  ['TypeError: Failed to fetch', 0, 'network'],
  ['upstream error', 503, 'network'],
  ['too many requests', 429, 'network'],
  ['JWT expired', 401, 'network'],
  ['permission denied', 403, 'unknown'],
])('錯誤訊息 %s（%i）→ %s', (message, status, code) => {
  expect(toApiError(message, status).code).toBe(code)
})
