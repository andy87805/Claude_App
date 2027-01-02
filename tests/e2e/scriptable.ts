/** 仿 Scriptable：執行 public/widget.js，把結果畫成網頁，用來檢查排版和文字。字型和真正的 iPhone 不完全一樣 */
type Opts = { family: string; parameter?: string; screen: [number, number]; size: [number, number]; dark?: boolean; now?: Date; files?: Map<string, string>; offline?: boolean }

const esc = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)

export async function runWidget(code: string, o: Opts): Promise<{ html: string; texts: string[]; url: string; refresh: Date }> {
  const css = (c: any): string => (c.pair ? css(c.pair[o.dark ? 1 : 0]) : `${c.hex}${Math.round(c.alpha * 255).toString(16).padStart(2, '0')}`)
  class Color {
    hex: string; alpha: number
    constructor(hex: string, alpha = 1) { this.hex = hex; this.alpha = alpha }
    static dynamic = (a: Color, b: Color) => ({ pair: [a, b] })
  }
  class Size { width: number; height: number; constructor(width: number, height: number) { this.width = width; this.height = height; if (!(width > 0 && height > 0)) throw new Error(`大小不對：${width}×${height}`) } }
  const Font = Object.fromEntries([['regularSystemFont', 400], ['mediumSystemFont', 500], ['semiboldSystemFont', 600]].map(([n, weight]) => [n, (size: number) => ({ size, weight })]))
  class Stack {
    items: any[] = []; vertical = false; align = 'flex-start'; size?: Size; backgroundColor: any; cornerRadius = 0; pad = [0, 0, 0, 0]; url = ''; refreshAfterDate = new Date(0)
    addStack() { const s = new Stack(); this.items.push(s); return s }
    addText(text: string) { const t = { text, font: { size: 16, weight: 400 }, textColor: null, lineLimit: 0, minimumScaleFactor: 1 }; this.items.push(t); return t }
    addSpacer(n?: number) { this.items.push({ space: n ?? null }) }
    layoutVertically() { this.vertical = true }
    centerAlignContent() { this.align = 'center' }
    topAlignContent() { this.align = 'flex-start' }
    setPadding(...p: number[]) { this.pad = p }
    html(root = ''): string {
      const inner = this.items.map((i) => i instanceof Stack ? i.html() : 'space' in i
        ? `<i style="flex:${i.space === null ? '1 1 0' : `0 0 ${i.space}px`}"></i>`
        : `<span class="t" style="font:${i.font.weight} ${i.font.size}px/1.19 'Noto Sans TC','Noto Sans CJK TC',sans-serif;color:${css(i.textColor)};${i.lineLimit === 1 ? 'white-space:nowrap' : ''}">${esc(i.text)}</span>`).join('')
      const size = this.size ? `width:${this.size.width}px;height:${this.size.height}px;` : ''
      return `<div class="s" style="${root}${size}display:flex;flex:none;flex-direction:${this.vertical ? 'column' : 'row'};align-items:${this.align};padding:${this.pad.map((p) => `${p}px`).join(' ')};${this.backgroundColor ? `background:${css(this.backgroundColor)};` : ''}border-radius:${this.cornerRadius}px">${inner}</div>`
    }
    texts(): string[] { return this.items.flatMap((i) => (i instanceof Stack ? i.texts() : 'text' in i ? [i.text] : [])) }
  }
  class ListWidget extends Stack { override vertical = true }
  const files = o.files ?? new Map<string, string>()
  const FileManager = { local: () => ({ documentsDirectory: () => '/docs', joinPath: (a: string, b: string) => `${a}/${b}`, writeString: (p: string, s: string) => files.set(p, s), readString: (p: string) => files.get(p), fileExists: (p: string) => files.has(p) }) }
  class Request {
    url: string; headers = {}; response = { statusCode: 0 }
    constructor(url: string) { this.url = url }
    async loadJSON() {
      if (o.offline) throw new Error('offline')
      const res = await fetch(this.url, { headers: this.headers })
      this.response = { statusCode: res.status }
      return res.json()
    }
  }
  class FakeDate extends Date { constructor(...a: any[]) { a.length ? super(...(a as [number])) : super(o.now ?? Date.now()) } }
  let shown: ListWidget | null = null
  const env = {
    config: { widgetFamily: o.family, runsInWidget: true }, args: { widgetParameter: o.parameter ?? null }, Color, Size, Font, ListWidget, FileManager, Request,
    Date: FakeDate, Device: { screenSize: () => ({ width: o.screen[0], height: o.screen[1] }) }, Script: { setWidget: (w: ListWidget) => { shown = w }, complete() {} },
  }
  const AsyncFunction = (async () => {}).constructor as new (...a: string[]) => (...a: unknown[]) => Promise<void>
  await new AsyncFunction(...Object.keys(env), code)(...Object.values(env))
  const w = shown! as ListWidget
  return { html: w.html(`width:${o.size[0]}px;height:${o.size[1]}px;overflow:hidden;border-radius:24px;`).replace('border-radius:0px', ''), texts: w.texts(), url: w.url, refresh: w.refreshAfterDate }
}
