/** 坐在彈簧上的東西：車身、每個窗戶裡的家人。at 往下是正的 */
export type Spring = { at: number; v: number; stiff: number; calm: number }

/** 每個人的彈簧不太一樣，才不會整車一起動 */
export const seat = (i: number): Spring => ({ at: 0, v: 0, stiff: 210 + ((i * 53) % 90), calm: 7 + ((i * 3) % 4) })

const MOST = 12

/** push：這段時間被推的加速度 */
export function bounce(s: Spring, push: number, seconds: number) {
  const steps = Math.min(6, Math.max(1, Math.ceil(seconds * 120)))
  const dt = Math.min(seconds / steps, 1 / 120)
  for (let i = 0; i < steps; i++) {
    s.v += (push - s.at * s.stiff - s.v * s.calm) * dt
    s.at += s.v * dt
    if (Math.abs(s.at) > MOST) {
      s.at = Math.sign(s.at) * MOST
      s.v *= -0.3
    }
  }
}
