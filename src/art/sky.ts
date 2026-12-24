import { BLUE, flat, INK, line, ORANGE, oval, repeat, s, type Shape, SKY, WHITE, YELLOW } from './shapes'

/** 天氣，畫在 100×100 的格子裡 */
const CLOUD = 'M26 58A17 17 0 0 1 26 26A24 24 0 0 1 70 22A19 19 0 0 1 76 58z'
const face = (x: number, y: number): Shape[] => [flat(INK, oval(x - 9, y, 2.8) + oval(x + 9, y, 2.8)), line(`M${x - 6} ${y + 7}Q${x} ${y + 12} ${x + 6} ${y + 7}`)]
const rays = repeat(10, (i) => {
  const at = (angle: number, r: number) => `${(50 + Math.cos(angle) * r).toFixed(1)} ${(50 + Math.sin(angle) * r).toFixed(1)}`
  const a = i * 0.6283
  return `M${at(a - 0.3, 30)}L${at(a, 47)}L${at(a + 0.3, 30)}z`
})

export const SKY_ART: Record<string, Shape[]> = {
  'sky-sun': [s(ORANGE, rays), s(YELLOW, oval(50, 50, 28)), ...face(50, 48)],
  'sky-cloud': [s(YELLOW, oval(66, 36, 21)), s(WHITE, 'M26 78A17 17 0 0 1 26 46A22 22 0 0 1 66 44A18 18 0 0 1 74 78z'), ...face(49, 60)],
  'sky-rain': [s(WHITE, CLOUD), ...face(50, 41), s(BLUE, repeat(3, (i) => `M${28 + i * 22} 66q8 12 0 18q-8 -6 0 -18z`))],
  'sky-storm': [s('#c3ccda', CLOUD), ...face(50, 41), s(YELLOW, 'M52 62L36 80H47L42 96L64 74H52L58 62z')],
  'sky-snow': [s(WHITE, CLOUD), ...face(50, 41), s(SKY, repeat(3, (i) => oval(28 + i * 22, 74 + (i % 2) * 10, 5)))],
  'sky-fog': [s(WHITE, CLOUD), ...face(50, 41), line('M18 71H70M30 83H84')],
}
