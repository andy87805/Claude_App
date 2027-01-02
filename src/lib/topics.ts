import { COLORS, fallback, type Category, type Color } from '@/lib/prefs'

/** words 是看到就能確定的字；maybe 是線索，會再請 AI 判斷，問不到才用；like 是使用者可能取的分類名稱；
 *  daily 是日常的事：有專屬的分類就用，沒有就放「生活」，不另外建 */
type Topic = { id: string; name: string; color: Color; like: RegExp; words?: RegExp; maybe?: RegExp; daily?: true }

// 排在前面的先選
const TOPICS: Topic[] = [
  { id: 'pet', name: '寵物', color: 'gray', like: /寵|貓|狗|毛小?孩/, words: /寵物|獸醫|毛小?孩|(?<!熱)狗|貓(?!空|熊|頭鷹|咖啡)|柴犬|飼料/ },
  { id: 'sport', name: '運動', color: 'green', like: /運動|健身/, words: /健身|瑜[珈伽]|熱瑜|跑步|慢跑|晨跑|夜跑|路跑|馬拉松|登山|爬山|游泳|打球|羽球|籃球|網球|桌球|壁球|高爾夫|滑雪|攀岩|衝浪|飛輪|騎車|單車|腳踏車|重訓|有氧|皮拉提斯|健走/, maybe: /運動|足球|棒球|球賽|教練|練(?=[腿胸背腹肩手臀])/ },
  { id: 'health', name: '健康', color: 'teal', like: /健康|醫|病/, words: /醫生|醫師|牙醫|中醫|醫院|診所|回診|看診|門診|復健|健檢|健康檢查|疫苗|吃藥|拿藥|領藥|藥局|洗牙|抽血|手術|住院|產檢|眼科|皮膚科|牙科|照胃鏡|針灸|捐血/ },
  { id: 'party', name: '聚會', color: 'purple', like: /聚|約會|社交|朋友/, words: /約會|聚會|聚餐|同學會|婚禮|喜酒|喜宴|尾牙|春酒|派對|滿月酒/, maybe: /朋友|見面|碰面|喝酒/ },
  { id: 'food', name: '飲食', color: 'orange', like: /飲食|美食|吃|餐/, words: /吃飯|早餐|午餐|晚餐|早午餐|宵夜|下午茶|便當|火鍋|牛排|拉麵|燒肉|吃到飽|喝咖啡|手搖|煮飯|做飯/, maybe: /吃(?!驚|虧|力|醋)|餐(?!具)|烤肉|咖啡|下廚/ },
  { id: 'travel', name: '旅遊', color: 'lime', like: /旅|出遊|出國/, words: /旅行|旅遊|出國|日遊|自由行|機票|班機|登機|訂房|露營|[兩三四五]天[一兩二三四]夜|下南部|環島/, maybe: /機場|飯店|溫泉|去.{1,8}玩/ },
  { id: 'fun', name: '娛樂', color: 'pink', like: /娛樂|休閒|興趣|玩/, words: /電影|演唱會|音樂會|看展|展覽|唱歌|KTV|桌遊|密室逃脫|舞台劇|追劇|電動/i, maybe: /逛街|看.{0,4}(?:棒球|球賽)/ },
  { id: 'work', name: '工作', color: 'red', like: /工作|上班|公司/, words: /會議|開會|週會|晨會|例會|專案|客戶|簡報|面試|評審|出差|上班|加班|值班|夜班|部門|週報|一對一|教育訓練/, maybe: /報告|審查|結算|工作|培訓|訓練|技術|分享會|公司|老闆|同事/ },
  { id: 'study', name: '學習', color: 'amber', like: /學|課|考試|讀書/, words: /文課|補習|讀書會|念書|唸書|期中考|期末考|多益|檢定|交作業|論文|家教|開學|畢業典禮|考駕照|學開車/, maybe: /課|考試|考|讀書|作業|學/ },
  { id: 'money', name: '財務', color: 'gray', like: /財|錢|帳|繳費/, words: /信用卡|電費|水費|瓦斯費|電話費|房租|房貸|貸款|報稅|匯款|轉帳|帳單|記帳|定存|股票|除息|基金|對發票/, maybe: /繳|保險|銀行|投資|薪水/ },
  { id: 'kid', name: '孩子', color: 'pink', daily: true, like: /(?<!毛小?)孩|寶|親子/, words: /家長會|幼兒園|安親班|接小孩/, maybe: /小孩|孩子|兒子|女兒|寶寶|才藝課|親子|校外教學/ },
  { id: 'memory', name: '紀念日', color: 'pink', daily: true, like: /生日|紀念/, maybe: /生日|紀念日|週年/ },
  { id: 'holiday', name: '節日', color: 'orange', daily: true, like: /節/, words: /拜拜|掃墓|祭祖/, maybe: /跨年|聖誕|中秋|端午|過年|除夕|[人親]節/ },
  { id: 'beauty', name: '美容', color: 'pink', daily: true, like: /美容|美髮/, words: /剪頭髮|剪髮|染頭?髮|燙頭?髮|美髮|美甲|做臉|剪指甲/, maybe: /按摩|SPA/i },
  { id: 'home', name: '家事', color: 'lime', daily: true, like: /家事|家務/, words: /打掃|大掃除|垃圾|廚餘|回收|洗衣|乾洗|洗碗|拖地|搬家|水電|修水管|[修洗清]冷氣|澆花/, maybe: /收納|整理|冷氣|裝潢|修/ },
  { id: 'car', name: '車子', color: 'gray', daily: true, like: /車/, words: /驗車|修車|洗車|牽車|加油|輪胎|機油/, maybe: /車子|保養/ },
  { id: 'shop', name: '購物', color: 'purple', daily: true, like: /購物|採買/, words: /買菜|採購|採買|取貨|包裹|團購|買衣服|網購/, maybe: /買/ },
  { id: 'errand', name: '辦事', color: 'gray', daily: true, like: /辦事|雜事/, words: /戶政|監理所|區公所|護照|簽證|身分證|郵局|寄信|掛號|里民大會|租約/, maybe: /申請/ },
  { id: 'family', name: '家人', color: 'orange', daily: true, like: /家人|家庭|爸媽/, maybe: /家人|家庭|爸|媽|老婆|老公|阿公|阿嬤/ },
]

