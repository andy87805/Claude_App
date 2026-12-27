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

test('備份裡有帳目，也寫好誰要給誰', () => {
  const view = snapshot({
    costs: [
      { id: 'c1', name: '晚餐<b>', amount: 1000, currency: 'JPY', rate: 0.2, payer: 'm1', split: ['m1', 'm9'], date: '2027-02-10', repay: false, memberId: 'm1' },
      { id: 'c2', name: '還錢', amount: 40, currency: 'TWD', rate: 1, payer: 'm9', split: ['m1'], date: null, repay: true, memberId: 'm1' },
    ],
    others: [{ id: 'm9', name: '客人', guest: true, face: 'm9', seq: 9, avatarRev: 0 }],
  })
  const text = new DOMParser().parseFromString(backupHtml(view), 'text/html').querySelector('main')!.textContent!
  const me = view.members.find((m) => m.id === 'm1')!.name
  for (const part of ['大家花了 200 元', `晚餐<b> ¥1,000（約 200 元），${me}先付`, `客人還給${me} 40 元`, `客人要給${me} 60 元`]) expect(text).toContain(part)
})
