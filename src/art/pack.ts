import { BLUE, CREAM, flat, GREEN, INK, line, ORANGE, oval, PINK, rect, RED, repeat, s, type Shape, SKY, WHITE, YELLOW } from './shapes'

/** 打包清單的東西，畫法和景點貼紙相同 */
export const PACK_ART: Record<string, Shape[]> = {
  passport: [s(BLUE, rect(18, 6, 64, 88, 9)), s(YELLOW, oval(50, 42, 17)), line('M33 42H67M50 25Q38 42 50 59Q62 42 50 25'), flat(WHITE, rect(34, 72, 32, 7, 3))],
  charger: [line('M50 66Q50 92 74 90Q92 88 90 70'), s(WHITE, rect(24, 30, 52, 38, 10)), s(INK, rect(34, 12, 8, 18, 2) + rect(58, 12, 8, 18, 2)), s(YELLOW, 'M54 36L42 51H50L46 62L58 47H50z')],
  battery: [s(GREEN, rect(22, 8, 56, 86, 11)), s(WHITE, rect(32, 18, 36, 30, 5)), flat(GREEN, rect(37, 23, 8, 20, 2) + rect(48, 23, 8, 20, 2)), s(YELLOW, 'M55 54L38 74H49L45 90L63 69H52z')],
  clothes: [s(SKY, 'M32 14L6 30L16 50L26 44V90H74V44L84 50L94 30L68 14Q50 30 32 14z'), s(YELLOW, oval(50, 60, 10))],
  jacket: [s(ORANGE, 'M32 12L6 32L12 80L26 78V92H74V78L88 80L94 32L68 12Q50 24 32 12z'), line('M50 22V92M26 78V46M74 78V46'), s(YELLOW, oval(50, 48, 4) + oval(50, 66, 4))],
  shoes: [s(PINK, 'M8 40Q20 34 30 40L58 56Q90 58 92 76H8z'), s(WHITE, rect(4, 74, 92, 14, 6)), line('M36 46L30 54M46 51L40 60')],
  toothbrush: [s(BLUE, 'M12 80L64 28L74 38L22 90Q10 92 12 80z'), s(WHITE, 'M58 22L70 10L92 32L80 44z'), flat(GREEN, 'M66 14L70 10L92 32L88 36z')],
  sunscreen: [s(ORANGE, rect(36, 6, 28, 18, 4)), s(YELLOW, 'M28 24H72L76 88Q76 94 70 94H30Q24 94 24 88z'), s(WHITE, oval(50, 58, 14)), s(ORANGE, oval(50, 58, 6))],
  umbrella: [line('M50 14V80Q50 92 40 92Q32 92 32 84'), s(ORANGE, 'M8 54Q10 16 50 14Q90 16 92 54Q82 44 71 54Q60 44 50 54Q40 44 29 54Q18 44 8 54z'), s(WHITE, 'M29 54Q32 28 50 14Q68 28 71 54Q60 44 50 54Q40 44 29 54z')],
  medicine: [s(WHITE, rect(18, 32, 64, 56, 8)), flat(RED, rect(43, 44, 14, 34, 2) + rect(33, 54, 34, 14, 2)), line('M36 32V18H64V32')],
  camera: [s(INK, rect(32, 14, 36, 20, 6)), s(PINK, rect(6, 26, 88, 60, 10)), s(WHITE, oval(50, 56, 21)), s(SKY, oval(50, 56, 12)), s(YELLOW, oval(81, 39, 5))],
  hat: [s(YELLOW, oval(50, 72, 46, 14)), s(YELLOW, 'M24 70Q22 24 50 22Q78 24 76 70Q50 80 24 70z'), s(RED, 'M24 60Q50 72 76 60V71Q50 82 24 71z')],
  sunglasses: [line('M8 38L2 30M92 38L98 30'), s(INK, 'M6 38H46Q48 70 27 70Q8 70 6 38zM54 38H94Q92 70 73 70Q52 70 54 38z'), line('M44 42Q50 37 56 42'), flat(ORANGE, 'M13 44H39Q38 62 27 62Q15 62 13 44zM61 44H87Q85 62 73 62Q62 62 61 44z')],
  swim: [s(BLUE, 'M20 10H34Q36 34 50 34Q64 34 66 10H80V44Q70 54 84 78L62 92Q50 76 38 92L16 78Q30 54 20 44z'), flat(YELLOW, oval(40, 56, 4) + oval(60, 56, 4) + oval(50, 68, 4))],
  bottle: [s(ORANGE, rect(36, 6, 28, 16, 4)), s(SKY, 'M32 22H68V38L74 48V88Q74 94 68 94H32Q26 94 26 88V48L32 38z'), flat(BLUE, rect(26, 58, 48, 20))],
  towel: [s(CREAM, rect(10, 20, 80, 10, 5)), s(GREEN, rect(20, 24, 60, 66, 4)), flat(WHITE, rect(20, 62, 60, 6) + rect(20, 74, 60, 6))],
  wallet: [s(GREEN, rect(8, 26, 84, 58, 9)), s(WHITE, rect(20, 14, 48, 16, 3)), s(GREEN, rect(8, 30, 84, 54, 9)), s(YELLOW, rect(62, 46, 32, 22, 6)), s(INK, oval(74, 57, 3))],
  headphones: [line('M16 62Q14 16 50 16Q86 16 84 62'), s(PINK, rect(8, 52, 20, 36, 8) + rect(72, 52, 20, 36, 8))],
  snack: [s(RED, 'M20 12L28 18L36 12L44 18L52 12L60 18L68 12L76 18L82 12V92L76 86L68 92L60 86L52 92L44 86L36 92L28 86L20 92z'), s(YELLOW, oval(51, 52, 18)), s(ORANGE, repeat(3, (i) => oval(43 + i * 8, 48 + (i % 2) * 8, 3)))],
  toy: [s(WHITE, oval(50, 50, 40)), s(RED, 'M50 10Q70 28 50 50Q22 48 14 32Q26 12 50 10z'), s(BLUE, 'M90 52Q72 66 50 50Q66 26 84 30Q90 40 90 52z'), s(YELLOW, 'M30 84Q28 62 50 50Q66 70 58 89Q42 92 30 84z')],
  book: [s(PINK, 'M50 24Q30 12 8 18V80Q30 74 50 86Q70 74 92 80V18Q70 12 50 24z'), s(WHITE, 'M50 32Q32 22 17 25V70Q34 66 50 76Q66 66 83 70V25Q68 22 50 32z'), line('M50 30V80')],
  box: [s('#e0ab74', 'M12 34L50 18L88 34V78L50 94L12 78z'), s(CREAM, 'M12 34L50 50L88 34L50 18z'), line('M50 50V94')],
  stamp: [s(RED, oval(50, 18, 14)), s(RED, 'M42 30H58L62 62H38z'), s(BLUE, rect(20, 60, 60, 18, 5)), flat(INK, rect(24, 78, 52, 7, 2))],
}
