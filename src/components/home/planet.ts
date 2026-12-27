import { angle, cross, flight, follow, legsOf, mix, nudge, type Stop, sunAt, turn, type Turn, unit, type V } from '@/lib/globe'
import { type Globe, makeGlobe } from './globe-gl'
import { makeSparks } from './sparks'

export type Planet = { /** 知道要飛哪裡之後才起飛 */ go(stops: Stop[]): void; trick(): void; stop(): void }

/** 飛機離地多高（地球半徑是 1）。夠高才不會蓋住底下的代表物 */
const HIGH = 1.8
const TRICK = 1
const HOLD = 1.3

const out = (k: number) => 1 - (1 - k) ** 3
const clamp = (x: number) => Math.min(1, Math.max(0, x))

/**
 * 首頁的地球。畫面由後往前：天空、在地球背面的貼紙、地球、正面的貼紙、煙火、飛機。
 * calm：手機設定「減少動態效果」時擺好就不動。
 */
export function startPlanet(root: HTMLElement, calm: boolean): Planet {
  const plane = root.querySelector<HTMLElement>('[data-plane]')!
  const sparks = makeSparks(root.querySelector<HTMLCanvasElement>('[data-sparks]')!)
  let globe: Globe | null = null
  let ready = false // 地球畫得出來了（或確定畫不出來）
  let gone = false
  let [W, H, S, R] = [0, 0, 1, 1]
  let cx = 0
  let cy = 0

  let stops: Stop[] = []
  let legs: ReturnType<typeof legsOf> = []
  let pins: { el: HTMLElement; stop: number; hop: number }[] = []
  let clock = 0 // 飛了幾秒
  let time = 0 // 地球轉了幾秒（海浪、雲）
  let grow = calm ? 1 : 0 // 進場
  let nose: V | null = null
  let leg = -1
  let landed = false
  let trick = 0
  let smoke = 0
  let shows: { wait: number; pin: number; big: number }[] = []

  // 手指轉的角度，放開一下子後慢慢轉回去
  let [yaw, pitch, spinX, spinY, idle] = [0, 0, 0, 0, 9]
  let hold: { id: number; x: number; y: number; t: number; far: number; when: number } | null = null

  const dark = () => root.dataset.time === 'night' || root.dataset.time === 'dusk'

  function measure() {
    W = root.clientWidth
    H = root.clientHeight
    S = parseFloat(getComputedStyle(root).getPropertyValue('--s')) || 1
    R = Math.min(W * 0.47, H * 0.5)
    cx = W / 2
    cy = H - R * 0.4
    globe?.size(W, H)
    sparks.size(W, H)
  }

  function place(el: HTMLElement, x: number, y: number, deg: number, size: number, flip = 1) {
    el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${deg.toFixed(1)}deg) scale(${(size * flip).toFixed(3)},${size.toFixed(3)})`
  }

  function draw() {
    if (!legs.length) return
    const f = flight(legs, clock)
    const now = legs[f.leg]!
    nose ??= f.nose
    let view: Turn = follow(f.at, nose)
    const rise = out(grow)
    view = nudge(view, yaw + (1 - rise) * 2.6, pitch)
    const r = R * (0.5 + 0.5 * rise)
    const y0 = cy + (1 - rise) * R * 1.5
    const axis = unit(cross(now.from, now.to))
    globe?.draw({ x: cx, y: y0, r, turn: view, sun: sunAt(new Date()), time, from: now.from, axis, gone: f.gone, far: now.far, at: f.at })

    for (const p of pins) {
      const there = stops[p.stop]!.at
      const at = turn(view, there)
      const near = clamp(1 - angle(f.at, there) / 0.42)
      const size = (0.74 + 0.36 * near) * (0.72 + 0.28 * Math.max(0, at[2])) * rise
      const lean = Math.atan2(at[0], Math.max(at[1], 0) + 0.45)
      const jump = Math.abs(Math.sin(p.hop * Math.PI * 2)) * p.hop * 26 * S
      place(p.el, cx + at[0] * r + Math.sin(lean) * jump, y0 - at[1] * r - Math.cos(lean) * jump, (lean * 180) / Math.PI, size)
      p.el.style.zIndex = at[2] > 0 ? '2' : '0'
      p.el.style.visibility = at[2] < -0.62 || size < 0.05 ? 'hidden' : 'visible'
    }

    const at = turn(view, f.at)
    const way = turn(view, nose)
    const k = trick > 0 ? 1 - trick / TRICK : 0
    const loop = k * 2 * Math.PI
    const flip = way[0] < 0 ? -1 : 1
    const px = cx + at[0] * r * HIGH + Math.sin(loop) * 34 * S * flip
    const py = y0 - at[1] * r * HIGH - (1 - Math.cos(loop)) * 20 * S + (calm ? 0 : Math.sin(time * 2.1) * 3 * S)
    const deg = (Math.atan2(-way[1] * flip, Math.abs(way[0])) * 180) / Math.PI - k * 360 * flip + (calm ? 0 : Math.sin(time * 1.7) * 2.5)
    place(plane, px, py, deg, 0.8 + 0.2 * Math.max(0, at[2]), flip)
    plane.style.zIndex = at[2] > 0 ? '4' : '0'
    if (smoke < 0 && at[2] > 0) {
      smoke = trick > 0 ? 0.018 : 0.07
      const a = (deg * Math.PI) / 180
      sparks.smoke(px - Math.cos(a) * 50 * S * flip, py - Math.sin(a) * 50 * S * flip, -34 * S * flip, 3, (trick > 0 ? 5 : 3.4) * S)
    }
    sparks.draw()
  }

  function step(dt: number) {
    if (!ready) return
    time += dt
    if (grow < 1) grow = Math.min(1, grow + dt / 1.7)
    if (grow > 0.75) clock += dt
    const f = flight(legs, clock)
    if (f.leg !== leg) [leg, landed] = [f.leg, false]
    if (!landed && clock % legs.at(-1)!.end > legs[leg]!.land - 0.25) {
      landed = true
      const to = (leg + 1) % stops.length
      for (const p of pins) if (p.stop === to) p.hop = 1
      const big = to === 1
      shows = Array.from({ length: big ? 5 : 1 }, (_, i) => ({ wait: i * 0.32, pin: to, big: big ? 1 : 0.7 }))
    }
    // 換方向時慢慢轉過去；正好要掉頭時先偏一點，才有轉的方向
    if (nose) {
      const flat = mix(nose, 1, f.at, -(nose[0] * f.at[0] + nose[1] * f.at[1] + nose[2] * f.at[2]))
      const same = unit(flat)
      const back = same[0] * f.nose[0] + same[1] * f.nose[1] + same[2] * f.nose[2] < -0.98
      nose = unit(mix(same, 1, back ? cross(f.at, same) : f.nose, 1 - Math.exp(-dt * 2.6) + 1e-4))
      nose = unit(mix(nose, 1, f.at, -(nose[0] * f.at[0] + nose[1] * f.at[1] + nose[2] * f.at[2])))
    }
    for (const p of pins) p.hop = Math.max(0, p.hop - dt / 1.3)
    trick = Math.max(0, trick - dt)
    smoke -= dt
    for (const s of shows) {
      s.wait -= dt
      if (s.wait > 0) continue
      const pin = pins.find((p) => p.stop === s.pin)?.el.getBoundingClientRect()
      const box = root.getBoundingClientRect()
      if (pin && pin.width) sparks.burst(pin.left - box.left + pin.width / 2 + (Math.random() - 0.5) * 130 * S, pin.top - box.top - (12 + Math.random() * 46) * S, s.big, dark())
    }
    shows = shows.filter((s) => s.wait > 0)

    if (!hold) {
      idle += dt
      yaw += spinX * dt
      pitch += spinY * dt
      const slow = Math.exp(-dt * 1.5)
      spinX *= slow
      spinY *= slow
      if (idle > HOLD) {
        const back = Math.exp(-dt * 2.2)
        yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)) * back
        pitch *= back
      }
    }
    pitch = Math.min(1.1, Math.max(-1.1, pitch))
    sparks.step(dt)
  }

  let frame = 0
  let last = 0
  let seen = true
  const tick = (now: number) => {
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000)
    last = now
    if (legs.length) step(dt)
    draw()
    frame = requestAnimationFrame(tick)
  }
  // 捲走了、切到別的 APP 就停下來，不耗電
  function wake() {
    const run = !calm && !gone && seen && !document.hidden
    root.classList.toggle('off', !run)
    if (run && !frame) {
      last = performance.now()
      frame = requestAnimationFrame(tick)
    } else if (!run && frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
  }

  const down = (e: PointerEvent) => {
    if ((e.target as Element).closest('a, button') || !e.isPrimary) return
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, far: 0, when: e.timeStamp }
    spinX = spinY = 0
  }
  const move = (e: PointerEvent) => {
    if (hold?.id !== e.pointerId) return
    const [dx, dy] = [(e.clientX - hold.x) / R, (e.clientY - hold.y) / R]
    const dt = Math.max(8, e.timeStamp - hold.t) / 1000
    hold.far += Math.hypot(dx, dy) * R
    if (hold.far > 6 && !root.hasPointerCapture(e.pointerId)) root.setPointerCapture(e.pointerId)
    yaw += dx
    pitch += dy
    spinX = spinX * 0.5 + (dx / dt) * 0.5
    spinY = spinY * 0.5 + (dy / dt) * 0.5
    Object.assign(hold, { x: e.clientX, y: e.clientY, t: e.timeStamp })
  }
  const up = (e: PointerEvent) => {
    if (hold?.id !== e.pointerId) return
    if (e.type === 'pointerup' && hold.far < 8 && e.timeStamp - hold.when < 500) {
      const box = root.getBoundingClientRect()
      sparks.burst(e.clientX - box.left, e.clientY - box.top, 1, dark())
    }
    if (e.timeStamp - hold.t > 90) spinX = spinY = 0
    hold = null
    idle = 0
  }
  const menu = (e: Event) => {
    if (!(e.target as Element).closest('a')) e.preventDefault() // 長按不要跳出選單
  }

  const eye = new IntersectionObserver(([e]) => {
    seen = e!.isIntersecting
    wake()
  })
  const size = new ResizeObserver(() => {
    measure()
    draw()
  })
  size.observe(root)
  if (!calm) {
    eye.observe(root)
    root.addEventListener('pointerdown', down)
    root.addEventListener('pointermove', move)
    for (const end of ['pointerup', 'pointercancel'] as const) root.addEventListener(end, up)
    root.addEventListener('contextmenu', menu)
    document.addEventListener('visibilitychange', wake)
  }
  measure()
  wake()
  void makeGlobe().then((g) => {
    if (gone) return g?.stop()
    globe = g
    ready = true
    root.dataset.globe = g ? 'solid' : 'flat'
    if (g) root.querySelector('.globe')!.append(g.canvas)
    measure()
    draw()
  })

  return {
    go(next) {
      stops = next
      legs = legsOf(next)
      pins = [...root.querySelectorAll<HTMLElement>('[data-stop]')].map((el) => ({ el, stop: Number(el.dataset.stop), hop: 0 }))
      // 不動的時候，停在飛往下一站的路上
      clock = calm ? (legs[0]!.start + legs[0]!.land) / 2 : 0
      ;[leg, landed, nose] = [-1, false, null]
      draw()
    },
    trick() {
      if (!calm && trick === 0) trick = TRICK
    },
    stop() {
      gone = true
      wake()
      eye.disconnect()
      size.disconnect()
      globe?.stop()
      delete root.dataset.globe
      root.removeEventListener('pointerdown', down)
      root.removeEventListener('pointermove', move)
      for (const end of ['pointerup', 'pointercancel'] as const) root.removeEventListener(end, up)
      root.removeEventListener('contextmenu', menu)
      document.removeEventListener('visibilitychange', wake)
    },
  }
}
