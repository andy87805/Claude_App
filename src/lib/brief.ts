/** 長名稱的縮短步驟，照順序做，放得下就停 */
const STEPS: ((text: string) => string)[] = [
  (s) => s.replace(/[（(［[【].*?[）)］\]】]/g, ''), // 括號裡的補充
  (s) => s.split(/[，。；;！!？?\n]|,\s|\s[-–—|/]\s/)[0], // 後半句
  (s) => s.replace(/(?:順便|然後|接著|還有|以及|並且|記得要?帶|要帶).*$/, ''),
  (s) => s.replace(/^(?:記得要?|別忘了?|不要忘記|麻煩|需要|要去|要)/, ''),
  (s) => s.replace(/(?:超級|無敵|非常|特別|真的|有夠|大概|可能|應該|一下|一起)/g, ''),
  (s) => s.replace(/^(?:帶|陪|跟|和|與|約|找|載).{1,8}?(?:去|到|回(?!診))(?=..)/, ''), // 帶誰去哪裡：留哪裡
  (s) => s.replace(/^(?:跟|和|與|約|找).{1,8}?(?=(?:討論|開會|吃|喝|看|聊|談|見面|聚餐|打|參加|確認|視訊|通話|練))/, ''),
  (s) => s.replace(/(?<=..)(?:和|跟|與|及|、).{2,}$/, ''), // 「簡報和預算表」留前面的
  (s) => s.replace(/^(?:準備|繳交|參加|處理|完成|進行|安排|整理|確認|辦理|前往)(?=..)/, ''),
  (s) => s.replace(/(?:第[一二三四五六七八九十\d]+[季週次期]|[上下本這][一個]*(?:季|週|周|月|年|次)|今年|明年|去年)的?(?=..)/g, ''),
  (s) => s.replace(/的(?=.)/g, ''),
]
const splitter = 'Segmenter' in Intl ? new Intl.Segmenter('zh-TW', { granularity: 'word' }) : null
const words = (text: string) => (splitter ? Array.from(splitter.segment(text), (w) => w.segment) : text.match(/[a-z0-9]+|\s+|./giu) ?? [])
const fill = (parts: string[], fits: (text: string) => boolean) => {
  let out = ''
  for (const part of parts) { if (!fits((out + part).trim())) break; out += part }
  return out.trim()
}

/** 照步驟縮短，不硬截，所以結果可能還是放不下 */
export function trim(text: string, fits: (text: string) => boolean): string {
  let now = text
  for (const step of STEPS) {
    if (fits(now)) return now
    const next = step(now).trim()
    if ([...next].length >= 2) now = next
  }
  return now
}

/** 把名稱縮到 fits 說放得下為止。原本就放得下的不動；names 是 AI 取的短名稱，由長到短，先用這個 */
export function brief(text: string, fits: (text: string) => boolean, names: string[] = []): string {
  if (fits(text)) return text
  const named = names.find(fits)
  if (named) return named
  const now = trim(names.at(-1) ?? text, fits)
  if (fits(now)) return now
  // 還是太長：在詞的交界處停，不留下半個詞和結尾的虛字
  const whole = fill(words(now), fits).replace(/(?<=..)(?:[的和跟與及去到在給問改接拿買做]|\s(?:with|and|for|to|at|of|the|in|on))$/i, '').trim()
  return ([...whole].length > 1 && whole) || fill([...now], fits) || [...now][0]
}
