import { readFileSync } from 'node:fs'
import { sort } from '@/lib/topics'
import type { Category } from '@/lib/prefs'

const NAMES = ['工作', '生活', '運動', '飲食', '健康', '聚會', '娛樂', '旅遊', '學習', '寵物', '財務', '其他']
const list: Category[] = NAMES.map((name, i) => ({ id: { 生活: 'life', 其他: 'other' }[name] ?? `c${i}`, name, color: 'red' }))
const rows = readFileSync('tests/data/sorting.txt', 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).flatMap((l) => {
  const [first, all] = l.split(': ')
  return all.split(' ').map((x) => { const [t, ...also] = x.split('/'); return { title: t.replaceAll('_', ' '), fits: [first, ...also] } })
})

test('規則有把握的都要對；沒把握的（交給 AI）不能太多', () => {
  const sorted = rows.map((r) => ({ ...r, ...sort(r.title, list, false) })).map((r) => ({ ...r, got: list.find((c) => c.id === r.category)!.name }))
  expect(rows.length).toBeGreaterThan(400)
  expect(sorted.filter((r) => !r.unsure && !r.fits.includes(r.got)).map((r) => `${r.title} → ${r.got}`)).toEqual([])
  expect(sorted.filter((r) => r.unsure).length / sorted.length).toBeLessThan(0.65)
})
