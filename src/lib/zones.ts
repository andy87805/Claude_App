import { COUNTRY_ZONES, countryName, WIDE } from './countries'
import { placeNames } from './places'

/** 有自己背景圖的國家；名稱是大家熟悉的地方。最後是認得的地名，前面寫是哪一國 */
export const ZONES = [
  ['Asia/Taipei', '台灣', 'TW: 台灣 台湾 Taiwan'],
  ['Asia/Tokyo', '日本', 'JP: 日本 Japan 北海道 本州 四國 九州 關東 關西 群馬 草津 伊香保 越後湯澤 新潟 長野 松本 栃木 埼玉 千葉 迪士尼海洋 神奈川 靜岡 伊豆 熱海 岐阜 富山 福井 滋賀 和歌山 鳥取 島根 岡山 山口 香川 高松 德島 松山 高知 佐賀 大分 宮崎 秋田 山形 岩手 福島 茨城 山梨 三重 伊勢 姬路 淡路島 宇治 別府 洞爺湖 登別 二世谷 銀山溫泉'],
  ['Asia/Seoul', '韓國', 'KR: 韓國 南韓 Korea 大邱 江原道 江陵 束草 全州'],
  ['Asia/Hong_Kong', '香港、澳門', 'HK: 香港 Hong MO: 澳門 Macau'],
  ['Asia/Shanghai', '中國', 'CN: 中國 大陸 China 上海 北京 廣州 深圳 杭州 蘇州 南京 西安 成都 重慶 廈門 福州 張家界 九寨溝 桂林 雲南 昆明 麗江 青島 哈爾濱 海南島 三亞 西藏 新疆'],
  ['Asia/Singapore', '新加坡、馬來西亞', 'SG: 新加坡 Singapore MY: 馬來西亞 大馬 Malaysia 吉隆坡 檳城 沙巴 亞庇 蘭卡威 馬六甲 新山'],
  ['Asia/Bangkok', '泰國、越南', 'TH: 泰國 Thailand 曼谷 清邁 清萊 普吉島 芭達雅 華欣 蘇美島 喀比 VN: 越南 Vietnam 河內 胡志明 峴港 會安 富國島 芽莊 大叻 下龍灣 KH: 柬埔寨 吳哥窟 暹粒 金邊 LA: 寮國 龍坡邦 永珍'],
  ['Australia/Sydney', '澳洲東岸', 'AU: 澳洲 澳大利亞 Australia 雪梨 悉尼 墨爾本 坎培拉 塔斯馬尼亞'],
  ['Europe/London', '英國', 'GB: 英國 英格蘭 蘇格蘭 北愛爾蘭 倫敦 愛丁堡 曼徹斯特 牛津 劍橋 London IE: 愛爾蘭 都柏林 PT: 葡萄牙 里斯本 波多'],
  ['Europe/Paris', '西歐', 'FR: 法國 巴黎 尼斯 普羅旺斯 Paris DE: 德國 柏林 慕尼黑 法蘭克福 IT: 義大利 意大利 羅馬 米蘭 威尼斯 佛羅倫斯 拿坡里 ES: 西班牙 馬德里 巴塞隆納 CH: 瑞士 蘇黎世 琉森 策馬特 日內瓦 AT: 奧地利 維也納 薩爾斯堡 哈修塔特 NL: 荷蘭 阿姆斯特丹 BE: 比利時 布魯塞爾 布魯日 CZ: 捷克 布拉格 HU: 匈牙利 布達佩斯 PL: 波蘭 DK: 丹麥 哥本哈根 SE: 瑞典 斯德哥爾摩 NO: 挪威 奧斯陸 HR: 克羅埃西亞 SI: 斯洛維尼亞'],
  ['America/New_York', '美國東岸', 'US: 美東 紐約 波士頓 華盛頓 費城 邁阿密 奧蘭多'],
  ['America/Los_Angeles', '美國西岸', 'US: 美西 洛杉磯 舊金山 聖地牙哥 拉斯維加斯 西雅圖 波特蘭 加州 優勝美地'],
] as const

