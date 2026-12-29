import { expect, test } from 'vitest'
import { knownPlace } from '@/lib/places'
import { parseForecast, rainText, skyOf, willRain, type DayWeather } from '@/lib/weather'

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
  expect(parseForecast(data)).toEqual([{ date: '2027-02-10', sky: 'rain', high: 27, low: 21, rain: 70, snow: null }])
  for (const bad of [null, {}, { daily: {} }, { daily: { time: ['2027-02-10'] } }, 'x']) expect(parseForecast(bad)).toEqual([])
})

test('雨天寫成一句話', () => {
  expect([rainText([]), rainText([2]), rainText([1, 3, 4])]).toEqual(['', '第 2 天會下雨', '第 1、3、4 天會下雨'])
})

test('每小時的溫度和雪：照日期分好，缺溫度的那一小時略過；舊資料沒有就沒有', () => {
  const [a, b] = parseForecast({
    daily: { time: ['2027-02-10', '2027-02-11'], weather_code: [73, 3], temperature_2m_max: [1, 4], temperature_2m_min: [-6, -2], snowfall_sum: [5.46, 0] },
    hourly: {
      time: ['2027-02-10T00:00', '2027-02-10T13:00', '2027-02-10T14:00', '2027-02-11T09:00'], temperature_2m: [-5.6, 0.4, null, 3], weather_code: [73, 71, 71, 3],
      precipitation_probability: [80, null, 10, 5], snowfall: [0.7, 0.28, 0, 0],
    },
  })
  expect(a).toMatchObject({ snow: 5.5, hours: [{ hour: 0, sky: 'snow', temp: -6, rain: 80, snow: 0.7 }, { hour: 13, sky: 'snow', temp: 0, rain: null, snow: 0.3 }] })
  expect(b).toMatchObject({ snow: 0, hours: [{ hour: 9, sky: 'cloud', temp: 3, rain: 5, snow: 0 }] })
})
