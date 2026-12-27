import { bounce, seat, type Spring } from '@/lib/bounce'

/** 平常一秒走多遠（還沒乘上每一層的快慢） */
const PACE = 64
const FAST = 4.2
const G = 1500

export type Ride = { /** 畫面有增減之後呼叫，重新找要動的東西 */ scan(): void; jump(): void; stop(): void }

/**
 * 讓首頁的風景動起來。每一層離得越遠走得越慢：
 *   data-loop="快慢,多長重複一次"  一整條，接得起來的（山、海浪、馬路）
 *   data-drift="快慢,起點,多久出現一次"  單獨一個，走出一邊再從另一邊進來（雲、代表物）
 * calm：手機設定「減少動態效果」時只擺好位置，不動。
 */
export function startRide(root: HTMLElement, calm: boolean): Ride {
  const $ = (q: string) => [...root.querySelectorAll<HTMLElement>(q)]
  const cat = $('[data-cat]')[0]!
  let body: HTMLElement | undefined
  const springs: Spring = { at: 0, v: 0, stiff: 190, calm: 7 } // 車身的避震器
  let family: { el: HTMLElement; s: Spring }[] = []
  let bump = 1.2 // 幾秒後壓到下一個小石頭
  let loops: { el: HTMLElement; pace: number; every: number }[] = []
  let drifts: { el: HTMLElement; pace: number; from: number; every: number; wide: number }[] = []
  let [W, S] = [0, 1]
  let gone = 0 // 走了多遠
  let speed = calm ? 1 : 3.4
  let want = 1
  let shown = 0
  let ahead = calm ? 0 : -1 // 巴士離原位多遠，-1 是整台在左邊外面
  let [up, rising] = [0, 0]
  let wheels: Animation[] = []

  function measure() {
    W = root.clientWidth
    S = parseFloat(getComputedStyle(root).getPropertyValue('--s')) || 1
  }

  function draw() {
    for (const { el, pace, every } of loops) el.style.transform = `translate3d(${(-((gone * pace) % every) * S).toFixed(2)}px,0,0)`
    for (const { el, pace, from, every, wide } of drifts) {
      const lap = Math.max(every, W / S + wide + 20)
      const x = (((from + wide - gone * pace) % lap) + lap) % lap - wide
      el.style.transform = `translate3d(${(x * S).toFixed(2)}px,0,0)`
    }
    const x = ahead * (ahead < 0 ? W : 9 * S)
    cat.style.transform = `translate3d(${x.toFixed(2)}px,${(-up).toFixed(2)}px,0) rotate(${(up > 0 ? -rising / 110 : 0).toFixed(2)}deg)`
    // 加速時車頭翹起來；家人往後靠
    if (body) body.style.transform = `translateY(${(springs.at * S).toFixed(2)}px) rotate(${Math.max(-2.4, (speed - 1) * -0.75).toFixed(2)}deg)`
    for (const { el, s } of family) el.style.transform = `translateY(${(s.at * S).toFixed(2)}px) rotate(${(Math.max(-14, (speed - 1) * -4) + s.v * 0.05).toFixed(1)}deg)`
    if (Math.abs(speed - shown) > 0.04) {
      shown = speed
      root.style.setProperty('--rush', Math.max(0, Math.min(1, (speed - 1.5) / 2)).toFixed(2))
      for (const w of wheels) w.playbackRate = speed
    }
  }

  function step(dt: number) {
    speed += (want - speed) * (1 - Math.exp(-dt * (want > speed ? 3.2 : 1.6)))
    gone += speed * PACE * dt
    // 進場時從左邊開進來；加速時往前衝一點
    const to = Math.min(1, (speed - 1) / 3) * (ahead < -0.04 ? 0 : 1)
    ahead += (to - ahead) * (1 - Math.exp(-dt * 3))
    if (up > 0 || rising > 0) {
      up += rising * dt
      rising -= G * dt
      if (up <= 0) {
        ;[up, rising] = [0, 0]
        springs.v += 190
      }
    }
    bump -= dt * speed
    if (bump < 0) {
      bump = 1 + Math.random() * 1.8
      if (up === 0) springs.v -= 34 + Math.random() * 26
    }
    const before = springs.v
    bounce(springs, 0, dt)
    // 車身往上彈，坐在裡面的人先往下沉
    const push = Math.max(-900, Math.min(900, -(springs.v - before) / dt)) * 0.7 + (up > 0 ? -260 : 0)
    for (const { s } of family) bounce(s, push, dt)
  }

  let frame = 0
  let last = 0
  let seen = true
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    step(dt)
    draw()
    frame = requestAnimationFrame(tick)
  }
  // 捲走了、切到別的 APP 就停下來，不耗電
  function wake() {
    const run = !calm && seen && !document.hidden
    root.classList.toggle('off', !run)
    if (run && !frame) {
      last = performance.now()
      frame = requestAnimationFrame(tick)
    } else if (!run && frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
  }

  function scan() {
    measure()
    const nums = (text: string) => text.split(',').map(Number)
    loops = $('[data-loop]').map((el) => ({ el, pace: nums(el.dataset.loop!)[0]!, every: nums(el.dataset.loop!)[1]! }))
    drifts = $('[data-drift]').map((el) => {
      const [pace, from, every] = nums(el.dataset.drift!)
      // svg 沒有 offsetWidth
      return { el, pace: pace!, from: from!, every: every!, wide: el.getBoundingClientRect().width / S }
    })
    body = $('[data-body]')[0]
    family = $('[data-seat] > span').map((el, i) => ({ el, s: family[i]?.s ?? seat(i) }))
    if (typeof cat.getAnimations === 'function') wheels = cat.getAnimations({ subtree: true }).filter((a) => (a as CSSAnimation).animationName === 'spin')
    draw()
  }

  // 點一下家人會跳起來、寫出名字；按住其他地方加速。上下滑還是捲動頁面，瀏覽器會取消這次按住
  const down = (e: PointerEvent) => {
    const on = e.target as Element
    const who = on.closest<HTMLElement>('[data-seat]')
    if (who?.dataset.name) {
      family[Number(who.dataset.seat)]!.s.v -= 230
      who.classList.remove('hi')
      void who.offsetWidth // 連點時名字重新出現
      who.classList.add('hi')
    } else if (!on.closest('a, button')) want = FAST
  }
  const release = () => (want = 1)
  const menu = (e: Event) => {
    if (!(e.target as Element).closest('a')) e.preventDefault() // 長按不要跳出選單
  }
  const eye = new IntersectionObserver(([e]) => {
    seen = e!.isIntersecting
    wake()
  })
  const size = new ResizeObserver(scan)
  size.observe(root)
  if (!calm) {
    eye.observe(root)
    root.addEventListener('pointerdown', down)
    for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const) root.addEventListener(end, release)
    root.addEventListener('contextmenu', menu)
    document.addEventListener('visibilitychange', wake)
  }
  scan()
  wake()

  return {
    scan,
    jump() {
      if (calm || up > 0) return
      rising = 470 * Math.sqrt(S)
      up = 0.1
    },
    stop() {
      cancelAnimationFrame(frame)
      eye.disconnect()
      size.disconnect()
      root.removeEventListener('pointerdown', down)
      for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const) root.removeEventListener(end, release)
      root.removeEventListener('contextmenu', menu)
      document.removeEventListener('visibilitychange', wake)
    },
  }
}
