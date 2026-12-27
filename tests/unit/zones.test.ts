import { expect, test } from 'vitest'
import { ALL_ZONES, countryZone, guessZone, OTHER_ZONES, zoneName } from '@/lib/zones'

test.each([
  ['群馬', 'Asia/Tokyo'], ['日本', 'Asia/Tokyo'], [' 東京 迪士尼 ', 'Asia/Tokyo'], ['越後湯澤', 'Asia/Tokyo'], ['沖繩', 'Asia/Tokyo'],
  ['臺南', 'Asia/Taipei'], ['墾丁三天', 'Asia/Taipei'], ['法國巴黎', 'Europe/Paris'], ['威尼斯', 'Europe/Paris'], ['峇里島', 'Asia/Makassar'],
  ['印度', 'Asia/Kolkata'], ['印度尼西亞', 'Asia/Jakarta'], ['夏威夷', 'Pacific/Honolulu'], ['bali', 'Asia/Makassar'], ['澳門', 'Asia/Hong_Kong'], ['澳洲', 'Australia/Sydney'],
  ['台北到東京', 'Asia/Taipei'], ['巴西', 'America/Sao_Paulo'], ['摩洛哥馬拉喀什', 'Africa/Casablanca'], ['約旦', 'Asia/Amman'], ['德國', 'Europe/Paris'], ['大峽谷', 'America/Phoenix'], ['外婆家', null], ['', null], ['  ', null],
])('「%s」的當地時間', (text, tz) => expect(guessZone(text)?.tz ?? null).toBe(tz))

test('選單裡的時區都存在，不重複', () => {
  const all = [...ALL_ZONES, ...OTHER_ZONES]
  expect(new Set(all.map(([tz]) => tz)).size).toBe(all.length)
  for (const [tz] of all) expect(() => new Intl.DateTimeFormat('zh-TW', { timeZone: tz })).not.toThrow()
})

test('只寫美國、加拿大這種有好幾個時區的國家，要提醒寫城市', () => {
  expect(guessZone('美國')).toMatchObject({ tz: 'America/New_York', wide: true })
  expect(guessZone('美國洛杉磯')).toMatchObject({ tz: 'America/Los_Angeles', wide: false })
  expect(guessZone('日本')?.wide).toBe(false)
})

test('查到國家後用的時區：有背景圖的用那一組，沒有的用自己的', () => {
  expect(['JP', 'KR', 'DE', 'MY', 'RO', 'XX'].map(countryZone)).toEqual(['Asia/Tokyo', 'Asia/Seoul', 'Europe/Paris', 'Asia/Singapore', 'Europe/Bucharest', null])
  expect(zoneName('Europe/Bucharest')).toBe('羅馬尼亞')
  expect(zoneName('America/Detroit')).toBe('Detroit')
})
