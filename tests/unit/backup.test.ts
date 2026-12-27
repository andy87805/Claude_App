// @vitest-environment jsdom
import { backupHtml } from '@/lib/backup'
import type { Stay } from '@/lib/types'
import { snapshot, stop } from './fixtures'

test('打開就看得懂：每天的行程、時間、備註、住宿、想去清單；完整資料也在裡面', () => {
  const stay: Stay = { nights: 1, outMin: null, meals: 'breakfast', paid: true, site: '官網', booker: null, alt: 'Hotel A' }
  const nasty = '</script><img src=x onerror=alert(1)>'
  const view = snapshot({
    stops: [stop('安平古堡', 'a0', { fixedMin: 570, note: '帶傘' }), stop(nasty, 'a1'), stop('刪掉的', 'a2', { deleted: true }), stop('飯店', 'a3', { kind: 'stay', stay })],
    wishes: [{ id: 'w', name: '淺草寺', memberId: 'm1', lat: null, lon: null, pinned: false, stopId: null, likes: [] }],
  })
  const page = new DOMParser().parseFromString(backupHtml(view, new Date('2026-12-27T03:00:00Z')), 'text/html')
  const text = page.body.textContent!
  for (const part of ['測試旅程', '第 1 天 2 月 10 日', '09:30 安平古堡', '帶傘', '住宿：飯店', 'Hotel A', '含早餐', '第 2 天', '還沒排', '想去清單', '淺草寺', nasty]) expect(text).toContain(part)
  expect(page.querySelector('img')).toBeNull()
  expect(page.body.querySelector('main')!.textContent).not.toContain('刪掉的')
  expect(JSON.parse(page.querySelector('script[type="application/json"]')!.textContent!)).toEqual(view)
})