/** 新分類的顏色：先用適合的，被用掉了就找還沒用過的 */
function colorFor(list: Category[], wish?: Color): Color {
  const free = (Object.keys(COLORS) as Color[]).filter((c) => !list.some((x) => x.color === c))
  return wish && free.includes(wish) ? wish : free[0] ?? wish ?? 'gray'
}

/** 選到的分類。fresh 是還沒有、但很適合建的那一類，這時 category 先放「其他」 */
export type Pick = { category: string; fresh: Category | null }

/** 這種事放哪裡：專屬的分類 → 日常的事放「生活」→ 建新的 → 不能建也放「生活」 */
function place(t: Topic, list: Category[], canCreate: boolean): Pick {
  const life = list.find((c) => c.id === 'life')
  const own = list.find((c) => t.like.test(c.name)) ?? list.find((c) => c.id === t.id) ?? (t.daily || !canCreate ? life : undefined)
  return own ? { category: own.id, fresh: null } : { category: fallback(list).id, fresh: canCreate ? { id: t.id, name: t.name, color: colorFor(list, t.color) } : null }
}

/** 照名稱選分類。unsure 是不確定（看不出來、只有線索、同時像好幾類），最好再問 AI */
export function sort(title: string, list: Category[], canCreate: boolean): Pick & { unsure: boolean } {
  const named = list.find((c) => c.name.length > 1 && title.includes(c.name)) // 名稱裡直接有分類的名字（「孩子才藝課」）
  const sure = TOPICS.filter((t) => t.words?.test(title)).map((t) => place(t, list, canCreate))
  const all = [...(named ? [{ category: named.id, fresh: null }] : []), ...sure, ...TOPICS.filter((t) => t.maybe?.test(title)).map((t) => place(t, list, canCreate))]
  const where = new Set(all.map((p) => p.fresh?.id ?? p.category))
  return { ...(all[0] ?? { category: fallback(list).id, fresh: null }), unsure: !sure.length || where.size > 1 }
}

const NONE = '其他'
/** 給 AI 選的：已經有的，加上還沒有、可以建的。最後的「其他」是都不適合 */
export const choicesFor = (list: Category[], canCreate: boolean): (Pick & { name: string })[] => [
  ...list.filter((c) => c.name !== NONE).map((c) => ({ name: c.name, category: c.id, fresh: null })),
  ...(canCreate ? TOPICS.map((t) => place(t, list, true)).flatMap((p) => (p.fresh ? [{ ...p, name: p.fresh.name }] : [])) : []),
  { name: NONE, category: fallback(list).id, fresh: null },
]

/** 說出來的分類名稱：有就用，沒有就是新的 */
export function calledOut(name: string, list: Category[]): Pick {
  const same = list.find((c) => c.name === name)
  if (same) return { category: same.id, fresh: null }
  const topic = TOPICS.find((t) => t.name === name && !list.some((c) => c.id === t.id))
  return { category: fallback(list).id, fresh: { id: topic?.id ?? crypto.randomUUID().slice(0, 8), name, color: colorFor(list, topic?.color) } }
}
