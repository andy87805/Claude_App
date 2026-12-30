import { simplified } from './simplified'

// 地圖上日本的地方多半只有日文名稱，用中文寫會找不到，例如「苗場滑雪場」其實是「苗場スキー場」

/** 長的在前，才不會只換到一半 */
const WORDS: [RegExp, string][] = [
  [/滑雪度假村|滑雪渡假村|滑雪場/g, 'スキー場'], [/王子大?飯店|王子酒店/g, 'プリンスホテル'], [/大飯店|飯店|酒店/g, 'ホテル'],
  [/公路休息站|道之[驛駅]/g, '道の駅'], [/火車站|地鐵站|車站|站$/g, '駅'], [/機場/g, '空港'], [/瀑布/g, 'の滝'], [/纜車/g, 'ロープウェイ'],
  [/環球影城/g, 'ユニバーサル・スタジオ・ジャパン'], [/迪士尼海洋/g, 'ディズニーシー'], [/迪士尼樂園|迪士尼/g, 'ディズニーランド'],
  [/晴空塔/g, 'スカイツリー'], [/鐵塔/g, 'タワー'], [/遊樂園/g, '遊園地'], [/百貨公司/g, '百貨店'],
]
/** 兩個字一組：繁體、日文 */
const PAIRS = `淺浅澤沢濱浜廣広櫻桜榮栄舊旧國国學学會会區区縣県圓円瀧滝鐵鉄驛駅絲糸輕軽澀渋澁渋藏蔵溫温寶宝豐豊靜静邊辺濟済齋斎禪禅藝芸樂楽鹽塩醫医壽寿轉転專専觀観關関讚讃德徳橫横應応惠恵歷歴
黑黒拜拝釋釈莊荘萬万來来佛仏傳伝兒児劍剣單単圍囲圖図團団實実寫写將将對対峽峡帶帯廳庁彈弾從従戀恋戰戦擇択攝摂擴拡收収數数晝昼曉暁條条殘残氣気燒焼爐炉獨独狹狭獸獣畫画當当發発縱縦總総繩縄
繪絵續続聲声臺台號号螢蛍蟲虫覺覚證証譯訳讀読變変賣売贊賛遲遅醉酔釀醸鑛鉱錢銭隱隠雜雑靈霊顯顕驗験麥麦齒歯龜亀鷗鴎鄉郷瀨瀬雞鶏鷄鶏稻稲戶戸步歩每毎增増祿禄綠緑壓圧巖巌嚴厳假仮價価麵麺燈灯淨浄
盡尽辭辞藥薬餘余與与譽誉隨随體体滿満灣湾裝装壯壮狀状濕湿搖揺遙遥拂払舍舎內内冰氷曆暦錄録處処產産彌弥兩両姬姫黃黄穗穂亞亜惡悪歲歳`.replace(/\s/g, '')
const CHARS = new Map(PAIRS.match(/../gu)!.map((p) => [p[0]!, p[1]!]))

/** 把中文寫的日本地名換成日文的寫法 */
export function japanese(name: string): string {
  const words = WORDS.reduce((s, [from, to]) => s.replace(from, to), name)
  return [...words].map((c) => CHARS.get(c) ?? c).join('')
}

const SAME = new Map([...CHARS].map(([own, local]) => [local, simplified(own)]))
/** 日文漢字和繁體都換成簡體，再比對 */
const plainHan = (text: string) => [...simplified(text)].map((c) => SAME.get(c) ?? c).join('')
const PLAIN_WORDS = WORDS.map(([from, to]) => [new RegExp(plainHan(from.source), 'g'), plainHan(to)] as const)

/** 只拿來比對：繁體、簡體、日文寫的同一個名稱，結果都一樣 */
export const sameName = (name: string): string => PLAIN_WORDS.reduce((s, [from, to]) => s.replace(from, to), plainHan(name))