/** 其他地方：背景共用一張，寫法和上面一樣 */
const MORE = [
  ['Asia/Manila', '菲律賓', 'PH: 菲律賓 Philippines 馬尼拉 長灘島 宿霧 薄荷島 巴拉望'],
  ['Asia/Makassar', '印尼峇里島', 'ID: 峇里島 巴里島 Bali'],
  ['Asia/Jakarta', '印尼雅加達', 'ID: 印尼 印度尼西亞 雅加達 日惹'],
  ['Pacific/Guam', '關島', 'GU: 關島 Guam MP: 塞班島'],
  ['Pacific/Palau', '帛琉', 'PW: 帛琉 帕勞 Palau'],
  ['Pacific/Honolulu', '夏威夷', 'US: 夏威夷 檀香山 歐胡島 茂宜島 Hawaii'],
  ['Pacific/Auckland', '紐西蘭', 'NZ: 紐西蘭 新西蘭 奧克蘭 皇后鎮 基督城'],
  ['Australia/Brisbane', '澳洲布里斯本', 'AU: 布里斯本 黃金海岸 凱恩斯 大堡礁'],
  ['Australia/Perth', '澳洲伯斯', 'AU: 伯斯 珀斯'],
  ['Asia/Kolkata', '印度', 'IN: 印度 新德里 孟買'],
  ['Asia/Kathmandu', '尼泊爾', 'NP: 尼泊爾 加德滿都'],
  ['Asia/Colombo', '斯里蘭卡', 'LK: 斯里蘭卡 可倫坡'],
  ['Indian/Maldives', '馬爾地夫', 'MV: 馬爾地夫 馬爾代夫 Maldives'],
  ['Asia/Dubai', '杜拜', 'AE: 杜拜 迪拜 阿布達比 阿聯 Dubai'],
  ['Europe/Istanbul', '土耳其', 'TR: 土耳其 伊斯坦堡 卡帕多奇亞 棉堡'],
  ['Europe/Athens', '希臘、芬蘭', 'GR: 希臘 雅典 聖托里尼 FI: 芬蘭 赫爾辛基 羅瓦涅米'],
  ['Atlantic/Reykjavik', '冰島', 'IS: 冰島 雷克雅維克'],
  ['Africa/Cairo', '埃及', 'EG: 埃及 開羅 路克索'],
  ['America/Vancouver', '加拿大西岸', 'CA: 溫哥華 維多利亞島'],
  ['America/Edmonton', '加拿大洛磯山', 'CA: 班夫 露易絲湖 洛磯山 卡加利'],
  ['America/Toronto', '加拿大東岸', 'CA: 多倫多 蒙特婁 魁北克 渥太華 尼加拉瀑布'],
  ['America/Chicago', '美國中部', 'US: 芝加哥 休士頓 達拉斯 紐奧良'],
  ['America/Denver', '美國山區', 'US: 丹佛 鹽湖城 黃石公園'],
  ['America/Phoenix', '美國亞利桑那', 'US: 亞利桑那 鳳凰城 大峽谷 羚羊峽谷'],
] as const

const KNOWN: readonly (readonly [tz: string, label: string, names: string])[] = [...ZONES, ...MORE]

const clean = (text: string) => text.normalize('NFKC').replaceAll('臺', '台').replace(/\s/g, '').toLowerCase()

type Name = { tz: string; name: string; country: string; wide: boolean }
/** 「FR: 法國 巴黎 DE: 德國」拆成一個個地名，和它在哪一國 */
function split(tz: string, names: string): Name[] {
  let country = ''
  return names.split(' ').flatMap((n) => {
    if (!n.endsWith(':')) return [{ tz, name: clean(n), country, wide: false }]
    country = n.slice(0, -1)
    return []
  })
}
const OF: Record<string, string> = { 'Asia/Taipei': 'TW', 'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Hong_Kong': 'HK' }
/** 前面的優先，所以「德國」用的是有背景圖的「西歐」 */
const NAMES: Name[] = [
  ...KNOWN.flatMap(([tz, , names]) => split(tz, names)),
  ...placeNames().map(([tz, n]) => ({ tz, name: clean(n), country: OF[tz]!, wide: false })),
  ...COUNTRY_ZONES.map(([code, tz]) => ({ tz, name: clean(countryName(code)), country: code, wide: false })),
  { tz: 'Europe/Paris', name: '歐洲', country: '', wide: false },
]
for (const code of WIDE) for (const n of NAMES) if (n.name === clean(countryName(code))) n.wide = true

