import { type CSSProperties, useEffect, useRef } from 'react'
import { cells, NEWS_CELLS, TITLE_CELLS } from '@/lib/board'
import { calm } from '@/lib/motion'

type Props = {
  title: string
  message: string
  /** 念給螢幕閱讀器聽的完整說明 */
  spoken: string
  /** 布偶貓趴在看板右上角 */
  cat?: boolean
}

/** 車站的翻牌看板。字一格一格翻過去，翻到一半又換字時直接翻向最新的字 */
export function FlipBoard({ title, message, spoken, cat }: Props) {
  return (
    <section className="tile board">
      <div aria-hidden="true">
        <Line className="big" letters={cells(title, ...TITLE_CELLS)} />
        <Line className="small" letters={cells(message, NEWS_CELLS, NEWS_CELLS)} />
      </div>
      {cat && <img className="perch" src="/cat/peek.webp" width={386} height={382} alt="" />}
      <p className="sr" role="status">{spoken}</p>
    </section>
  )
}

function Line({ className, letters }: { className: string; letters: string[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const text = letters.join('\n')
  useEffect(() => {
    const now = text.split('\n')
    const noise = now.filter((c) => c.trim())
    ;[...ref.current!.children].forEach((cell, i) => flip(cell, now[i]!, i * 38, noise))
  }, [text])
  return (
    <div ref={ref} className={className} style={{ '--n': letters.length } as CSSProperties}>
      {letters.map((_, i) => (
        <span key={i} className="cell"><b className="t" /><b className="u" /><b className="ft" /><b className="fu" /></span>
      ))}
    </div>
  )
}

/** 每一格目前的字、正在跑第幾次、是不是還在翻 */
const flips = new WeakMap<Element, { value: string; run: number; busy: boolean }>()

/** t、u 是上下兩半，ft、fu 是正在翻動的兩片。noise 是過程中閃過的字，只用畫面上本來就有的，不多下載字型 */
function flip(cell: Element, to: string, delay: number, noise: string[]) {
  const [top, bottom, foldTop, foldBottom] = [...cell.children] as [HTMLElement, HTMLElement, HTMLElement, HTMLElement]
  const it = flips.get(cell) ?? { value: ' ', run: 0, busy: false }
  flips.set(cell, it)
  if (it.value === to && !it.busy) return
  const run = ++it.run
  foldTop.style.visibility = foldBottom.style.visibility = 'hidden'
  if (calm()) {
    it.busy = false
    it.value = top.textContent = bottom.textContent = to
    return
  }
  top.textContent = bottom.textContent = it.value
  it.busy = true
  const random = () => (/\d/.test(to) ? String(Math.floor(Math.random() * 10)) : (noise[Math.floor(Math.random() * noise.length)] ?? ' '))
  const queue = [...Array.from({ length: 2 + Math.floor(Math.random() * 4) }, random), to]

  const step = () => {
    if (it.run !== run) return
    const next = queue.shift()
    if (next === undefined) {
      it.busy = false
      return
    }
    const old = it.value
    const duration = queue.length ? 48 : 85
    it.value = next
    top.textContent = foldBottom.textContent = next
    bottom.textContent = foldTop.textContent = old
    foldTop.style.visibility = 'visible'
    foldTop.animate([{ transform: 'perspective(150px) rotateX(0)' }, { transform: 'perspective(150px) rotateX(-90deg)' }], { duration, easing: 'ease-in' }).onfinish = () => {
      if (it.run !== run) return
      foldTop.style.visibility = 'hidden'
      foldBottom.style.visibility = 'visible'
      foldBottom.animate([{ transform: 'perspective(150px) rotateX(90deg)' }, { transform: 'perspective(150px) rotateX(0)' }], { duration }).onfinish = () => {
        if (it.run !== run) return
        bottom.textContent = next
        foldBottom.style.visibility = 'hidden'
        step()
      }
    }
  }
  setTimeout(step, delay)
}
