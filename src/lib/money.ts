import type { Cost, CostKind, Currency } from './types'

/** 名稱、寫在金額前面的符號 */
const MONEY: Record<Currency, [name: string, sign: string]> = {
  TWD: ['台幣', ''], JPY: ['日圓', '¥'], KRW: ['韓元', '₩'], HKD: ['港幣', 'HK$'], CNY: ['人民幣', 'CN¥'], SGD: ['新加坡幣', 'S$'], MYR: ['馬幣', 'RM'],
  THB: ['泰銖', '฿'], VND: ['越南盾', '₫'], AUD: ['澳幣', 'A$'], GBP: ['英鎊', '£'], EUR: ['歐元', '€'], USD: ['美金', 'US$'],
}
const LOCAL: Record<string, Currency[]> = {
  'Asia/Tokyo': ['JPY'], 'Asia/Seoul': ['KRW'], 'Asia/Hong_Kong': ['HKD'], 'Asia/Shanghai': ['CNY'], 'Asia/Singapore': ['SGD', 'MYR'], 'Asia/Bangkok': ['THB', 'VND'],
  'Australia/Sydney': ['AUD'], 'Europe/London': ['GBP', 'EUR'], 'Europe/Paris': ['EUR'], 'Europe/Athens': ['EUR'], 'America/New_York': ['USD'], 'America/Chicago': ['USD'], 'Pacific/Honolulu': ['USD'], 'Pacific/Guam': ['USD'], 'Pacific/Palau': ['USD'],
  'Australia/Brisbane': ['AUD'], 'Australia/Perth': ['AUD'], 'America/Los_Angeles': ['USD'], 'America/Denver': ['USD'], 'America/Phoenix': ['USD'],
}

export const moneyName = (c: Currency) => MONEY[c][0]
/** 這趟會用到的錢，當地的在前 */
export const currencies = (tz: string): Currency[] => [...(LOCAL[tz] ?? []), 'TWD']

const number = (n: number, digits = 0) => n.toLocaleString('en-US', { maximumFractionDigits: digits })
/** 台幣，到元 */
export const twd = (n: number) => number(n)
export const costText = (amount: number, c: Currency) => (c === 'TWD' ? `${number(amount, 2)} 元` : MONEY[c][1] + number(amount, 2))
export const rateText = (c: Currency, rate: number) => `1 ${moneyName(c)} = ${rate} 元`

export const inTwd = (c: Pick<Cost, 'amount' | 'rate'>) => c.amount * c.rate
export const spent = (costs: Cost[]) => costs.reduce((sum, c) => sum + (c.repay ? 0 : inTwd(c)), 0)

/** 每個人該收（正）或該給（負）多少台幣 */
export function balances(costs: Cost[]): Record<string, number> {
  const all: Record<string, number> = {}
  for (const c of costs) {
    all[c.payer] = (all[c.payer] ?? 0) + inTwd(c)
    for (const id of c.split) all[id] = (all[id] ?? 0) - inTwd(c) / c.split.length
  }
  return all
}

/** 名稱、貼紙 */
export const COST_KINDS: Record<CostKind, [label: string, sticker: string]> = {
  food: ['吃的', 'restaurant'], move: ['交通', 'station'], stay: ['住宿', 'hotel'], fun: ['門票玩樂', 'themepark'], shop: ['買東西', 'shopping'], other: ['其他', 'pin'],
}
/** 由上往下找第一個符合的 */
const GUESS: [CostKind, RegExp][] = [
  ['food', /早餐|午餐|晚餐|宵夜|點心|吃/],
  ['stay', /飯店|旅館|民宿|住宿|酒店|旅店|房費|hotel/i],
  ['fun', /纜車|門票|入場|樂園|迪士尼|環球|滑雪|雪具|溫泉|泡湯|博物館|美術館|水族館|動物園|體驗|表演|展望台/],
  ['move', /車|機票|航班|高鐵|新幹線|捷運|地鐵|加油|油錢|停車|過路費|船|渡輪|公車|巴士|uber|taxi|交通|suica|icoca|西瓜卡|悠遊卡/i],
  ['shop', /伴手禮|紀念品|禮物|藥妝|免稅|衣|褲|鞋|包包|玩具|超市|百貨|購物|唐吉|outlet/i],
  ['food', /餐|飯|麵|鍋|燒肉|烤肉|壽司|海鮮|牛排|居酒屋|小吃|咖啡|甜點|蛋糕|冰|茶|飲料|水果|零食|麵包|便當|超商|便利商店|啤酒|酒/],
]
export const guessKind = (name: string): CostKind => GUESS.find(([, r]) => r.test(name))?.[0] ?? 'other'

