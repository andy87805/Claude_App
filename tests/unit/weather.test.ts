import { expect, test } from 'vitest'
import { knownPlace } from '@/lib/places'
import { cities, parseForecast, rainText, skyOf, willRain, type DayWeather } from '@/lib/weather'
import { day as baseDay } from './fixtures'

test.each([
  ['台南', '台南'], ['臺南市', '台南'], [' 台南 ', '台南'], ['台南安平', '安平'], ['墾丁', '墾丁'], ['花蓮縣', '花蓮'], ['台北101', '台北'],
])('台灣旅程寫「%s」，用%s的天氣', (city, name) => {
  expect(knownPlace(city, 'Asia/Taipei')?.name).toBe(name)
})

test('同名的地方看旅程在哪一國；認不得就回 null', () => {
  expect(knownPlace('東京', 'Asia/Tokyo')).toMatchObject({ name: '東京' })
  // 旅程時區沒改也查得到出國的城市，但開頭就要是那個地名
  expect(knownPlace('東京迪士尼', 'Asia/Taipei')).toMatchObject({ name: '東京' })
  expect(knownPlace('桃園機場', 'Asia/Tokyo')).toMatchObject({ name: '桃園' })
  expect(knownPlace('某某高山', 'Asia/Taipei')).toBeNull()
  expect(knownPlace('', 'Asia/Taipei')).toBeNull()
  expect(knownPlace('巴黎', 'Europe/Paris')).toBeNull()
})

test.each([[0, 'sun'], [1, 'sun'], [3, 'cloud'], [45, 'fog'], [53, 'rain'], [61, 'rain'], [75, 'snow'], [80, 'rain'], [86, 'snow'], [95, 'storm']])('天氣代碼 %i 是 %s', (code, sky) => {
  expect(skyOf(code)).toBe(sky)
})

const day = (more: Partial<DayWeather>): DayWeather => ({ date: '2027-02-10', sky: 'sun', high: 27, low: 21, rain: 10, ...more })
test('下雨、雷雨或降雨機率一半以上，就提醒帶雨具', () => {
  expect([day({}), day({ sky: 'rain' }), day({ sky: 'storm' }), day({ rain: 50 }), day({ rain: null })].map(willRain)).toEqual([false, true, true, true, false])
})

test('整理預報：四捨五入，缺資料的日子略過', () => {
  const data = {
    daily: {
      time: ['2027-02-10', '2027-02-11', '2027-02-12'],
      weather_code: [61, null, 3], temperature_2m_max: [26.6, 20, 22], temperature_2m_min: [20.5, 15],
      precipitation_probability_max: [70, 10, 5],
    },
  }
  expect(parseForecast(data)).toEqual([{ date: '2027-02-10', sky: 'rain', high: 27, low: 21, rain: 70 }])
  for (const bad of [null, {}, { daily: {} }, { daily: { time: ['2027-02-10'] } }, 'x']) expect(parseForecast(bad)).toEqual([])
})

const trip = (...cities: string[]) => cities.map((city, i) => day0(`d${i + 1}`, city))
const day0 = (id: string, city: string) => baseDay(id, { city })
test('沒填城市就沿用前面最近一天的', () => {
  expect(cities(trip('', '台南', '', '高雄', ''))).toEqual([null, '台南', '台南', '高雄', '高雄'])
})

test('雨天寫成一句話', () => {
  expect([rainText([]), rainText([2]), rainText([1, 3, 4])]).toEqual(['', '第 2 天會下雨', '第 1、3、4 天會下雨'])
})
