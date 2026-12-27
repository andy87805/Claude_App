import { expect, test } from 'vitest'
import { ALL_ZONES, guessZone } from '@/lib/zones'

test.each([
  ['群馬', 'Asia/Tokyo'], ['日本', 'Asia/Tokyo'], [' 東京 迪士尼 ', 'Asia/Tokyo'], ['越後湯澤', 'Asia/Tokyo'], ['沖繩', 'Asia/Tokyo'],
  ['臺南', 'Asia/Taipei'], ['墾丁三天', 'Asia/Taipei'], ['法國巴黎', 'Europe/Paris'], ['威尼斯', 'Europe/Paris'], ['峇里島', 'Asia/Makassar'],
  ['印度', 'Asia/Kolkata'], ['印度尼西亞', 'Asia/Jakarta'], ['夏威夷', 'Pacific/Honolulu'], ['bali', 'Asia/Makassar'], ['澳門', 'Asia/Hong_Kong'], ['澳洲', 'Australia/Sydney'],
  ['台北到東京', 'Asia/Taipei'], ['外婆家', null], ['', null], ['  ', null],
])('「%s」的當地時間', (text, tz) => expect(guessZone(text)).toBe(tz))

test('選單裡的時區都存在，不重複', () => {
  expect(new Set(ALL_ZONES.map(([tz]) => tz)).size).toBe(ALL_ZONES.length)
  for (const [tz] of ALL_ZONES) expect(() => new Intl.DateTimeFormat('zh-TW', { timeZone: tz })).not.toThrow()
})