/** 花在哪裡，多的在前。還錢不算 */
export function kindsOf(costs: Cost[]): { kind: CostKind; amount: number }[] {
  const all = new Map<CostKind, number>()
  for (const c of costs) if (!c.repay) {
    const kind = c.kind ?? guessKind(c.name)
    all.set(kind, (all.get(kind) ?? 0) + inTwd(c))
  }
  return [...all].map(([kind, amount]) => ({ kind, amount })).sort((a, b) => b.amount - a.amount)
}

/** 每個人分到多少（share）、先付了多少（paid），分到多的在前。還錢不算 */
export function peopleOf(costs: Cost[]): { id: string; share: number; paid: number }[] {
  const all = new Map<string, { id: string; share: number; paid: number }>()
  const of = (id: string) => all.get(id) ?? all.set(id, { id, share: 0, paid: 0 }).get(id)!
  for (const c of costs) if (!c.repay) {
    of(c.payer).paid += inTwd(c)
    for (const id of c.split) of(id).share += inTwd(c) / c.split.length
  }
  return [...all.values()].sort((a, b) => b.share - a.share || b.paid - a.paid)
}

export type Payment = { from: string; to: string; amount: number }

/** 不到 1 元當作清了 */
export const EVEN = 1

/** 怎麼還最少次：每次讓欠最多的人，還給該收最多的人 */
export function settle(costs: Cost[]): Payment[] {
  const left = Object.entries(balances(costs)).map(([id, amount]) => ({ id, amount })).sort((a, b) => (a.id < b.id ? -1 : 1))
  const plan: Payment[] = []
  while (left.length > 1) {
    const from = left.reduce((a, b) => (b.amount < a.amount ? b : a))
    const to = left.reduce((a, b) => (b.amount > a.amount ? b : a))
    const amount = Math.min(-from.amount, to.amount)
    if (amount < EVEN) break
    plan.push({ from: from.id, to: to.id, amount: Math.round(amount) })
    from.amount += amount
    to.amount -= amount
  }
  return plan
}

// 匯率 ------------------------------------------------------------------

const KEY = 'rates'
/** 來源一天更新一次 */
const FRESH_MS = 12 * 3600_000
const SOURCE = 'https://open.er-api.com/v6/latest/TWD'
type Saved = { at: number; twd: Partial<Record<Currency, number>> }

function saved(): Saved | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null
  } catch {
    return null
  }
}

/** 這支手機最後查到的匯率：1 單位等於幾元台幣 */
export const savedRate = (c: Currency): number | null => (c === 'TWD' ? 1 : (saved()?.twd[c] ?? null))
export const fresh = () => Date.now() - (saved()?.at ?? 0) < FRESH_MS

/** 需要時查一次今天的匯率。查不到就留著上次的 */
export async function refreshRates(get: (url: string) => Promise<Response> = fetch): Promise<void> {
  if (fresh()) return
  try {
    const answer = (await (await get(SOURCE)).json()) as { result?: string; rates?: Record<string, unknown> }
    if (answer.result !== 'success') return
    const found = (Object.keys(MONEY) as Currency[]).flatMap((c) => {
      const per = answer.rates?.[c]
      return typeof per === 'number' && per > 0 ? [[c, Number((1 / per).toPrecision(4))]] : []
    })
    if (found.length) localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), twd: { ...saved()?.twd, ...Object.fromEntries(found) } }))
  } catch {
    // 沒有網路，或來源暫時壞掉
  }
}
