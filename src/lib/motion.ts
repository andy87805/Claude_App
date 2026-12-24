export const SPRING = 'cubic-bezier(.3,1.6,.5,1)'

/** 不演動畫：使用者開了「減少動態效果」，或瀏覽器不支援 */
export function calm(): boolean {
  if (typeof Element === 'undefined' || !Element.prototype.animate) return true
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

export function play(el: Element, frames: Keyframe[], options: KeyframeAnimationOptions): Animation | null {
  return calm() ? null : el.animate(frames, options)
}

type Flight = { size: number; ms: number; up: number; spin?: number; pop?: number; end?: number; onLand?: () => void }

/** 讓一張貼紙沿著弧線飛過畫面。回傳的函式會立刻結束飛行，不會再呼叫 onLand */
export function flyTo(node: HTMLElement, from: DOMRect, to: DOMRect, { size, ms, up, spin = 0, pop = 0, end = 1, onLand }: Flight): () => void {
  if (calm()) {
    onLand?.()
    return () => {}
  }
  node.className = 'fly'
  node.setAttribute('aria-hidden', 'true')
  node.style.width = node.style.height = `${size}px`
  document.body.append(node)
  const middle = (r: DOMRect) => [r.left + r.width / 2 - size / 2, r.top + r.height / 2 - size / 2] as const
  const [x0, y0] = middle(from)
  const [x1, y1] = middle(to)
  const frames = Array.from({ length: 21 }, (_, i) => {
    const t = i / 20
    const arc = Math.sin(t * Math.PI)
    return { transform: `translate(${x0 + (x1 - x0) * t}px, ${y0 + (y1 - y0) * t - arc * up}px) rotate(${spin * t}deg) scale(${1 + (end - 1) * t + arc * pop})` }
  })
  const flight = node.animate(frames, { duration: ms, easing: 'cubic-bezier(.4,0,.5,1)', fill: 'forwards' })
  flight.onfinish = () => {
    node.remove()
    onLand?.()
  }
  return () => {
    flight.onfinish = null
    flight.cancel()
    node.remove()
  }
}