const LONG_FIRST = [...NAMES].sort((a, b) => b.name.length - a.name.length)

/** 文字裡提到的國家，照寫的順序，例如「德國、瑞士」是 DE CH */
export function countriesIn(text: string): string[] {
  let left = clean(text)
  const found: { at: number; country: string }[] = []
  // 長的先找，找到就蓋掉：「印度尼西亞」裡沒有「印度」
  for (const n of LONG_FIRST) {
    const at = left.indexOf(n.name)
    if (at < 0) continue
    left = left.replaceAll(n.name, ' '.repeat(n.name.length))
    if (n.country) found.push({ at, country: n.country })
  }
  return [...new Set(found.sort((a, b) => a.at - b.at).map((f) => f.country))].slice(0, 3)
}

/** 這個時區是哪一國；「西歐」這種好幾國共用的分不出來，是空字串 */
export function zoneCountry(tz: string): string {
  const known = KNOWN.find(([z]) => z === tz)
  if (!known) return COUNTRY_ZONES.find(([, z]) => z === tz)?.[0] ?? ''
  const inside = new Set(split(tz, known[2]).map((n) => n.country))
  const named = countriesIn(known[1])
  return inside.size === 1 ? [...inside][0]! : named.length === 1 ? named[0]! : ''
}

/** 旅程名稱前面放哪幾面國旗。分不出來就不放，不亂猜 */
export function flagsOf({ tz, place = '', country = '' }: { tz?: string; place?: string; country?: string }): string[] {
  if (country) return country.split(' ')
  const named = countriesIn(place)
  if (named.length) return named
  // 自己寫了地方卻認不出來時，時區可能只是選了時間一樣的國家
  const code = tz && !place ? zoneCountry(tz) : ''
  return code ? [code] : []
}

/** 從家人自己寫的「去哪裡」認出時區，例如「群馬」「法國巴黎」「巴西」。wide：只寫了有好幾個時區的國家 */
export function guessZone(text: string): Name | null {
  const typed = clean(text)
  // 寫得越長的越明確：「印度尼西亞」不是「印度」；一樣長的看誰寫在前面
  let best: (Name & { at: number }) | null = null
  for (const n of NAMES) {
    const at = typed.indexOf(n.name)
    if (at >= 0 && (!best || n.name.length > best.name.length || (n.name.length === best.name.length && at < best.at))) best = { ...n, at }
  }
  return best && { tz: best.tz, name: best.name, country: best.country, wide: best.wide }
}

/** 查到國家之後用哪個時區 */
export function countryZone(code: string): string | null {
  const tz = COUNTRY_ZONES.find(([c]) => c === code)?.[1]
  if (!tz) return null
  return KNOWN.some(([z]) => z === tz) ? tz : (guessZone(countryName(code))?.tz ?? tz)
}

/** 選單：常去的在前，其他國家在後 */
export const ALL_ZONES: [tz: string, label: string][] = KNOWN.map(([tz, label]) => [tz, label])
export const OTHER_ZONES: [tz: string, label: string][] = COUNTRY_ZONES
  .filter(([code, tz]) => !KNOWN.some(([z]) => z === tz) && countryZone(code) === tz)
  .map(([code, tz]): [string, string] => [tz, countryName(code)])
  .sort((a, b) => a[1].localeCompare(b[1], 'zh-Hant'))

export const zoneName = (tz: string): string =>
  [...ALL_ZONES, ...OTHER_ZONES].find(([z]) => z === tz)?.[1] ?? tz.split('/').at(-1)!.replaceAll('_', ' ')
