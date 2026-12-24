// 把觀光署「旅館民宿」開放資料縮成 public/tw-hotels.json，只留有照片的。資料說明：https://data.gov.tw/dataset/7780
// 用法：下載並解壓縮 https://media.taiwan.net.tw/XMLReleaseAll_public/v2.0/Zh_tw/Hotel-json.zip
//       node scripts/tw-hotels.mjs HotelList.json
import { readFileSync, writeFileSync } from 'node:fs'

const data = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''))
const list = Object.values(data).find(Array.isArray)
/** 每間：名稱、緯度、經度、照片編號（最多 3 張） */
const rows = list.flatMap((h) => {
  const ids = h.Images.map((i) => /\/twpic\/(\d+)\.jpg/i.exec(i.URL)?.[1]).filter(Boolean).slice(0, 3).map(Number)
  return ids.length && h.PositionLat ? [[h.HotelName.trim(), Number(h.PositionLat.toFixed(4)), Number(h.PositionLon.toFixed(4)), ids]] : []
})
writeFileSync('public/tw-hotels.json', `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`)
console.log(rows.length, '間')
