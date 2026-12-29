import { costText, inTwd, settle, spent, twd } from './money'
import { clock } from './schedule'
import { dayStops } from './ops'
import { MEALS, staysOn, stayText } from './stays'
import { dayLabel, rangeText } from './text'
import type { Snapshot, Stop } from './types'
import { everyone } from './people'
import { wishesLeft } from './wishes'

const esc = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

/** 一趟旅程存成一個網頁檔：不用 app、不用網路就能看。完整資料放在最後，救資料時用 */
export function backupHtml(view: Snapshot, now = new Date()): string {
  const { trip, days } = view
  const note = (s: Stop) => (s.note ? `<p>${esc(s.note)}</p>` : '')
  const item = (s: Stop) => {
    const time = s.fixedMin === null ? '' : `${clock(s.fixedMin)} `
    const code = s.flight?.code ? `（訂位代號 ${esc(s.flight.code)}）` : ''
    return `<li><b>${time}${esc(s.name)}</b>${code}${note(s)}</li>`
  }
  const bed = (date: string) => staysOn(view, date).filter((n) => n.night > 0).map(({ stop, stay, from, to }) => {
    const more = [stay.alt, stayText(from, to, stay.nights), stay.meals && MEALS[stay.meals], stay.paid === null ? '付款未確認' : stay.paid ? '已付款' : '還沒付款', stay.site && `在${stay.site}訂`].filter(Boolean)
    return `<p class="bed"><b>住宿：${esc(stop.name)}</b><br>${esc(more.join('，'))}</p>${stay && from === date ? note(stop) : ''}`
  }).join('')
  const day = days.map((d, i) => {
    const stops = dayStops(view, d.id)
    return `<section><h2>${dayLabel(d.date, i)}${d.title ? ` ${esc(d.title)}` : ''}</h2>${stops.length ? `<ol>${stops.map(item).join('')}</ol>` : '<p>還沒排</p>'}${bed(d.date)}</section>`
  }).join('\n')
  const wishes = wishesLeft(view).map((w) => `<li>${esc(w.name)}</li>`).join('')
  const costs = view.costs ?? []
  const who = (id: string) => esc(everyone(view).find((m) => m.id === id)?.name ?? '已移除的人')
  const money = costs.map((c) => `<li>${c.repay ? `${who(c.payer)}還給${who(c.split[0]!)} ${costText(c.amount, c.currency)}` : `<b>${esc(c.name)}</b> ${costText(c.amount, c.currency)}${c.currency === 'TWD' ? '' : `（約 ${twd(inTwd(c))} 元）`}，${who(c.payer)}先付，分給${c.split.map(who).join('、')}`}</li>`).join('')
  const owed = settle(costs).map((p) => `<p>${who(p.from)}要給${who(p.to)} ${twd(p.amount)} 元</p>`).join('')
  return `<!doctype html>
<html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(trip.name)}</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:640px;margin:auto;padding:16px;color:#14161d}h1{margin-bottom:0}h2{margin:28px 0 6px;font-size:19px}ol,ul{padding-left:22px}p{margin:4px 0;white-space:pre-wrap}.bed{padding:8px 12px;border-radius:10px;background:#e9e6fb;white-space:normal}</style>
<body><main><h1>${esc(trip.name)}</h1>
<p>${rangeText(trip.startDate, trip.endDate)}</p>
<p>${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()} 存的備份</p>
${day}
${wishes ? `<section><h2>想去清單</h2><ul>${wishes}</ul></section>` : ''}
${money ? `<section><h2>帳目</h2><p>大家花了 ${twd(spent(costs))} 元</p><ul>${money}</ul>${owed}</section>` : ''}
</main><script type="application/json">${JSON.stringify(view).replaceAll('<', '\\u003c')}</script></body></html>
`
}

/** 手機打開分享選單，其他直接下載。要在按下去的當下呼叫，不然 iPhone 會擋 */
export async function giveFile(file: File): Promise<void> {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return // 自己取消的
    }
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

/** 手機用分享選單存到「檔案」，其他直接下載 */
export async function saveBackup(view: Snapshot): Promise<void> {
  const name = `${view.trip.name.replace(/[\\/:*?"<>|]/g, ' ').trim() || '旅程'}.html`
  const file = new File([backupHtml(view)], name, { type: 'text/html' })
  return giveFile(file)
}
