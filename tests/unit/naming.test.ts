import { expect, test } from 'vitest'
import { brief } from '@/lib/brief'
import { ems, shorts } from '@/lib/events'
import { needsName, readNames } from '@/lib/naming'

const TITLE = '小朋友學校運動會與家長座談'
const fits = (room: number) => (s: string) => ems(s) <= room

test('小格子放不下的長名稱都問 AI，固定規則縮得好的也一樣', () => {
  for (const t of ['看牙醫', '部門週會', 'Dentist']) expect(needsName(t)).toBe(false)
  for (const t of [TITLE, '台積電法說會線上直播', '和小美吃飯', '客戶簡報（記得帶筆電和轉接頭）']) expect(needsName(t)).toBe(true)
})
test('先用 AI 的名稱，放不下再從 AI 的名稱往下縮', () => {
  const names = ['學校運動會', '運動會']
  expect(brief(TITLE, fits(20), names)).toBe(TITLE)
  expect(brief(TITLE, fits(8), names)).toBe('學校運動會')
  expect(brief(TITLE, fits(4), names)).toBe('運動會')
  expect('運動會').toContain(brief(TITLE, fits(2), names))
  expect(shorts(TITLE, names)).toEqual(['學校運動會', '運動會'])
  expect(shorts(TITLE)).not.toContain('運動會') // 有沒有 AI 名稱，結果不會混在一起
})
test('AI 的回答要合格才用', () => {
  const read = (o: unknown) => readNames(TITLE, typeof o === 'string' ? o : JSON.stringify(o))
  expect(read({ medium: '學校運動會', short: '運動會' })).toEqual(['學校運動會', '運動會'])
  expect(read('```json\n{"medium":"「學校運動會」","short":"運動會。"}\n```')).toEqual(['學校運動會', '運動會'])
  expect(read({ medium: '小朋友學校運動會與家長', short: '運動會' })).toEqual(['運動會']) // 太長
  expect(read({ medium: '学校运动会', short: '校慶' })).toEqual([]) // 簡體字、原本沒有的字
  expect(read({ medium: '運動會', short: '運動會' })).toEqual(['運動會'])
  expect(read({ medium: '運', short: '' })).toEqual([]) // 一個字看不懂
  for (const bad of ['', '抱歉，我不能', '{', '[]', 'null', '{"medium":1}']) expect(read(bad)).toEqual([])
  expect(readNames('Dentist appointment with Dr. Chen', '{"medium":"dentist","short":"dentist"}')).toEqual(['dentist'])
})
