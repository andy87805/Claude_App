export type Sticker = { id: string; label: string; match: RegExp }

/** 依名稱猜貼紙，由上往下找第一個符合的，所以越明確的放越前面 */
export const STICKERS: Sticker[] = [
  { id: 'nightmarket', label: '夜市', match: /夜市/ },
  { id: 'airport', label: '機場', match: /機場|空港|airport/i },
  { id: 'hotel', label: '住宿', match: /飯店|酒店|旅館|旅店|民宿|旅宿|青旅|villa|hotel|hostel|resort/i },
  { id: 'hotspring', label: '溫泉', match: /溫泉|湯屋/ },
  { id: 'hsr', label: '高鐵', match: /高鐵|新幹線/ },
  { id: 'aquarium', label: '水族館', match: /水族館|海生館|海洋生物|海洋公園|aquarium/i },
  { id: 'zoo', label: '動物園', match: /動物園|牧場|zoo/i },
  { id: 'themepark', label: '遊樂園', match: /樂園|遊樂|迪士尼|環球影城|disney/i },
  { id: 'museum', label: '博物館', match: /博物館|美術館|科學館|科教館|文物館|展覽|museum/i },
  { id: 'theater', label: '劇院', match: /劇院|劇場|影城|戲院|音樂廳|歌劇/ },
  { id: 'church', label: '教堂', match: /教堂|教會|church/i },
  { id: 'temple', label: '寺廟', match: /廟|宮$|寺|神社|天后|媽祖|文武/ },
  { id: 'historic', label: '古蹟', match: /古堡|古蹟|老街|古厝|故居|城堡|遺址|砲台|樹屋|赤崁樓|城門|castle/i },
  { id: 'station', label: '車站', match: /車站|火車|轉運站|捷運|客運|station/i },
  { id: 'shopping', label: '購物', match: /百貨|購物|商場|市場|商圈|outlet|超市|賣場|mall/i },
  { id: 'cafe', label: '咖啡甜點', match: /咖啡|甜點|冰店|冰品|剉冰|豆花|蛋糕|烘焙|茶|cafe|coffee/i },
  { id: 'restaurant', label: '餐廳', match: /餐|小吃|麵|飯|鍋|燒肉|壽司|拉麵|牛排|海鮮|早點|小館|食堂|restaurant/i },
  { id: 'beach', label: '海邊', match: /海灘|沙灘|海邊|海水浴場|海岸|漁港|燈塔|beach/i },
  { id: 'lake', label: '湖泊', match: /湖|潭|水庫|瀑布|溪|lake/i },
  { id: 'island', label: '島嶼', match: /島|嶼|island/i },
  { id: 'garden', label: '花園農場', match: /花園|植物園|農場|花海|果園|garden|farm/i },
  { id: 'park', label: '公園', match: /公園|綠地|廣場|park/i },
  { id: 'mountain', label: '山', match: /山|步道|森林|古道|峽谷|mountain/i },
  { id: 'pin', label: '其他', match: /(?:)/ },
]

export const guessSticker = (name: string): string => STICKERS.find((s) => s.match.test(name))!.id
export const stickerLabel = (id: string): string => STICKERS.find((s) => s.id === id)?.label ?? '其他'
