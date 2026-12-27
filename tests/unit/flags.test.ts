import { existsSync } from 'node:fs'
import { expect, test } from 'vitest'
import { COUNTRY_ZONES } from '@/lib/countries'
import { ALL_ZONES, countriesIn, flagsOf, zoneCountry } from '@/lib/zones'

test.each([
  ['日本', 'JP'], ['群馬', 'JP'], ['臺南', 'TW'], ['德國', 'DE'], ['法國巴黎', 'FR'], ['威尼斯', 'IT'], ['越南', 'VN'], ['吉隆坡', 'MY'], ['澳門', 'MO'], ['香港', 'HK'],
  ['葡萄牙', 'PT'], ['印度', 'IN'], ['印度尼西亞', 'ID'], ['夏威夷', 'US'], ['芬蘭', 'FI'], ['北愛爾蘭', 'GB'], ['巴西', 'BR'], ['歐洲', ''], ['外婆家', ''],
  ['德國、瑞士', 'DE CH'], ['瑞士和德國', 'CH DE'], ['法國 德國 瑞士 義大利', 'FR DE CH'],
])('「%s」的國旗', (text, codes) => expect(countriesIn(text).join(' ')).toBe(codes))

test('沒寫地方的舊旅程看時區；好幾國共用的時區不猜', () => {
  expect(['Asia/Taipei', 'Asia/Tokyo', 'America/New_York', 'Australia/Sydney', 'Asia/Dubai', 'Europe/London', 'America/Sao_Paulo'].map(zoneCountry)).toEqual(['TW', 'JP', 'US', 'AU', 'AE', 'GB', 'BR'])
  expect(['Europe/Paris', 'Asia/Bangkok', 'Asia/Singapore', 'Asia/Hong_Kong', 'Europe/Athens', 'Mars/Base'].map(zoneCountry)).toEqual(['', '', '', '', '', ''])
  expect(flagsOf({ tz: 'Asia/Tokyo', place: '' })).toEqual(['JP'])
})

test('存過的國家優先；自己寫的地方認不出來就不放，不拿時區亂猜', () => {
  expect(flagsOf({ tz: 'Europe/Paris', place: '某個小鎮', country: 'DE CH' })).toEqual(['DE', 'CH'])
  expect(flagsOf({ tz: 'Asia/Tokyo', place: '外婆家' })).toEqual([])
  expect(flagsOf({})).toEqual([])
})

test('每一國都有國旗的圖', () => {
  const codes = [...COUNTRY_ZONES.map(([c]) => c), ...ALL_ZONES.flatMap(([, label]) => countriesIn(label))]
  expect(codes.filter((c) => !existsSync(`public/flags/${c.toLowerCase()}.svg`))).toEqual([])
})
