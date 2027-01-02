export type NoteLink = { href: string; text: string }

const URLS = /(?:https?:\/\/|www\.)[^\s\u2e80-\u9fff\uff00-\uffef<>"'`]+/gi
// 手機、市話（可以有分機）、0800，前後不能還有數字，免得把帳號當成電話
const PHONES = /(?<![\d+-])(?:(?:\+886[- ]?|0)9\d{2}[- ]?\d{3}[- ]?\d{3}|0800[- ]?\d{3}[- ]?\d{3}|(?:\(0\d{1,2}\)|(?:\+886[- ]?[2-8]|0[2-8]\d{0,2})[- ])[ ]?\d{3,4}[- ]?\d{3,4})(?:\s?(?:#|分機|轉)\s?(\d{1,6}))?(?![\d-])/g

/** 備註裡可以點的網址和電話，照出現的順序 */
export function noteLinks(note: string): NoteLink[] {
  const found: (NoteLink & { at: number })[] = []
  const rest = note.replace(URLS, (raw, at: number) => {
    let url = raw.replace(/[.,;:!?]+$/, '')
    if (url.endsWith(')') && !url.includes('(')) url = url.slice(0, -1)
    const href = /^www\./i.test(url) ? `https://${url}` : url
    if (URL.canParse(href)) found.push({ at, href, text: `打開 ${new URL(href).hostname.replace(/^www\./, '')}` })
    return ' '.repeat(raw.length)
  })
  for (const m of rest.matchAll(PHONES)) {
    const main = m[1] ? m[0].slice(0, m[0].search(/\s?(?:#|分機|轉)/)) : m[0]
    found.push({ at: m.index, href: `tel:${main.replace(/[^\d+]/g, '')}${m[1] ? `,${m[1]}` : ''}`, text: `撥打 ${m[0].trim()}` })
  }
  const seen = new Set<string>()
  return found.sort((a, b) => a.at - b.at).filter((l) => !seen.has(l.href) && seen.add(l.href)).map(({ href, text }) => ({ href, text }))
}
