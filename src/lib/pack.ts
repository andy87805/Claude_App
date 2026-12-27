import type { PackItem, Snapshot } from './types'

/** 舊快取沒有打包清單 */
export const packOf = (view: Snapshot, memberId: string): PackItem[] => (view.packs ?? []).filter((p) => p.memberId === memberId)

/** 看板上的一句話 */
export function packBoard(items: PackItem[]): string {
  if (items.length === 0) return '清單還是空的'
  const left = items.filter((p) => !p.done).length
  return left ? `還有${left}樣沒裝` : '全部裝好了'
}

/** 「整趟」裡那一格的說明 */
export function packText(items: PackItem[]): string {
  if (items.length === 0) return '清單還是空的'
  const left = items.filter((p) => !p.done).length
  return left ? `還有 ${left} 樣沒裝` : '都裝好了'
}

/** 由上往下找第一個符合的，所以越明確的放越前面 */
const ICONS: [icon: string, match: RegExp][] = [
  ['umbrella', /傘|雨衣|雨鞋/],
  ['battery', /行動電源|電池|充電寶/],
  ['charger', /充電|插頭|轉接|線$|延長線/],
  ['passport', /證|護照|簽證|駕照|健保卡|身分/],
  ['sunscreen', /防曬|乳液|保養|洗面|沐浴|洗髮|化妝|凡士林/],
  ['toothbrush', /牙|盥洗|刮鬍/],
  ['towel', /毛巾|浴巾|衛生紙|面紙|濕紙巾/],
  ['swim', /泳衣|泳褲|泳裝|比基尼/],
  ['sunglasses', /眼鏡|墨鏡|蛙鏡|泳鏡/],
  ['jacket', /外套|大衣|羽絨|風衣|背心/],
  ['shoes', /鞋|靴/],
  ['hat', /帽/],
  ['headphones', /耳機|耳塞/],
  ['medicine', /藥|繃帶|ok繃|維他命|口罩|防蚊|蚊/i],
  ['camera', /相機|鏡頭|底片|自拍|腳架/],
  ['bottle', /水壺|水瓶|保溫|奶瓶|杯/],
  ['wallet', /錢|現金|信用卡|悠遊卡|鑰匙|外幣|日幣/],
  ['snack', /零食|餅乾|糖|點心|奶粉/],
  ['toy', /玩具|球|娃娃|桌遊|撲克|撈網/],
  ['book', /書|筆|本子|畫冊/],
  ['clothes', /衣|褲|裙|襪|睡|圍巾|手套|尿布/],
]
export const packIcon = (name: string): string => ICONS.find(([, match]) => match.test(name))?.[0] ?? 'box'

/** 下雨那天用得到的東西 */
export const isRainGear = (name: string): boolean => /傘|雨衣|雨鞋/.test(name)

/** 點一下就加入的常帶東西 */
export const COMMON = ['牙刷', '防曬乳', '雨傘', '水壺', '帽子', '墨鏡', '泳衣', '毛巾', '外套', '藥品', '行動電源', '耳機', '拖鞋', '零食']
