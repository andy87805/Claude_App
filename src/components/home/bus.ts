import { CREAM, flat, line, ORANGE, oval, PINK, rect, RED, s, type Shape, SKY, WHITE, YELLOW } from '@/art/shapes'

/** 窗戶的直徑，和一個窗戶佔的寬度 */
export const WINDOW = 36
const PITCH = 41
/** 駕駛座在 x=8 的右邊，和 Cat.tsx 的車頭接起來 */
const BACK = 8
const RIGHT = 200
const BOTTOM = 206

/** 家庭巴士：車長跟著家人的數目，五個人以下一層，再多就兩層 */
export function busOf(people: number) {
  const rows = people > 5 ? 2 : 1
  const cols = Math.max(4, Math.ceil(people / rows))
  const left = BACK - 14 - cols * PITCH
  const roof = 124 - rows * PITCH - 8
  const windows = Array.from({ length: rows * cols }, (_, i) => ({ x: left + 8 + PITCH / 2 + (i % cols) * PITCH, y: roof + 7 + PITCH / 2 + Math.floor(i / cols) * PITCH }))
  const box = { x: left - 14, y: roof - 36, w: RIGHT - left + 14, h: BOTTOM - roof + 36 }

  const suitcase = (fill: string, x: number, w: number, h: number): Shape[] => [
    line(`M${x + w / 2 - 6} ${roof - 2 - h}v-5h12v5`), s(fill, rect(x, roof - 2 - h, w, h, 5)), flat(CREAM, rect(x + 7, roof - h, 4, h - 4) + rect(x + w - 11, roof - h, 4, h - 4)),
  ]
  const behind: Shape[] = [
    ...suitcase(SKY, left + 22, 46, 26), ...suitcase(PINK, left + 73, 34, 19),
    // 泳圈
    s(YELLOW, oval(left + 126, roof - 13, 14)), flat(WHITE, oval(left + 126, roof - 13, 5.5)), line(oval(left + 126, roof - 13, 5.5)),
    s(CREAM, `M${left} 140V${roof + 18}Q${left} ${roof} ${left + 18} ${roof}H${BACK - 16}Q${BACK - 2} ${roof} ${BACK} ${roof + 16}V140z`),
    s(ORANGE, rect(left + 12, roof - 4, BACK - left - 24, 7, 3)),
  ]
  const front: Shape[] = [
    s(ORANGE, `M${left - 3} 178V136Q${left - 3} 126 ${left + 6} 126H32Q36 130 44 130H128Q134 130 138 125Q168 124 180 141Q191 154 188 178z`),
    flat(CREAM, rect(left - 1, 162, 189 - left, 5)),
    s('#d94f17', `M${left + 10} 178Q${left + 12} 153 ${left + 38} 153Q${left + 64} 153 ${left + 66} 178z`),
    s(RED, rect(left - 8, 144, 7, 12, 3)),
  ]
  return { left, windows, box, behind, front, wheel: left + 38 }
}
