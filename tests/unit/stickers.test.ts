import { guessSticker, STICKERS } from '@/lib/stickers'

test('有 24 種貼紙，代號不重複', () => {
  expect(new Set(STICKERS.map((s) => s.id)).size).toBe(24)
  expect(STICKERS.every((s) => /^[a-z]{1,20}$/.test(s.id) && s.label)).toBe(true)
})

test.each([
  ['台南車站', 'station'], ['高鐵左營站', 'hsr'], ['桃園機場', 'airport'], ['大天后宮', 'temple'], ['安平古堡', 'historic'], ['赤崁樓', 'historic'], ['赤崁擔仔麵', 'restaurant'],
  ['奇美博物館', 'museum'], ['花園夜市', 'nightmarket'], ['晶英酒店', 'hotel'], ['大飯店', 'hotel'], ['牛肉麵', 'restaurant'],
  ['木新動物園', 'zoo'], ['國立海洋生物博物館', 'aquarium'], ['日月潭', 'lake'], ['墾丁白沙灣海灘', 'beach'], ['阿里山', 'mountain'],
  ['夢時代購物中心', 'shopping'], ['咖啡店', 'cafe'], ['東京迪士尼樂園', 'themepark'], ['礁溪溫泉', 'hotspring'], ['外婆家', 'pin'], ['', 'pin'],
])('%s → %s', (name, id) => {
  expect(guessSticker(name)).toBe(id)
})
