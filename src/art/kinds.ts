import { BLUE, CREAM, flat, GREEN, INK, line, ORANGE, rect, RED, repeat, s, type Shape, WHITE, YELLOW } from './shapes'

/** 不是地點的行程用的貼紙，不能自己換 */
export const KIND_ART: Record<string, Shape[]> = {
  ticket: [
    s(ORANGE, 'M6 30H94V44A8 8 0 0 0 94 60V74H6V60A8 8 0 0 0 6 44z'), line('M66 33V40M66 48V55M66 63V70'),
    flat(WHITE, rect(18, 40, 36, 6, 3) + rect(18, 52, 26, 6, 3) + rect(76, 46, 8, 12, 2)),
  ],
  todo: [
    s(YELLOW, rect(16, 14, 68, 78, 8)), s(WHITE, rect(25, 27, 50, 56, 3)), s(BLUE, rect(35, 6, 30, 16, 5)),
    flat(INK, repeat(2, (i) => rect(45, 58 + i * 13, 23, 5, 2))), flat(GREEN, rect(32, 56, 9, 9, 2) + rect(32, 69, 9, 9, 2)), line('M33 43L41 50L57 35'),
  ],
  memo: [
    s(CREAM, 'M14 16H86V66L66 88H14z'), s(YELLOW, 'M86 66H66V88z'), flat(INK, repeat(3, (i) => rect(26, 38 + i * 13, i === 2 ? 28 : 46, 5, 2))),
    s(RED, 'M50 6A9 9 0 1 0 50.1 6zM50 24V30'),
  ],
}
