import { ELSEWHERE, LANDMARKS } from '@/art/landmarks'
import type { Shape } from '@/art/shapes'
import { ART } from '@/art/stickers'
import type { Recap } from './recap'

const W = 1080
const H = 1350
const INK = '#14161d'
const YELLOW = '#ffc93a'
const FONT = "'Chiron GoRound TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif"
/** 最多放幾張貼紙，其他寫「還有幾個地方」 */
const MOST = 12

export type Face = { name: string; color: string; src?: string | undefined }
type Trip = { name: string; when: string; tz: string; flags: string[] }

const load = (src: string) => new Promise<HTMLImageElement | null>((done) => {
  const image = new Image()
  image.onload = () => done(image)
  image.onerror = () => done(null) // 少一張圖沒關係，其他照畫
  image.src = src
})

/** 和畫面上的貼紙一樣：影子、白邊、本體疊三層 */
function sticker(g: CanvasRenderingContext2D, shapes: Shape[], x: number, y: number, size: number, tilt = 0) {
  g.save()
  g.translate(x, y)
  g.rotate((tilt * Math.PI) / 180)
  g.scale(size / 100, size / 100)
  g.translate(-50, -50)
  g.lineJoin = g.lineCap = 'round'
  const layer = (color: string | null, width: number) => {
    for (const s of shapes) {
      const path = new Path2D(s.d)
      if (s.fill !== 'none') {
        g.fillStyle = color ?? s.fill
        g.fill(path)
      }
      if (color === null && s.plain) continue
      g.strokeStyle = color ?? INK
      g.lineWidth = width
      g.stroke(path)
    }
  }
  g.save()
  g.translate(1, 5)
  layer('#b9c6c9', 12.6)
  g.restore()
  layer('#fff', 12.6)
  layer(null, 3.6)
  g.restore()
}

const box = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string) => {
  g.fillStyle = color
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fill()
}

/** 太長就縮小，縮到最小還放不下就在後面加 … */
function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, { size, min = size, width, color = INK, align = 'center', weight = 900 }: { size: number; min?: number; width: number; color?: string; align?: CanvasTextAlign; weight?: number }) {
  const measure = (s: string, px: number) => {
    g.font = `${weight} ${px}px ${FONT}`
    return g.measureText(s).width
  }
  let px = size
  while (measure(text, px) > width && px > min) px -= 2
  const letters = [...text]
  let out = text
  while (letters.length > 1 && measure(out, px) > width) {
    letters.pop()
    out = `${letters.join('')}…`
  }
  g.fillStyle = color
  g.textAlign = align
  g.textBaseline = 'middle'
  g.fillText(out, x, y)
}

