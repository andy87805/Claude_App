import { KIND_ART } from './kinds'
import { PACK_ART } from './pack'
import { SKY_ART } from './sky'
import { arch, BLUE, CREAM, flat, GREEN, INK, line, ORANGE, oval, PINK, rect, RED, repeat, roof, s, type Shape, SKY, WHITE, YELLOW } from './shapes'

const STONE = '#e4e6ec'
const BRICK = '#e06a42'
const WOOD = '#c9835a'
const LEAF = '#59c08a'
const LIME = '#8fe0b2'

/** 景點貼紙，畫在 100×100 的格子裡。編號和 src/lib/stickers.ts 相同 */
export const ART: Record<string, Shape[]> = {
  ...KIND_ART,
  ...PACK_ART,
  ...SKY_ART,
  nightmarket: [
    s(BRICK, rect(10, 58, 80, 34, 4)), flat(YELLOW, rect(18, 66, 28, 16, 2) + rect(54, 66, 28, 16, 2)),
    s(WHITE, 'M6 44H94L88 60H12z'), flat(RED, repeat(4, (i) => `M${8 + i * 22} 45h11l-1 14h-9z`)),
    line('M2 12Q50 32 98 12'), s(RED, oval(20, 28, 9) + oval(50, 33, 9) + oval(80, 28, 9)), flat(YELLOW, oval(20, 28, 3) + oval(50, 33, 3) + oval(80, 28, 3)),
  ],
  airport: [
    s(SKY, 'M40 44L18 14H30L62 42zM40 60L18 88H30L62 62z'), s(ORANGE, 'M8 32H18L28 46H12z'),
    s(WHITE, 'M8 52Q10 42 26 42H72Q94 43 96 53Q94 63 72 63H26Q12 63 8 52z'), flat(BLUE, 'M76 46Q86 47 89 52H76z' + repeat(4, (i) => oval(32 + i * 10, 51, 3))),
  ],
  hotel: [
    s(PINK, rect(16, 18, 52, 76, 4)), s(YELLOW, repeat(3, (r) => rect(25, 28 + r * 17, 12, 10, 2) + rect(47, 28 + r * 17, 12, 10, 2))),
    s(WHITE, rect(60, 52, 32, 42, 3)), s(INK, arch(33, 78, 18, 16)), s(BLUE, 'M88 8A15 15 0 1 0 96 34A13 13 0 0 1 88 8z'), flat(SKY, rect(67, 60, 7, 9, 1) + rect(79, 60, 7, 9, 1) + rect(67, 76, 7, 9, 1) + rect(79, 76, 7, 9, 1)),
  ],
  hotspring: [
    s(WOOD, 'M8 56H92L84 90Q50 97 16 90z'), s(SKY, oval(50, 57, 42, 11)), flat(WHITE, oval(34, 58, 9, 2.5) + oval(66, 55, 7, 2)),
    line('M30 42Q22 33 30 25T30 8M50 40Q42 31 50 23T50 5M70 42Q62 33 70 25T70 8'), flat('#a5633f', 'M20 76Q50 83 80 76V80Q50 87 20 80z'),
  ],
  hsr: [
    s(WHITE, 'M4 40H56Q84 42 96 72Q98 82 88 82H4z'), flat(ORANGE, 'M4 63H91Q95 69 95 74H4z'), flat(INK, 'M60 47Q74 49 82 60H64z' + repeat(4, (i) => rect(9 + i * 12, 48, 8, 9, 2))),
    line('M2 92H98M4 40H56Q84 42 96 72Q98 82 88 82H4z'),
  ],
  aquarium: [
    s(BLUE, rect(6, 14, 88, 76, 12)), flat(SKY, 'M12 32Q24 24 36 32T60 32T88 32V28Q88 20 80 20H20Q12 20 12 28z'), s(ORANGE, 'M66 54L84 42V68z'), s(ORANGE, 'M20 55Q32 36 52 40Q68 44 70 55Q66 68 50 70Q30 72 20 55z'),
    flat(WHITE, 'M42 40Q50 55 42 70Q50 72 55 69Q62 55 54 40z' + oval(31, 52, 4.5)), flat(INK, oval(30, 52, 2.2)), flat(WHITE, oval(20, 40, 3) + oval(26, 31, 2)), flat(GREEN, 'M74 88Q68 78 76 72Q72 80 82 88z'),
  ],
  zoo: [
    s(YELLOW, oval(26, 26, 13) + oval(74, 26, 13)), flat(PINK, oval(26, 27, 6) + oval(74, 27, 6)), s(YELLOW, oval(50, 54, 38, 36)),
    flat(ORANGE, 'M44 18H56L50 34zM12 48L28 52L13 59zM88 48L72 52L87 59zM17 68L30 66L22 77zM83 68L70 66L78 77z'), flat(CREAM, oval(50, 70, 19, 14)),
    flat(INK, oval(35, 50, 4) + oval(65, 50, 4)), s(INK, 'M44 61H56L50 67z'), line('M50 67V71Q44 78 38 73M50 71Q56 78 62 73'),
  ],
  themepark: [
    line('M50 46L28 94M50 46L72 94M20 94H80'), s(WHITE, oval(50, 46, 33)), line('M50 13V79M17 46H83M27 23L73 69M73 23L27 69'), s(BLUE, oval(50, 46, 8)),
    s(RED, rect(42, 4, 16, 14, 5) + rect(42, 74, 16, 14, 5)), s(YELLOW, rect(8, 39, 16, 14, 5) + rect(76, 39, 16, 14, 5)), s(PINK, rect(17, 14, 15, 14, 5) + rect(68, 64, 15, 14, 5)), s(GREEN, rect(68, 14, 15, 14, 5) + rect(17, 64, 15, 14, 5)),
  ],
  museum: [
    s(STONE, rect(4, 87, 92, 8, 3)), s(WHITE, rect(10, 58, 80, 30)), flat(SKY, rect(17, 65, 6, 16, 2) + rect(27, 65, 6, 16, 2) + rect(67, 65, 6, 16, 2) + rect(77, 65, 6, 16, 2)),
    s(CREAM, 'M26 60L50 42L74 60z'), s(SKY, 'M34 40A16 18 0 0 1 66 40z'), s(BLUE, arch(43, 68, 14, 20)), line('M50 21V8'),
  ],
  theater: [
    s(RED, rect(8, 16, 84, 70, 6)), s(INK, rect(22, 28, 56, 48, 2)), flat(YELLOW, 'M50 40l4 9 10 1-7.500 6.500 2.300 9.500-8.800-5.200-8.800 5.200 2.300-9.500L36 50l10-1z'),
    s(RED, 'M12 28H40Q38 54 20 68V86H12zM88 28H60Q62 54 80 68V86H88z'), s(YELLOW, 'M6 12H94V26Q87 34 80 26Q73 34 65 26Q58 34 50 26Q42 34 35 26Q27 34 20 26Q13 34 6 26z'), s(WOOD, rect(4, 84, 92, 10, 3)),
  ],
  church: [
    s('#bfe3ff', 'M50 18L92 92H8z'), flat(WHITE, 'M50 34L78 84H22z'), flat('#bfe3ff', 'M47 40H53V84H47zM32 66H68V71H32z'), s(BLUE, arch(42, 72, 16, 20)), line('M50 18V2M43 8H57'),
  ],
  temple: [
    s(STONE, rect(6, 87, 88, 8, 3)), s(RED, rect(14, 62, 72, 26)), flat(CREAM, rect(41, 67, 18, 21)), s(ORANGE, roof(50, 63, 96, 20)), s(YELLOW, rect(30, 37, 40, 10)), s(ORANGE, roof(50, 38, 72, 20)),
  ],
  historic: [
    s(BRICK, rect(6, 70, 88, 24, 3)), flat('#b94a28', repeat(5, (i) => rect(13 + i * 16, 77, 10, 3) + rect(20 + i * 14, 85, 9, 3))), s('#ff9465', rect(20, 56, 60, 16, 3)), s(WHITE, rect(38, 26, 22, 45, 2)),
    s(ORANGE, 'M32 28L49 6L66 28z'), flat(BLUE, arch(45, 34, 8, 13) + arch(45, 53, 8, 12)), s(GREEN, oval(14, 64, 10) + oval(87, 63, 11)),
  ],
  station: [
    s(WHITE, rect(8, 52, 84, 42, 3)), s(WHITE, rect(30, 32, 40, 62, 3)), s(ORANGE, rect(25, 24, 50, 11, 4)), flat(BLUE, repeat(3, (i) => arch(35 + i * 11.5, 58, 7, 18))), flat(BLUE, arch(14, 66, 9, 18) + arch(77, 66, 9, 18)),
    flat(INK, arch(44, 80, 12, 14)), s(YELLOW, oval(50, 46, 7)),
  ],
  shopping: [
    line('M24 36V24Q24 10 38 10Q50 10 50 24V36'), s(ORANGE, 'M10 32H62L66 92H6z'), flat(WHITE, 'M36 74q-15-10-8-18q5-4 8 3q3-7 8-3q7 8-8 18z'),
    line('M66 58V50Q66 40 75 40Q84 40 84 50V58'), s(SKY, 'M56 54H92L96 92H52z'), flat(WHITE, rect(58, 70, 32, 5, 2)),
  ],
  cafe: [
    line('M74 50Q94 48 92 62Q90 76 70 74'), s(WHITE, 'M14 42H76V64Q76 86 56 86H34Q14 86 14 64z'), s('#8a5136', oval(45, 43, 31, 8)), flat(CREAM, 'M45 48q-10-4-7-7q3-2 7 1q4-3 7-1q3 3-7 7z'),
    s(SKY, 'M6 86H84Q80 95 70 95H20Q10 95 6 86z'), line('M34 28Q28 21 34 14M54 28Q48 21 54 14'),
  ],
  restaurant: [
    line('M58 44L92 6M68 48L98 16'), s(CREAM, 'M14 42Q30 24 50 28Q74 24 86 42z'), flat(RED, oval(36, 37, 6, 4)), flat(GREEN, 'M54 32q8-3 12 4q-8 3-12-4z'), s(YELLOW, 'M20 42Q26 34 32 42Q38 34 44 42Q50 34 56 42Q62 34 68 42Q74 34 80 42z'),
    s(RED, 'M6 42H94Q92 72 68 82V90H32V82Q8 72 6 42z'), flat(WHITE, 'M15 52H85L83 58H17z'),
  ],
  beach: [
    s(BLUE, 'M4 68Q20 60 36 68T68 68T96 68V84H4z'), s(YELLOW, 'M4 82Q50 72 96 82V94H4z'), line('M50 30L56 88'), s(RED, 'M10 48Q18 12 50 12Q84 12 92 44Q80 36 71 46Q60 36 50 47Q40 38 30 49Q20 40 10 48z'),
    s(WHITE, 'M30 49Q34 22 50 12Q48 28 50 47Q40 38 30 49zM71 46Q68 24 50 12Q84 12 92 44Q80 36 71 46z'),
  ],
  lake: [
    s(LEAF, 'M2 56L24 20L42 46L62 12L98 56z'), flat(WHITE, 'M24 20L17 32L24 29L30 33zM62 12L54 25L62 22L69 27z'), s(BLUE, 'M4 54H96V80Q84 94 50 94Q16 94 4 80z'), flat(SKY, rect(14, 64, 20, 3, 1) + rect(62, 84, 18, 3, 1) + rect(70, 62, 16, 3, 1)),
    line('M50 48V74'), s(WHITE, 'M52 46L72 68H52z'), s(ORANGE, 'M28 72H74L66 84H36z'),
  ],
  island: [
    s(YELLOW, oval(78, 20, 12)), s(BLUE, 'M2 76Q14 70 26 76T50 76T74 76T98 76V92Q50 100 2 92z'), s(CREAM, 'M16 78Q28 58 52 58Q76 58 86 78Q50 84 16 78z'), s(WOOD, 'M46 64Q50 46 42 30L50 27Q60 46 56 64z'),
    s(GREEN, 'M46 30Q24 16 10 36Q28 30 46 30zM46 30Q38 6 62 6Q52 16 46 30zM46 30Q68 12 80 36Q64 30 46 30zM46 30Q24 32 22 54Q32 38 46 30zM46 30Q66 34 66 56Q58 40 46 30z'),
  ],
  garden: [
    s(GREEN, 'M50 94Q48 70 50 56M50 90Q26 90 20 68Q44 66 50 90zM50 90Q74 90 80 68Q56 66 50 90z'), s(PINK, repeat(6, (i) => oval(Number((50 + Math.cos(i * 1.0472) * 18).toFixed(1)), Number((36 + Math.sin(i * 1.0472) * 18).toFixed(1)), 13))), s(YELLOW, oval(50, 36, 12)),
    flat(INK, oval(46, 35, 1.8) + oval(54, 35, 1.8)), line('M46 40Q50 43 54 40'),
  ],
  park: [
    s(WOOD, rect(34, 60, 12, 30, 2)), s(GREEN, 'M40 6Q56 6 58 20Q72 26 68 42Q70 62 40 64Q10 62 12 42Q8 26 22 20Q24 6 40 6z'), flat(LIME, oval(28, 28, 6) + oval(46, 20, 4) + oval(52, 42, 6)),
    s(LEAF, 'M2 88Q50 78 98 88V95H2z'), s(ORANGE, rect(56, 66, 38, 7, 2) + rect(56, 77, 38, 7, 2)), line('M62 84V92M88 84V92M62 66V77M88 66V77'),
  ],
  mountain: [
    s(YELLOW, oval(76, 24, 13)), s(LEAF, 'M36 92L68 34L98 92z'), s(GREEN, 'M2 92L40 14L78 92z'), s(WHITE, 'M40 14L26 43L34 39L41 47L48 39L55 44z'), flat('#2c9a69', 'M58 60L66 76L50 92H70L78 92z'),
  ],
  /** 路線卡的小車，不能選 */
  car: [
    s(INK, rect(18, 20, 17, 10, 4) + rect(64, 20, 17, 10, 4) + rect(18, 70, 17, 10, 4) + rect(64, 70, 17, 10, 4)),
    s(ORANGE, 'M10 38Q10 25 24 25H72Q92 28 94 50Q92 72 72 75H24Q10 75 10 62z'), s(WHITE, rect(26, 33, 30, 34, 6)),
    s(SKY, 'M60 33Q74 40 74 50T60 67z'), s(YELLOW, oval(87, 37, 4) + oval(87, 63, 4)),
  ],
  pin: [
    flat('#c9cedb', oval(50, 91, 22, 5)), s(RED, 'M50 90Q18 56 18 36A32 32 0 0 1 82 36Q82 56 50 90z'), s(WHITE, oval(50, 36, 14)), flat(INK, oval(45, 35, 2.2) + oval(55, 35, 2.2)), line('M46 41Q50 44 54 41'),
  ],
}
