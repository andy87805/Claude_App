import { COLORS, fallback, type Category, type Color } from '@/lib/prefs'

/** words 是行程名稱裡會出現的字；like 是使用者可能取的分類名稱；life 是沒有專屬分類時可以放「生活」 */
type Topic = { id: string; name: string; color: Color; like: RegExp; words: RegExp; life?: true }

// 排在前面的先選
const TOPICS: Topic[] = [
  { id: 'sport', name: '運動', color: 'green', like: /運動|健身/, words: /健身|瑜[珈伽]|跑步|慢跑|晨跑|夜跑|登山|爬山|游泳|打球|籃球|羽球|網球|桌球|棒球|足球|騎車|單車|運動|重訓|有氧|球賽|路跑|馬拉松|皮拉提斯/ },
  { id: 'pet', name: '寵物', color: 'orange', like: /寵|貓|狗|毛小?孩/, words: /寵物|獸醫|毛小?孩|(?<!熱)狗|貓(?!空|熊)/ },
  { id: 'kid', name: '孩子', color: 'pink', life: true, like: /孩|寶|親子/, words: /小孩|孩子|兒子|女兒|寶寶|家長會|幼兒園|安親班|才藝課|親子|校外教學/ },
  { id: 'health', name: '健康', color: 'teal', life: true, like: /健康|醫|病/, words: /醫生|醫師|牙醫|中醫|醫院|診所|回診|看診|門診|復健|健檢|健康檢查|疫苗|吃藥|領藥|藥局|洗牙|抽血|手術|住院/ },
  { id: 'memory', name: '紀念日', color: 'pink', life: true, like: /生日|紀念/, words: /生日|紀念日|週年/ },
  { id: 'travel', name: '旅行', color: 'teal', life: true, like: /旅|出遊|出國/, words: /旅行|旅遊|出國|日遊|自由行|機場|機票|班機|訂房|露營|溫泉/ },
  { id: 'party', name: '聚會', color: 'purple', life: true, like: /聚|約會|社交|朋友/, words: /吃飯|早餐|午餐|晚餐|聚餐|約會|聚會|朋友|同學會|婚禮|喜酒|喝咖啡|喝酒|下午茶|尾牙|春酒|烤肉|火鍋|派對/ },
  { id: 'fun', name: '娛樂', color: 'purple', life: true, like: /娛樂|休閒|興趣|玩/, words: /電影|演唱會|音樂會|看展|展覽|唱歌|KTV|桌遊|逛街/i },
  { id: 'beauty', name: '美容', color: 'pink', life: true, like: /美容|美髮/, words: /剪頭髮|剪髮|染髮|燙髮|美髮|美甲|按摩|做臉|SPA/i },
  { id: 'family', name: '家人', color: 'orange', life: true, like: /家人|家庭|爸媽/, words: /家人|家庭|爸|媽|老婆|老公|阿公|阿嬤/ },
  { id: 'work', name: '工作', color: 'red', like: /工作|上班|公司/, words: /會議|開會|週會|晨會|例會|專案|客戶|報告|簡報|面試|評審|審查|結算|出差|上班|加班|值班|工作|部門|訓練|培訓|分享會|技術/ },
  { id: 'study', name: '學習', color: 'lime', like: /學|課|考試|讀書/, words: /課(?!長)|補習|讀書|念書|唸書|考試|期中考|期末考|多益|檢定|作業|家教/ },
  { id: 'money', name: '財務', color: 'gray', like: /財|錢|帳|繳費/, words: /繳|帳單|信用卡|房租|貸款|保險|報稅|匯款|轉帳|銀行|記帳|投資|股票/ },
  { id: 'holiday', name: '節日', color: 'orange', like: /節/, words: /跨年|聖誕|拜拜|掃墓|祭祖|中秋|端午|過年|除夕|情人節|母親節|父親節/ },
  { id: 'home', name: '家事', color: 'lime', like: /家事|家務/, words: /打掃|大掃除|垃圾|回收|洗衣|洗碗|拖地|收納|搬家|水電|修水管|冷氣|裝潢|澆花/ },
  { id: 'car', name: '車子', color: 'gray', like: /車/, words: /驗車|修車|洗車|牽車|加油|輪胎|機油|車子|(?:汽車|機車)?保養(?!品)/ },
  { id: 'shop', name: '購物', color: 'purple', like: /購物|採買/, words: /買|採購|取貨|包裹|團購/ },
  { id: 'errand', name: '辦事', color: 'gray', like: /辦事|雜事/, words: /戶政|監理所|區公所|護照|簽證|身分證|郵局|寄信|申請/ },
]

/** 新分類的顏色：先用適合的，被用掉了就找還沒用過的 */
function colorFor(list: Category[], wish?: Color): Color {
  const free = (Object.keys(COLORS) as Color[]).filter((c) => !list.some((x) => x.color === c))
  return wish && free.includes(wish) ? wish : free[0] ?? wish ?? 'gray'
}

/** 選到的分類。fresh 是還沒有、但很適合建的那一類，這時 category 先放「其他」 */
export type Pick = { category: string; fresh: Category | null }

/** 這種事可以放在哪個已經有的分類 */
const ownOf = (t: Topic, list: Category[]) => list.find((c) => t.like.test(c.name)) ?? list.find((c) => c.id === t.id) ?? (t.life && list.find((c) => c.id === 'life'))
const build = (t: Topic, list: Category[]): Pick => ({ category: fallback(list).id, fresh: { id: t.id, name: t.name, color: colorFor(list, t.color) } })

/** 照名稱選分類。unsure 是真的看不出來，先放「其他」 */
export function sort(title: string, list: Category[]): Pick & { unsure: boolean } {
  // 名稱裡直接有分類的名字（「孩子才藝課」）
  const named = list.find((c) => c.name.length > 1 && title.includes(c.name))
  if (named) return { category: named.id, fresh: null, unsure: false }
  const topics = TOPICS.filter((t) => t.words.test(title))
  for (const t of topics) {
    const own = ownOf(t, list)
    if (own) return { category: own.id, fresh: null, unsure: false }
  }
  return topics[0] ? { ...build(topics[0], list), unsure: false } : { category: fallback(list).id, fresh: null, unsure: true }
}

const NONE = '其他'
/** 看不出來時給 AI 選的：已經有的，加上還沒有、可以建的。最後的「其他」是都不適合 */
export const choicesFor = (list: Category[], canCreate: boolean): (Pick & { name: string })[] => [
  ...list.filter((c) => c.name !== NONE).map((c) => ({ name: c.name, category: c.id, fresh: null })),
  ...(canCreate ? TOPICS.filter((t) => !ownOf(t, list)).map((t) => ({ name: t.name, ...build(t, list) })) : []),
  { name: NONE, category: fallback(list).id, fresh: null },
]

/** 說出來的分類名稱：有就用，沒有就是新的 */
export function calledOut(name: string, list: Category[]): Pick {
  const same = list.find((c) => c.name === name)
  if (same) return { category: same.id, fresh: null }
  const topic = TOPICS.find((t) => t.name === name && !list.some((c) => c.id === t.id))
  return { category: fallback(list).id, fresh: { id: topic?.id ?? crypto.randomUUID().slice(0, 8), name, color: colorFor(list, topic?.color) } }
}
