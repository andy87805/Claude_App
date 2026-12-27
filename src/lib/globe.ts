import { SPOTS } from './spots'

/** 地球上的點和方向，長度都是 1。x 往東經 90、y 往北極、z 往經度 0 */
export type V = [number, number, number]
/** 3x3，一列一列放：把地球上的方向轉成畫面上的方向（x 右、y 上、z 朝自己） */
export type Turn = [V, V, V]

export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const mix = (a: V, x: number, b: V, y: number): V => [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y]
export function unit(a: V): V {
  const n = Math.hypot(...a) || 1
  return [a[0] / n, a[1] / n, a[2] / n]
}
export const turn = (m: Turn, a: V): V => [dot(m[0], a), dot(m[1], a), dot(m[2], a)]
export const angle = (a: V, b: V) => Math.acos(Math.min(1, Math.max(-1, dot(a, b))))

const RAD = Math.PI / 180
export const spot = (lat: number, lon: number): V => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)]

/** 太陽現在在哪裡的正上方，用來分白天和晚上 */
export function sunAt(now: Date): V {
  const day = (now.getTime() - Date.UTC(now.getUTCFullYear(), 0, 1)) / 86_400_000
  const hours = now.getUTCHours() + now.getUTCMinutes() / 60
  return spot(-23.44 * Math.cos((2 * Math.PI * (day + 10)) / 365.25), (12 - hours) * 15)
}

/** 一站一個國家：國碼，和貼紙要站的地方 */
export type Stop = { land: string; at: V }
/** 貼紙站在國家中間；沒列的用首都或大城市 */
const MIDDLE: Record<string, [lat: number, lon: number]> = {
  TW: [23.7, 121], JP: [36.5, 138.3], US: [39.5, -98], FR: [46.8, 2.5], TH: [15.5, 101], AU: [-25, 134], CN: [35, 104], KR: [36.4, 127.9],
  GB: [53, -1.5], IT: [42.8, 12.5], DE: [51, 10], ES: [40, -4], VN: [16, 107], IN: [22, 79], CA: [56, -106], BR: [-10, -53], RU: [61, 95], TR: [39, 35],
}
const HOME = 'TW'
const WORLD = ['JP', 'US', 'FR', 'TH', 'AU']
/** 太近的只留一個，貼紙才不會疊在一起 */
const APART = 14 * RAD

/** 環遊世界的順序：從台灣出發，第一站是下一趟要去的國家，再繞一圈回來 */
export function tourOf(land = '', tz = ''): Stop[] {
  const stop = (code: string, spare = ''): Stop | null => {
    const place = MIDDLE[code] ?? SPOTS[spare]
    return place ? { land: code, at: spot(...place) } : null
  }
  const first = land === HOME ? null : stop(land, tz)
  return [stop(HOME)!, ...(first ? [first] : []), ...WORLD.map((c) => stop(c)!).filter((s) => !first || angle(s.at, first.at) > APART)]
}

export type Leg = { from: V; to: V; far: number; /** 第幾秒起飛、降落、離開 */ start: number; land: number; end: number }
const SPEED = 15 * RAD
/** 再近也飛這麼久，才看得到起飛和降落 */
const SHORT = 3.4
/** 到了以後停一下 */
const REST = 1.6

export function legsOf(stops: Stop[]): Leg[] {
  let clock = 0
  return stops.map((s, i) => {
    const to = stops[(i + 1) % stops.length]!.at
    const far = angle(s.at, to)
    const start = clock
    const land = start + Math.max(SHORT, 0.9 + far / SPEED)
    clock = land + REST
    return { from: s.at, to, far, start, land, end: clock }
  })
}

/** 第 seconds 秒飛到哪裡、機頭朝哪邊 */
export function flight(legs: Leg[], seconds: number): { leg: number; at: V; nose: V; gone: number } {
  const t = seconds % legs.at(-1)!.end
  const leg = legs.findIndex((l) => t < l.end)
  const { from, to, far, start, land } = legs[leg]!
  const k = Math.min(1, (t - start) / (land - start))
  // 起飛和降落慢一點
  const gone = far * (k - Math.sin(2 * Math.PI * k) / (2 * Math.PI) * 0.75)
  const ahead = unit(mix(to, 1, from, -dot(from, to)))
  return { leg, at: mix(from, Math.cos(gone), ahead, Math.sin(gone)), nose: mix(ahead, Math.cos(gone), from, -Math.sin(gone)), gone }
}

/** 飛機在畫面上的位置：地球中間偏上、朝著自己的那一面 */
const UP = 0.56
const NEAR = Math.sqrt(1 - UP * UP)

/** 把地球轉到：飛機在 UP、NEAR 那一點，機頭朝右 */
export function follow(at: V, nose: V): Turn {
  const side = cross(at, nose)
  return [nose, mix(at, UP, side, NEAR), mix(at, NEAR, side, -UP)]
}

/** 再用手指轉：先左右、再上下 */
export function nudge(m: Turn, yaw: number, pitch: number): Turn {
  const [c, s, C, S] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
  const x = mix(m[0], c, m[2], s)
  const z = mix(m[2], c, m[0], -s)
  return [x, mix(m[1], C, z, -S), mix(z, C, m[1], S)]
}
