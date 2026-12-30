/** Google 地圖的分享連結裡讀到的地點。只看連結本身，不打開 Google 的網頁，也不用金鑰 */
export type MapsPlace = {
  /** 讀不出來是空的，由人自己填 */
  name: string
  /** 地址。手機分享的才有 */
  where: string
  at: { lat: number; lon: number } | null
  /** false 是從代碼換算的：多半很準，但有時會差幾公里 */
  exact: boolean
  placeId: string | null
}
export type PlaceAnswer = { ok: true; place: MapsPlace } | { ok: false; why: 'denied' | 'none' | 'failed' }

const GOOGLE = /^((www|maps)\.)?google(\.[a-z]{2,3}){1,2}$/

export function isShortLink(url: URL): boolean {
  return url.hostname === 'maps.app.goo.gl' || (url.hostname === 'goo.gl' && url.pathname.startsWith('/maps/'))
}

/** 貼上的文字裡，第一個 Google 地圖的連結 */
export function findMapsLink(text: string): string | null {
  for (const [whole] of text.matchAll(/https:\/\/[^\s<>"]+/g)) {
    // 短連結只有英數字，後面黏著的中文不算
    const found = /^https:\/\/(maps\.app\.)?goo\.gl\/[!-~]*/.exec(whole)?.[0] ?? whole
    if (!URL.canParse(found)) continue
    const url = new URL(found)
    if (isShortLink(url) || (GOOGLE.test(url.hostname) && (url.hostname.startsWith('maps.') || /^\/maps(\/|$)/.test(url.pathname)))) return found
  }
  return null
}

const point = (lat: string | undefined, lon: string | undefined): MapsPlace['at'] => {
  const [a, b] = [Number(lat), Number(lon)]
  return lat && lon && Math.abs(a) <= 90 && Math.abs(b) <= 180 ? { lat: a, lon: b } : null
}
const NUMBER = '(-?\\d{1,3}(?:\\.\\d+)?)'
const PAIR = new RegExp(`^\\s*${NUMBER}\\s*,\\s*${NUMBER}\\s*$`)

export function readMapsUrl(url: URL): MapsPlace | null {
  try {
    const parts = url.pathname.split('/').slice(1).map((p) => decodeURIComponent(p.replaceAll('+', ' ')))
    const kind = parts[0] === 'maps' ? parts[1] : ''
    if (kind && !['place', 'search'].includes(kind)) return null
    const all = decodeURIComponent(url.pathname)
    const text = (kind && parts[2] && !/^(@|data=)/.test(parts[2]) ? parts[2] : url.searchParams.get('query') ?? url.searchParams.get('q') ?? '').trim()
    const code = url.searchParams.get('ftid') ?? /!1s(0x[0-9a-f]+:0x[0-9a-f]+)/.exec(all)?.[1] ?? ''
    const placeId = placeIdOf(code)

    const pair = PAIR.exec(text)
    if (pair) return { name: '', where: '', at: point(pair[1], pair[2]), exact: true, placeId: null }
    const spot = new RegExp(`!8m2!3d${NUMBER}!4d${NUMBER}`).exec(all)
    if (kind === 'place' && spot) {
      const at = point(spot[1], spot[2])
      // 自己放的圖釘，名稱是度分秒的座標
      return at && { name: /^[\d\s°'".NSEW]+$/.test(text) ? '' : text, where: '', at, exact: true, placeId }
    }
    if (!text) return null
    return { ...split(text), at: cellOf(code), exact: false, placeId }
  } catch {
    return null
  }
}

const HAN = '\\p{Script=Han}'
/** 地址寫在前面：有郵遞區號、國名，或從縣市開始 */
const ADDRESS_FIRST = new RegExp(`^(〒|日本|Japan\\b|台灣|臺灣|\\d{3,6}\\s?${HAN}|東京都|北海道|${HAN}{2}府${HAN}|${HAN}{2,3}県|${HAN}{2}[縣市]${HAN}{1,3}[區鄉鎮市])`, 'u')
const DIGITS = '[\\d０-９]+(?:[−–‐ー－-][\\d０-９]+)*'

/** 手機分享的文字是名稱和地址接在一起，順序看語言而定。分不出來就把名稱留空，不亂填 */
function split(text: string): { name: string; where: string } {
  if (!ADDRESS_FIRST.test(text)) {
    // 名稱和門牌之間有時沒有逗號
    const [, name = '', where = ''] = /^(.*?)(?: (?=\d+ Chome)|, |$)(.*)$/i.exec(text)!
    return { name, where }
  }
  const rest = text.replace(/〒?\d{3}-\d{4}\s*/, '')
  const name = /^.*?\d號(?:之\d+)?(?:[\dB]+樓)?\s*(.+)$/.exec(rest)?.[1] ?? new RegExp(`^.*${DIGITS}(?:番地|号|號|F|階|樓)?\\s+([^\\d０-９].*)$`).exec(rest)?.[1] ?? ''
  return { name: /^(chome|丁目)/i.test(name) ? '' : name.split(', ')[0]!, where: text }
}

/** 代碼的前半是地球上的一小格（S2，希爾伯特曲線），換算成經緯度 */
function cellOf(code: string): MapsPlace['at'] {
  const hex = /^0x([0-9a-f]{1,16}):/.exec(code)?.[1]
  if (!hex || /^0+$/.test(hex)) return null
  const id = BigInt(`0x${hex}`)
  const face = Number(id >> BigInt(61))
  if (face > 5) return null
  const CELL = [[0, 1, 3, 2], [0, 2, 3, 1], [3, 2, 0, 1], [3, 1, 0, 2]]
  const TURN = [1, 0, 0, 3]
  let [i, j, way] = [0, 0, face & 1]
  for (let k = 29; k >= 0; k--) {
    const step = Number((id >> BigInt(2 * k + 1)) & BigInt(3))
    const cell = CELL[way]![step]!
    i = i * 2 + (cell >> 1)
    j = j * 2 + (cell & 1)
    way ^= TURN[step]!
  }
  const flat = (n: number) => {
    const s = (n + 0.5) / 2 ** 30
    return s >= 0.5 ? (4 * s * s - 1) / 3 : (1 - 4 * (1 - s) ** 2) / 3
  }
  const [u, v] = [flat(i), flat(j)]
  const [x, y, z] = ([[1, u, v], [-u, 1, v], [-u, -v, 1], [-1, -v, -u], [v, -1, -u], [v, u, -1]] as const)[face]!
  const deg = 180 / Math.PI
  return { lat: Math.atan2(z, Math.hypot(x, y)) * deg, lon: Math.atan2(y, x) * deg }
}

/** 同一個代碼換成地點編號，之後打開 Google 地圖就會直接是那一家 */
export function placeIdOf(code: string): string | null {
  const halves = /^0x([0-9a-f]{1,16}):0x([0-9a-f]{1,16})$/.exec(code)?.slice(1)
  if (!halves) return null
  const [a, b] = halves.map((h) => h.padStart(16, '0').match(/../g)!.reverse().map((x) => parseInt(x, 16)))
  return btoa(String.fromCharCode(0x0a, 0x12, 0x09, ...a!, 0x11, ...b!)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}
