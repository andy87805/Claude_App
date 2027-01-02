import { headers } from 'next/headers'
import { ems } from '@/lib/events'
import type { Category } from '@/lib/prefs'
import { rpc } from '@/lib/server'
import { choicesFor, type Pick } from '@/lib/topics'

/** 名稱 → AI 取的短名稱，由長到短。空的是問過但不能用 */
export type Names = Record<string, string[]>

const ROOMS = { medium: 8, short: 4 } // 月曆一格兩行、小工具一格一行，大約放得下幾個中文字
const ONCE = 20 // 一次最多問幾個，剩下的下次再問
const REST = 10 * 60_000 // 額度用完或連不上時，先停這麼久

/** 小格子放不下的都問 AI */
export const needsName = (title: string) => ems(title) > ROOMS.short

/** 讀 AI 的回答，只留合格的：夠短，而且每個字原名裡都有，這樣不會亂編，也不會變成簡體字 */
export function readNames(title: string, answer: string): string[] {
  let got: Record<string, unknown> | null = null
  try { got = JSON.parse(/\{[\s\S]*\}/.exec(answer)?.[0] ?? '') } catch { /* 不是 JSON */ }
  const has = new Set(title.toLowerCase())
  const names = (['medium', 'short'] as const).flatMap((size) => {
    const name = typeof got?.[size] === 'string' ? got[size].trim().replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '') : ''
    return [...name].length > 1 && ems(name) <= Math.min(ROOMS[size], ems(title) - 0.1) && [...name.toLowerCase()].every((c) => has.has(c)) ? [name] : []
  })
  return [...new Set(names)].toSorted((a, b) => ems(b) - ems(a))
}

/** 問放在 Cloudflare 的小程式（naming-worker/worker.js）。Vercel 給的身分證明讓它知道是這個網站 */
async function post(body: { title: string; choices?: string[] }, wait: number): Promise<string> {
  const res = await fetch(process.env.NAMING_URL!, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(wait),
    headers: { authorization: `Bearer ${(await headers()).get('x-vercel-oidc-token') ?? ''}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.text()
}
/** 只記代碼，不記內容，裡面可能有行程名稱 */
const note = (e: unknown) => console.error('naming', e instanceof Error && /^HTTP \d+$/.test(e.message) ? e.message : 'failed')

const asking = new Set<string>()
let rest = 0
const off = () => !process.env.NAMING_URL || Date.now() < rest

/** 請 AI 從幾個分類名稱裡選一個。人正在等，所以只等四秒；問不到或亂答就是 null */
export async function pickName(title: string, choices: string[]): Promise<string | null> {
  if (off()) return null
  try {
    const got: unknown = JSON.parse(await post({ title: title.slice(0, 100), choices: [...new Set(choices)] }, 4_000))?.category
    return choices.find((c) => c === got) ?? null
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('HTTP')) rest = Date.now() + REST
    note(e)
    return null
  }
}

/** 規則不確定時請 AI 選分類。null 是問不到，或 AI 也看不出來（選「其他」），就照規則猜的 */
export async function pickCategory(title: string, list: Category[], canCreate: boolean): Promise<Pick | null> {
  const choices = choicesFor(list, canCreate)
  const name = await pickName(title, choices.map((c) => c.name))
  return choices.slice(0, -1).find((c) => c.name === name) ?? null
}

/** 還沒問過、要問 AI 的名稱。沒有設定小程式的網址或正在休息時是空的 */
export function unnamed(titles: string[], names: Names): string[] {
  if (off()) return []
  return [...new Set(titles)].filter((t) => !Object.hasOwn(names, t) && needsName(t)).slice(0, ONCE)
}

/** 請 AI 取短名稱再存起來。只送名稱。失敗也沒關係，照舊用固定規則 */
export async function giveNames(token: string, titles: string[]): Promise<void> {
  const mine = titles.filter((t) => !asking.has(t))
  for (const t of mine) asking.add(t)
  const found: Names = {}
  await Promise.all(mine.map(async (title) => {
    try { found[title] = readNames(title, await post({ title }, 15_000)) } catch (e) {
      rest = Date.now() + REST
      note(e)
    }
  }))
  if (Object.keys(found).length && (await rpc('save_names', { token, names: found })).status !== 200) rest = Date.now() + REST
  for (const t of mine) asking.delete(t)
}
