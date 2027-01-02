/** 每台裝置共用的設定，存在資料庫。App、Siri、Claude 和桌面小工具都照這份 */
export type Category = { id: string; name: string; color: Color }
export type Prefs = {
  categories: Category[]
  /** 新行程預設開始前幾分鐘提醒，null 是不提醒。算法跟 CalEvent.remind 一樣 */
  remind: number | null
  remind_all_day: number | null
  monday: boolean
  theme: Theme
}

/** 每個顏色的 [淺色, 深色]：fill 是底色，mark 是小工具的細線 */
export const COLORS = {
  red: { name: '紅', fill: ['#f8d3ce', '#5a302d'], mark: ['#c8453a', '#ff8a7d'] },
  orange: { name: '橘', fill: ['#fcd6b6', '#5e3a1c'], mark: ['#b85a12', '#ffab6b'] },
  amber: { name: '黃', fill: ['#f9e0ae', '#55431f'], mark: ['#a96a00', '#f0be62'] },
  lime: { name: '黃綠', fill: ['#e0edae', '#434d1c'], mark: ['#667a10', '#c6d966'] },
  green: { name: '綠', fill: ['#c9ecce', '#264a2e'], mark: ['#23803f', '#7fd99a'] },
  teal: { name: '青', fill: ['#c3ebe8', '#1e4a49'], mark: ['#0f7d78', '#6fd6d0'] },
  blue: { name: '藍', fill: ['#d3dffb', '#2c3a5e'], mark: ['#2f62c8', '#8fb2ff'] },
  purple: { name: '紫', fill: ['#e4d6f9', '#46345f'], mark: ['#7a45c4', '#c3a0ff'] },
  pink: { name: '粉', fill: ['#fbd3e5', '#5c2f47'], mark: ['#bf3a7c', '#ff94c6'] },
  gray: { name: '灰', fill: ['#e0e0e5', '#3c3c42'], mark: ['#6c6c71', '#b0b0b8'] },
} satisfies Record<string, { name: string; fill: [string, string]; mark: [string, string] }>
export type Color = keyof typeof COLORS

export const THEMES = { white: '簡單', cream: '奶茶', sakura: '櫻花', mint: '薄荷', sea: '海洋', lavender: '薰衣草' } as const
export type Theme = keyof typeof THEMES

export const MOST_CATEGORIES = 12
export const DEFAULT: Prefs = {
  categories: [{ id: 'work', name: '工作', color: 'red' }, { id: 'life', name: '生活', color: 'blue' }, { id: 'sport', name: '運動', color: 'green' }, { id: 'other', name: '其他', color: 'amber' }],
  remind: 30, remind_all_day: null, monday: false, theme: 'white',
}

const minutes = (v: unknown, other: number | null) => (v === null || (Number.isInteger(v) && Number(v) >= -1439 && Number(v) <= 20160) ? (v as number | null) : other)

/** 把存著的內容整理成可以用的設定，看不懂的部分用預設 */
export function readPrefs(raw: unknown): Prefs {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const seen = new Set<string>()
  const categories = (Array.isArray(p.categories) ? p.categories : []).flatMap((c): Category[] => {
    const name = typeof c?.name === 'string' ? c.name.trim().slice(0, 8) : ''
    if (!name || !/^[a-z0-9]{1,16}$/.test(c.id) || seen.has(c.id)) return []
    seen.add(c.id)
    return [{ id: c.id, name, color: Object.hasOwn(COLORS, c.color) ? c.color : 'gray' }]
  }).slice(0, MOST_CATEGORIES)
  return {
    categories: categories.length ? categories : DEFAULT.categories,
    remind: minutes(p.remind, DEFAULT.remind), remind_all_day: minutes(p.remind_all_day, DEFAULT.remind_all_day),
    monday: p.monday === true, theme: Object.hasOwn(THEMES, String(p.theme)) ? (p.theme as Theme) : DEFAULT.theme,
  }
}

/** 找不到分類時用的那一類。資料庫的 save_prefs 也照這個規則 */
export const fallback = (list: Category[]): Category => list.find((c) => c.id === 'other') ?? list.at(-1)!
export const categoryOf = (list: Category[], id: string): Category => list.find((c) => c.id === id) ?? fallback(list)

/** 給小工具的分類顏色 */
export const kinds = (p: Prefs) => Object.fromEntries(p.categories.map((c) => [c.id, { name: c.name, fill: COLORS[c.color].fill, mark: COLORS[c.color].mark }]))