/** 把旅程畫成一張可以傳給別人的圖 */
export async function drawRecap(trip: Trip, recap: Recap, faces: Face[], withCost: boolean): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')!
  const words = [trip.name, trip.when, ...recap.places.map((p) => p.name), ...faces.map((f) => f.name), '0123456789,…天個地方晚住宿趟飛機大家一共花了元還有'].join('')
  const cost = withCost ? recap.cost : ''
  const [flags, photos, cat] = await Promise.all([
    Promise.all(trip.flags.map((c) => load(`/flags/${c.toLowerCase()}.svg`))),
    Promise.all(faces.map((f) => (f.src ? load(f.src) : null))),
    load('/cat/peek.webp'),
    // 字型要先拿到這些字；網路慢就先用手機內建的字
    Promise.race([Promise.all([700, 900].map((w) => document.fonts.load(`${w} 40px 'Chiron GoRound TC'`, words))), new Promise((done) => setTimeout(done, 4000))]).catch(() => {}),
  ])

  const land = LANDMARKS[trip.tz] ?? ELSEWHERE
  g.fillStyle = land.sky
  g.fillRect(0, 0, W, H)
  g.fillStyle = 'rgb(255 255 255 / .75)'
  for (const [x, y, k] of [[700, 0, 2.2], [-60, 480, 2], [850, 700, 2.1]] as const) {
    g.save()
    g.translate(x, y)
    g.scale(k, k)
    g.fill(new Path2D('M18 78a18 18 0 0 1 4-36a27 27 0 0 1 50-7a20 20 0 0 1 13 43z'))
    g.restore()
  }
  g.save()
  g.translate(0, H - 210)
  g.scale(W / 400, 210 / 90)
  g.fillStyle = land.hill
  g.fill(new Path2D('M0 90V40Q50 8 110 34T230 26T330 34T400 22V90z'))
  g.restore()

  // 國旗、日期、名稱
  let x = 64
  for (const flag of flags) if (flag) {
    box(g, x, 60, 92, 70, 14, '#fff')
    g.save()
    g.beginPath()
    g.roundRect(x + 6, 66, 80, 58, 9)
    g.clip()
    g.drawImage(flag, x + 6, 66, 80, 58)
    g.restore()
    x += 106
  }
  write(g, trip.when, x === 64 ? 64 : x + 6, 96, { size: 38, min: 26, width: W - 270 - x, align: 'left', weight: 700 })
  write(g, trip.name, 60, 200, { size: 92, min: 50, width: W - 330, align: 'left' })

  // 黑色看板：數字
  const board = cost ? 254 : 186
  box(g, 48, 284, W - 96, board, 36, INK)
  const each = (W - 96) / recap.numbers.length
  recap.numbers.forEach(([n, unit], i) => {
    write(g, String(n), 48 + each * (i + 0.5), 358, { size: 90, width: each - 20, color: YELLOW })
    write(g, unit, 48 + each * (i + 0.5), 428, { size: 32, width: each - 20, color: '#fff', weight: 700 })
  })
  if (cost) write(g, `大家一共花了 ${cost}`, W / 2, 494, { size: 36, min: 26, width: W - 160, color: '#fff', weight: 700 })

  // 貓趴在看板上，手掛在前面
  if (cat) g.drawImage(cat, W - 292, 284 - 0.845 * 202, 204, 202)

  // 去過的地方
  const top = 284 + board + 30
  const bottom = 984
  const shown = recap.places.slice(0, MOST)
  const more = recap.places.length - shown.length
  const cols = shown.length <= 3 ? Math.max(1, shown.length) : shown.length === 4 ? 2 : shown.length <= 6 ? 3 : 4
  const rows = Math.ceil(shown.length / cols)
  const high = (bottom - top - (more ? 40 : 0)) / Math.max(1, rows)
  const wide = (W - 80) / cols
  const size = Math.min(high - 56, wide - 60, 250)
  // 地方少的時候不要擠在上面
  const line = Math.min(high, size + 90)
  const start = top + ((high - line) * rows) / 2
  shown.forEach((p, i) => {
    const row = Math.floor(i / cols)
    // 最後一排不滿就放中間
    const inRow = row === rows - 1 ? shown.length - row * cols : cols
    const cx = W / 2 + ((i % cols) - (inRow - 1) / 2) * wide
    const cy = start + line * row + size / 2 + 4
    sticker(g, ART[p.sticker] ?? ART.pin!, cx, cy, size, ((i * 7) % 5) * 4 - 8)
    write(g, p.name, cx, cy + size / 2 + 30, { size: 30, min: 24, width: wide - 16, weight: 700 })
  })
  if (more) write(g, `還有 ${more} 個地方`, W / 2, bottom - 8, { size: 30, width: W - 120, weight: 700 })

  // 代表物站在山丘上
  land.art.forEach((art, i) => sticker(g, art, W * [0.13, 0.5, 0.87][i]!, H - 118, 176))

  // 一起去的人
  const step = Math.min(116, (W - 220) / Math.max(1, faces.length))
  faces.forEach((f, i) => {
    const cx = W / 2 + (i - (faces.length - 1) / 2) * step
    const cy = 1062
    const photo = photos[i]
    const shape = (r: number) => {
      g.beginPath()
      if (photo) g.roundRect(cx - r, cy - r, r * 2, r * 2, r * 0.56)
      else g.arc(cx, cy, r, 0, Math.PI * 2)
    }
    g.fillStyle = '#fff'
    shape(55)
    g.fill()
    g.save()
    shape(49)
    g.clip()
    if (photo) g.drawImage(photo, cx - 49, cy - 49, 98, 98)
    else {
      g.fillStyle = f.color
      g.fillRect(cx - 49, cy - 49, 98, 98)
      write(g, [...f.name.trim()][0] ?? '？', cx, cy + 3, { size: 46, width: 98 })
    }
    g.restore()
  })

  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('圖做不出來'))), 'image/png'))
}
