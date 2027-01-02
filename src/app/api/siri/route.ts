import { after } from 'next/server'
import { nowInTaipei } from '@/lib/dates'
import { giveNames, pickName, unnamed } from '@/lib/naming'
import { categoryOf, MOST_CATEGORIES, readPrefs, type Category } from '@/lib/prefs'
import { body, rpc } from '@/lib/server'
import { describeEvent, hear } from '@/lib/speech'
import { choicesFor } from '@/lib/topics'

/** 捷徑把聽到的話送來，回傳一句話讓 Siri 唸。出錯也回 200，捷徑才會把原因唸出來 */
export async function POST(req: Request): Promise<Response> {
  const say = (text: string) => new Response(text, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
  const { key, text } = await body(req)
  if (typeof text !== 'string' || !text.trim()) return say('沒有聽到內容，沒有新增。')
  const now = nowInTaipei()
  const token = String(key ?? new URL(req.url).searchParams.get('key') ?? '').trim() // 做好的捷徑把金鑰放在網址，自己組的放在內容
  const got = await rpc('get_prefs', { token })
  if (got.status === 401) return say('金鑰失效了，沒有新增。請到行程網頁的設定重新產生 Siri 金鑰。')
  const prefs = readPrefs(got.data)
  // 讀不到設定，或分類已經滿了，就不建新的
  const canCreate = got.status === 200 && prefs.categories.length < MOST_CATEGORIES
  const heard = hear(text.slice(0, 200), now, now.date, prefs, canCreate)
  if (!heard) return say(`我聽到「${text.trim().slice(0, 50)}」，但沒有行程名稱，沒有新增。`)
  const { event } = heard
  let { fresh } = heard
  if (heard.unsure && got.status === 200) {
    const choices = choicesFor(prefs.categories, canCreate)
    const name = await pickName(event.title, choices.map((c) => c.name))
    const pick = choices.find((c) => c.name === name)
    if (pick) ({ category: event.category, fresh } = pick)
  }
  let { categories } = prefs
  let built: Category | null = null
  if (fresh && canCreate) {
    const { data } = await rpc<Category[]>('add_category', { token, category: fresh, base: prefs })
    categories = data ?? categories
    built = categories.find((c) => c.name === fresh.name) ?? null
    if (built) event.category = built.id
  }
  const { status } = await rpc('save_event', { token, event, event_id: null })
  if (status === 401) return say('金鑰失效了，沒有新增。請到行程網頁的設定重新產生 Siri 金鑰。')
  if (status !== 200) return say('現在連不上資料庫，沒有新增，請稍後再試。')
  const todo = unnamed([event.title], {})
  if (todo.length) after(() => giveNames(token, todo))
  return say(`已新增：${describeEvent(event, now.date)}。${built ? `新建了「${built.name}」分類` : `分類是${categoryOf(categories, event.category).name}`}。`)
}
