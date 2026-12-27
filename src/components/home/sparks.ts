/** 煙火、彩帶、飛機後面的煙 */
type Bit = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; color: string; kind: 'spark' | 'paper' | 'smoke' }

const COLORS = ['#ffc93a', '#ff8fb3', '#8fd0ff', '#ff6a2b', '#7fe3b4', '#fff']
const MOST = 420

export function makeSparks(canvas: HTMLCanvasElement) {
  const pen = canvas.getContext('2d')
  let bits: Bit[] = []
  let sharp = 1
  return {
    get count() {
      return bits.length
    },
    size(width: number, height: number) {
      sharp = Math.min(2, devicePixelRatio)
      canvas.width = Math.round(width * sharp)
      canvas.height = Math.round(height * sharp)
    },
    /** 晚上是煙火，白天是彩帶 */
    burst(x: number, y: number, big: number, dark: boolean) {
      const color = Math.floor(Math.random() * COLORS.length)
      const n = Math.round((dark ? 46 : 30) * big)
      for (let i = 0; i < n && bits.length < MOST; i++) {
        const way = (i / n) * 2 * Math.PI + Math.random() * 0.2
        const fast = (dark ? (i % 2 ? 128 : 84) : 60 + Math.random() * 130) * Math.sqrt(big) * (0.9 + Math.random() * 0.2)
        bits.push({
          x, y, vx: Math.cos(way) * fast, vy: Math.sin(way) * fast - (dark ? 10 : 70), age: 0, life: (dark ? 1.1 : 1.6) + Math.random() * 0.5,
          size: dark ? 2.2 : 3.4 + Math.random() * 2.4, color: COLORS[(dark ? color + (i % 2) : i) % COLORS.length]!, kind: dark ? 'spark' : 'paper',
        })
      }
    },
    smoke(x: number, y: number, vx: number, vy: number, size: number) {
      if (bits.length < MOST) bits.push({ x, y, vx, vy, age: 0, life: 1.1, size, color: '#fff', kind: 'smoke' })
    },
    step(dt: number) {
      for (const b of bits) {
        b.age += dt
        const drag = Math.exp(-dt * (b.kind === 'smoke' ? 0.6 : 2.4))
        b.vx *= drag
        b.vy = b.vy * drag + (b.kind === 'smoke' ? 0 : b.kind === 'spark' ? 46 : 150) * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
      }
      bits = bits.filter((b) => b.age < b.life)
    },
    draw() {
      if (!pen) return
      pen.setTransform(sharp, 0, 0, sharp, 0, 0)
      pen.clearRect(0, 0, canvas.width, canvas.height)
      for (const b of bits) {
        const k = b.age / b.life
        pen.fillStyle = pen.strokeStyle = b.color
        if (b.kind === 'smoke') {
          pen.globalAlpha = 0.7 * (1 - k)
          pen.beginPath()
          pen.arc(b.x, b.y, b.size * (0.5 + k), 0, 7)
          pen.fill()
        } else if (b.kind === 'spark') {
          pen.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1
          pen.lineWidth = b.size
          pen.lineCap = 'round'
          pen.beginPath()
          pen.moveTo(b.x, b.y)
          pen.lineTo(b.x - b.vx * 0.07, b.y - b.vy * 0.07)
          pen.stroke()
        } else {
          pen.globalAlpha = Math.min(1, (1 - k) * 3)
          const flip = Math.cos(b.age * 11 + b.size * 9)
          pen.fillRect(b.x - b.size / 2, b.y - (b.size * flip) / 2, b.size, b.size * 1.5 * flip)
        }
      }
      pen.globalAlpha = 1
    },
  }
}
