import { ART } from './stickers'
import { arch, BLUE, CREAM, flat, GREEN, INK, line, ORANGE, oval, PINK, rect, RED, repeat, roof, s, type Shape, SKY, WHITE, YELLOW } from './shapes'

const STONE = '#e4e6ec'
const GREY = '#aab1c2'
const JADE = '#4fb7a3'
const GOLD = '#f5b52e'
const SAND = '#e9c79a'
const WOOD = '#c9835a'
const eye = (x: number, y: number): string => oval(x, y, 3.2)
/** 一排窗戶 */
const windows = (x: number, y: number, n: number, gap: number, w: number, h: number): string => repeat(n, (i) => rect(x + i * gap, y, w, h, 1))

const SKYLINE_WHEEL: Shape[] = [
  line('M50 48L30 94M50 48L70 94M22 94H78'), s(WHITE, oval(50, 46, 36)), flat(SKY, oval(50, 46, 28)),
  line('M50 10V82M14 46H86M25 21L75 71M75 21L25 71'), s(BLUE, oval(50, 46, 7)),
  s(RED, oval(50, 9, 6) + oval(50, 83, 6)), s(YELLOW, oval(13, 46, 6) + oval(87, 46, 6)), s(PINK, oval(24, 20, 6) + oval(76, 72, 6)), s(GREEN, oval(76, 20, 6) + oval(24, 72, 6)),
]

/** 每個國家的代表物，畫在 100×100 的格子裡，腳踩在 y=95 左右。編號和 src/lib/zones.ts 相同 */
export const LANDMARKS: Record<string, { sky: string; hill: string; art: Shape[][] }> = {
  'Asia/Taipei': {
    sky: '#c4eedc', hill: '#93dcb9',
    art: [
      // 台北 101
      [
        line('M50 18V2'), s(JADE, rect(24, 76, 52, 19, 2)), s(JADE, 'M36 76L32 62H68L64 76z'),
        s('#6fd0bb', repeat(4, (i) => `M${38} ${63 - i * 11}L33 ${52 - i * 11}H67L62 ${63 - i * 11}z`)), s(JADE, 'M43 19L40 12H60L57 19z'),
        flat(WHITE, windows(41, 55, 3, 7, 4, 4) + windows(41, 44, 3, 7, 4, 4) + windows(41, 33, 3, 7, 4, 4) + windows(41, 22, 3, 7, 4, 4)),
        flat(CREAM, windows(30, 82, 5, 9, 5, 7)), s(YELLOW, oval(50, 69, 4)),
      ],
      // 珍珠奶茶
      [
        s(PINK, 'M54 34L62 4H71L63 34z'), s('#d99a62', 'M24 34H76L69 92Q50 98 31 92z'), flat('#f0c795', 'M25 34H75L74 46Q62 52 50 46T26 46z'),
        flat(INK, oval(39, 86, 4.5) + oval(50, 88, 4.5) + oval(61, 86, 4.5) + oval(44, 77, 4.5) + oval(56, 78, 4.5) + oval(35, 76, 4) + oval(65, 77, 4)),
        s(WHITE, 'M20 36Q22 24 34 24H66Q78 24 80 36z'), flat(INK, eye(41, 58) + eye(59, 58)), line('M46 63Q50 67 54 63'), flat(PINK, oval(34, 64, 4, 2.5) + oval(66, 64, 4, 2.5)),
      ],
      // 天燈
      [
        s(ORANGE, 'M24 34Q26 8 50 6Q74 8 76 34L68 78H32z'), flat(YELLOW, 'M40 76Q36 44 42 12Q50 9 58 12Q64 44 60 76z'), s(WOOD, rect(32, 76, 36, 7, 3)),
        s(YELLOW, 'M50 96Q41 91 50 82Q59 91 50 96z'), flat(INK, eye(41, 44) + eye(59, 44)), line('M45 51Q50 57 55 51'), flat(RED, oval(34, 51, 4, 2.5) + oval(66, 51, 4, 2.5)),
      ],
    ],
  },
  'Asia/Tokyo': {
    sky: '#ffd9e5', hill: '#ffb3cb',
    art: [
      // 富士山
      [
        s('#5d8fe0', 'M2 95Q26 76 38 30H62Q74 76 98 95z'), s(WHITE, 'M38 30H62Q65 43 70 54L62 48L56 58L49 49L42 58L36 48L30 54Q35 43 38 30z'),
        flat(INK, eye(41, 72) + eye(59, 72)), line('M45 79Q50 84 55 79'), flat(PINK, oval(33, 79, 4.5, 3) + oval(67, 79, 4.5, 3)),
      ],
      // 鳥居
      [
        s(GREY, rect(17, 88, 17, 7, 2) + rect(66, 88, 17, 7, 2)), s(RED, 'M22 30H32L30 89H21zM68 30H78L79 89H70z'), s(RED, rect(14, 40, 72, 9, 2)), s(YELLOW, rect(44, 27, 12, 19, 2)),
        s(RED, 'M10 20Q50 30 90 20V31H10z'), s(INK, 'M4 10Q50 22 96 10L93 21Q50 29 7 21z'),
      ],
      // 東京鐵塔
      [
        line('M50 20V2'), s(ORANGE, 'M46 18H54L60 52Q66 78 82 95H66Q50 66 34 95H18Q34 78 40 52z'), flat(WHITE, 'M44 32H56L58 42H42zM37 64H63L67 74H33z'),
        s(WHITE, rect(34, 50, 32, 9, 3)), s(WHITE, rect(43, 23, 14, 6, 2)), flat(SKY, windows(38, 53, 5, 5.2, 3, 3)),
      ],
    ],
  },
  'Asia/Seoul': {
    sky: '#dcdcff', hill: '#b9bbf5',
    art: [
      // 景福宮
      [
        s(STONE, rect(6, 84, 88, 11, 2)), s(RED, rect(16, 60, 68, 25)), flat(JADE, rect(16, 60, 68, 5)), flat(CREAM, rect(24, 68, 13, 17) + rect(43, 68, 14, 17) + rect(63, 68, 13, 17)),
        s('#3f6f78', roof(50, 60, 96, 20)), s(RED, rect(30, 34, 40, 11)), flat(JADE, rect(30, 34, 40, 4)), s('#3f6f78', roof(50, 35, 70, 21)),
      ],
      // 首爾塔
      [
        s(GREEN, 'M4 95Q18 70 50 70T96 95z'), line('M50 24V2'), s(WHITE, 'M45 46H55L58 78H42z'), s(RED, rect(46, 12, 8, 15, 2)),
        s(WHITE, 'M30 34H70L64 48H36z'), flat(BLUE, 'M34 37H66L64 42H36z'), s(STONE, rect(36, 26, 28, 9, 3)),
      ],
      // 濟州石頭爺爺
      [
        s(GREY, 'M22 95V62Q22 50 32 48H68Q78 50 78 62V95z'), s(GREY, 'M28 26H72Q76 56 50 57Q24 56 28 26z'), s('#8d95a8', 'M26 28Q28 6 50 6T74 28Q50 35 26 28z'),
        s(WHITE, oval(40, 37, 5) + oval(60, 37, 5)), flat(INK, eye(41, 37) + eye(59, 37)), s('#8d95a8', oval(50, 44, 5, 6)), line('M43 52Q50 55 57 52'), s('#8d95a8', rect(26, 62, 26, 10, 5) + rect(48, 76, 26, 10, 5)),
      ],
    ],
  },
  'Asia/Hong_Kong': {
    sky: '#ffe0c9', hill: '#ffc39a',
    art: [
      // 紅帆船
      [
        line('M50 74V6M28 74V22M74 74V26'), s(RED, 'M50 8Q82 24 76 66H50z'), s(RED, 'M28 24Q48 36 44 66H16Q14 40 28 24z'), line('M50 28H72M50 46H78M20 44H43'),
        s(WOOD, 'M4 70H96L84 92H20z'), flat(YELLOW, rect(18, 77, 66, 4, 2)),
      ],
      // 雙層叮叮車
      [
        s(GREEN, rect(14, 12, 72, 74, 9)), flat(CREAM, rect(14, 43, 72, 9)), s(SKY, rect(22, 21, 56, 18, 3)), line('M41 21V39M59 21V39'), s(SKY, rect(22, 56, 38, 16, 3)), line('M41 56V72'), s(CREAM, rect(66, 56, 13, 28, 2)),
        s(INK, oval(32, 88, 7) + oval(68, 88, 7)), flat(YELLOW, oval(20, 79, 3.5) + oval(60, 79, 3.5)), line('M50 12V3M38 3H62'),
      ],
      // 蛋塔
      [
        s(WOOD, 'M12 52H88L76 90Q50 96 24 90z'), flat(SAND, repeat(5, (i) => `M${22 + i * 13} 56h5l${2 - i} 32h-5z`)), s(SAND, oval(50, 50, 42, 17)), s(YELLOW, oval(50, 49, 33, 12)), flat(WHITE, oval(36, 45, 7, 2.5)),
        flat(INK, eye(42, 51) + eye(58, 51)), line('M47 54Q50 57 53 54'),
      ],
    ],
  },
  'Asia/Shanghai': {
    sky: '#ffe3b8', hill: '#ffcd85',
    art: [
      // 天壇
      [
        s(STONE, rect(6, 87, 88, 8, 3) + rect(14, 79, 72, 9, 3)), s(RED, rect(26, 64, 48, 16)), flat(YELLOW, windows(31, 68, 4, 11, 6, 11)),
        s(BLUE, 'M14 66Q34 60 38 50H62Q66 60 86 66z'), s(BLUE, 'M22 50Q38 44 41 34H59Q62 44 78 50z'), s(BLUE, 'M30 34Q46 28 50 12Q54 28 70 34z'), s(YELLOW, oval(50, 9, 5)),
      ],
      // 熊貓
      [
        s(INK, oval(26, 24, 12) + oval(74, 24, 12)), s(WHITE, 'M22 95Q14 72 34 64H66Q86 72 78 95z'), s(INK, 'M22 78Q28 64 40 70L36 92H24zM78 78Q72 64 60 70L64 92H76z'),
        s(WHITE, oval(50, 44, 36, 30)), flat(INK, oval(35, 44, 8, 10) + oval(65, 44, 8, 10) + oval(50, 54, 5, 3.5)), flat(WHITE, oval(37, 42, 3) + oval(63, 42, 3)), line('M50 57V60Q45 64 42 60M50 60Q55 64 58 60'), flat(PINK, oval(25, 57, 5, 3) + oval(75, 57, 5, 3)),
      ],
      // 長城
      [
        s(GREEN, 'M0 95Q20 60 50 74T100 70V95z'), s(SAND, 'M2 74V66H10V70H18V66H26V70H34V66H42V95H2zM62 66H70V70H78V66H86V70H92V66H98V95H62z'), s(SAND, 'M32 36H40V42H46V36H54V42H60V36H68V95H32z'),
        s(INK, arch(43, 72, 14, 23)), flat(WOOD, rect(38, 52, 7, 9, 2) + rect(55, 52, 7, 9, 2)), line('M50 36V8'), s(RED, 'M50 9L72 16L50 24z'),
      ],
    ],
  },
  'Asia/Singapore': {
    sky: '#c3ecf5', hill: '#8ed7e6',
    art: [
      // 雙子星塔
      [
        line('M30 26V6M70 26V6'), s(STONE, 'M22 40Q24 26 30 20Q36 26 38 40V95H18V60zM78 40Q76 26 70 20Q64 26 62 40V95H82V60z'), s(BLUE, rect(37, 56, 26, 7, 2)), line('M50 63L38 82M50 63L62 82'),
        flat(BLUE, repeat(4, (i) => rect(23, 46 + i * 12, 12, 4, 1) + rect(65, 46 + i * 12, 12, 4, 1))),
      ],
      // 魚尾獅
      [
        s(SKY, 'M10 95Q8 84 20 86Q28 80 38 86H78Q92 84 90 95z'), s(WHITE, 'M42 56Q30 70 44 90H70Q82 72 68 50z'), line('M46 68Q54 74 60 66M48 78Q58 84 66 76'), s(SAND, oval(52, 34, 28, 27)), s(WHITE, oval(46, 36, 20, 19)),
        flat(INK, eye(38, 32) + eye(54, 32)), s(INK, 'M42 38H50L46 42z'), line('M46 42Q42 48 38 44M46 42Q50 48 54 44'), s(SKY, 'M34 46Q12 46 10 78Q18 80 20 74Q22 56 36 54z'),
      ],
      // 金沙
      [
        s(STONE, 'M14 95L20 34H32L34 95zM41 95L43 34H57L59 95zM66 95L68 34H80L86 95z'), flat(BLUE, repeat(4, (i) => rect(20, 44 + i * 12, 10, 5, 1) + rect(45, 44 + i * 12, 10, 5, 1) + rect(70, 44 + i * 12, 10, 5, 1))),
        s(WHITE, 'M2 22Q50 30 98 18Q96 34 84 36H16Q6 34 2 22z'), s(GREEN, oval(26, 20, 7) + oval(42, 21, 6) + oval(72, 18, 7)),
      ],
    ],
  },
  'Asia/Bangkok': {
    sky: '#ffeab0', hill: '#ffd76b',
    art: [
      // 佛塔
      [
        s(STONE, rect(8, 87, 84, 8, 3)), s(GOLD, rect(18, 77, 64, 11, 3)), s(GOLD, 'M26 78Q22 54 42 46H58Q78 54 74 78z'), s(YELLOW, rect(39, 38, 22, 9, 3)), s(GOLD, 'M42 39L50 2L58 39z'),
        flat(ORANGE, rect(22, 81, 56, 3, 1) + 'M30 70Q50 76 70 70V74Q50 80 30 74z'), line('M45 28H55'),
      ],
      // 大象
      [
        s('#9fb4dc', oval(20, 42, 16, 20) + oval(80, 42, 16, 20)), flat(PINK, oval(20, 43, 8, 12) + oval(80, 43, 8, 12)), s('#9fb4dc', 'M24 95V70H76V95H60V86H40V95z'), s('#9fb4dc', 'M24 42Q24 12 50 12T76 42Q76 62 60 64Q59 84 48 86Q38 86 38 78H46Q42 74 41 64Q24 62 24 42z'),
        flat(INK, eye(38, 42) + eye(62, 42)), s(RED, 'M34 16Q50 8 66 16L50 32z'), flat(YELLOW, oval(50, 19, 3.5)), line('M44 72H57M44 79H55'),
      ],
      // 嘟嘟車
      [
        s(YELLOW, 'M12 18H78Q88 18 88 28H8Q6 18 12 18z'), line('M18 28V58M74 28L82 58M50 28V58'), s(BLUE, 'M8 56H42V68H56V56H84Q94 60 93 82H8z'), s(RED, rect(16, 46, 22, 12, 3)), flat(YELLOW, rect(8, 73, 84, 4)),
        s(INK, oval(26, 85, 9) + oval(78, 85, 9)), flat(WHITE, oval(26, 85, 3.5) + oval(78, 85, 3.5)), s(YELLOW, oval(89, 67, 5)),
      ],
    ],
  },
  'Australia/Sydney': {
    sky: '#bfe6ff', hill: '#8accf5',
    art: [
      // 無尾熊
      [
        s(GREY, 'M24 95Q20 68 50 66Q80 68 76 95z'), flat(WHITE, oval(50, 84, 13, 9.5)), s(GREY, oval(20, 30, 17) + oval(80, 30, 17)), flat(PINK, oval(20, 31, 9) + oval(80, 31, 9)), s(GREY, oval(50, 44, 33, 30)),
        flat(INK, eye(36, 42) + eye(64, 42)), s(INK, oval(50, 49, 7, 10)), line('M44 64Q50 68 56 64'), flat(PINK, oval(30, 53, 5, 3) + oval(70, 53, 5, 3)),
      ],
      // 雪梨歌劇院
      [
        s(WHITE, 'M8 78Q8 46 36 34Q44 58 40 78z'), s(WHITE, 'M28 78Q30 30 64 14Q72 50 62 78z'), s(WHITE, 'M54 78Q58 48 84 38Q94 60 84 78z'), line('M36 34Q24 54 22 78M64 14Q46 44 44 78M84 38Q70 56 68 78'), s(SAND, rect(2, 77, 96, 11, 3)), s(BLUE, 'M0 88Q12 82 25 88T50 88T75 88T100 88V96H0z'),
      ],
      // 袋鼠
      [
        s(WOOD, 'M34 80Q14 78 6 94Q26 96 42 90z'), s(WOOD, 'M46 6Q56 8 56 22L48 26zM64 6Q72 12 66 26L58 24z'), s(WOOD, 'M36 94Q24 62 46 48Q44 22 60 20Q80 22 82 38Q80 46 66 48Q80 64 70 84H78Q84 86 82 94z'),
        flat(SAND, oval(56, 72, 11, 15)), s(SAND, 'M44 72Q56 78 68 72Q68 88 56 88Q44 88 44 72z'), flat(INK, eye(62, 33) + oval(80, 37, 3)), flat(PINK, oval(66, 41, 4, 2.5)),
      ],
    ],
  },
  'Europe/London': {
    sky: '#d3e2f7', hill: '#abc7ee',
    art: [
      // 大笨鐘
      [
        line('M50 14V2'), s(SAND, rect(32, 34, 36, 61, 2)), s('#5f7f9d', 'M30 24L44 12H56L70 24z'), s(SAND, rect(28, 23, 44, 32, 3)), s(WHITE, oval(50, 39, 12)), line('M50 39V31M50 39L56 42'),
        flat(WOOD, repeat(3, (i) => rect(37 + i * 10, 62, 5, 26, 2))),
      ],
      // 雙層巴士
      [
        s(RED, rect(6, 16, 88, 68, 10)), s(SKY, rect(14, 24, 72, 17, 3)), line('M32 24V41M50 24V41M68 24V41'), flat(WHITE, rect(6, 46, 88, 5)), s(SKY, rect(14, 55, 50, 15, 3)), line('M31 55V70M48 55V70'), s(SKY, rect(71, 55, 14, 28, 2)),
        s(INK, oval(26, 86, 9) + oval(66, 86, 9)), flat(WHITE, oval(26, 86, 3.5) + oval(66, 86, 3.5)), flat(YELLOW, oval(11, 76, 3.5)),
      ],
      SKYLINE_WHEEL,
    ],
  },
  'Europe/Paris': {
    sky: '#e3dbfb', hill: '#c6b7f3',
    art: [
      // 風車
      [
        s(CREAM, 'M36 42H64L72 95H28z'), s(RED, 'M34 43Q50 16 66 43z'), s(INK, arch(43, 74, 14, 21)), s(WHITE, 'M50 38L58 4L68 8zM50 38L84 46L80 56zM50 38L42 72L32 68zM50 38L16 30L20 20z'), s(YELLOW, oval(50, 38, 5)),
      ],
      // 艾菲爾鐵塔
      [
        line('M50 14V2'), s(WOOD, 'M46 12H54Q56 44 62 60Q68 80 82 95H64Q62 78 50 78T36 95H18Q32 80 38 60Q44 44 46 12z'), flat(SKY, 'M50 30L54 52H46zM43 60H57L60 66H40z'), s(ORANGE, rect(33, 66, 34, 7, 2) + rect(39, 48, 22, 6, 2)),
      ],
      // 比薩斜塔
      [
        s(GREEN, 'M14 95Q50 82 90 95z'), s(WHITE, 'M28 92L42 16L68 21L58 95z'), s(WHITE, 'M46 17L48 6L66 9L64 20z'),
        line('M39 31L66 36M36 46L64 51M34 61L62 66M31 76L60 81'), flat(SAND, repeat(4, (r) => repeat(3, (i) => oval(47.500 - r * 2.7 + i * 6.500, 41 + r * 15 + i * 1.2, 1.9, 3.4)))),
      ],
    ],
  },
  'America/New_York': {
    sky: '#cfe9f2', hill: '#9fd0e0',
    art: [
      // 帝國大廈
      [
        line('M50 14V2'), s(GREY, rect(18, 66, 64, 29, 2)), s(STONE, rect(28, 34, 44, 61, 2)), s(GREY, rect(37, 20, 26, 16, 2)), s(STONE, rect(44, 12, 12, 9, 2)),
        flat(YELLOW, repeat(5, (r) => windows(34, 41 + r * 10, 3, 13, 6, 5))), flat(YELLOW, windows(21, 73, 1, 1, 4, 5) + windows(75, 73, 1, 1, 4, 5)),
      ],
      // 自由女神
      [
        s(STONE, rect(28, 84, 44, 11, 2)), s(JADE, 'M34 85Q32 58 42 50H60Q70 60 66 85z'), s(JADE, 'M58 54L70 22H77L70 62z'), s(GOLD, 'M66 14H82L78 24H70z'), s(ORANGE, 'M74 14Q66 8 74 0Q82 8 74 14z'),
        s(JADE, oval(47, 38, 13, 14)), s(JADE, 'M34 32L26 22L37 25L38 13L46 23L53 12L55 24L66 20L60 32Q47 26 34 32z'), flat(INK, eye(42, 39) + eye(52, 39)), line('M44 45Q47 48 50 45'), s(CREAM, rect(33, 58, 14, 19, 2)),
      ],
      // 黃色計程車
      [
        s(INK, rect(40, 26, 22, 10, 3)), flat(YELLOW, rect(45, 29, 12, 4, 1)), s(YELLOW, 'M22 58L32 38Q34 35 38 35H64Q68 35 71 38L82 56Q94 58 95 68V80H5V66Q6 58 22 58z'), s(SKY, 'M31 56L38 41H49V56zM54 41H64L73 56H54z'),
        flat(INK, repeat(8, (i) => rect(8 + i * 11, 64 + (i % 2) * 5, 6, 5))), s(INK, oval(26, 82, 10) + oval(74, 82, 10)), flat(WHITE, oval(26, 82, 4) + oval(74, 82, 4)),
      ],
    ],
  },
  'America/Los_Angeles': {
    sky: '#ffd8c2', hill: '#ffb58e',
    art: [
      // 棕櫚樹
      [
        s(SAND, 'M10 95Q50 76 90 95z'), s(WOOD, 'M46 34Q58 60 50 90H62Q68 58 54 32z'), s(GREEN, 'M50 34Q26 14 6 36Q26 32 34 40Q20 44 16 60Q34 44 50 38Q66 44 84 62Q82 46 68 40Q78 32 96 38Q78 14 52 32Q60 12 46 2Q42 18 50 34z'), s(ORANGE, oval(46, 40, 5) + oval(57, 41, 5)),
      ],
      // 金門大橋
      [
        line('M2 58Q14 52 26 14M26 14Q50 96 74 14M74 14Q86 52 98 58'), line('M38 44V70M50 56V70M62 44V70'), s(RED, rect(20, 8, 12, 84, 2) + rect(68, 8, 12, 84, 2)), flat('#b93422', rect(23, 20, 6, 9, 1) + rect(23, 40, 6, 9, 1) + rect(71, 20, 6, 9, 1) + rect(71, 40, 6, 9, 1)),
        s(RED, rect(0, 68, 100, 9, 2)), s(BLUE, 'M0 90Q12 83 25 90T50 90T75 90T100 90V97H0z'),
      ],
      // 仙人掌
      [
        s(SAND, 'M12 95Q50 80 88 95z'), s(GREEN, 'M38 92V24Q38 10 50 10T62 24V54H70V40Q70 33 76 33T83 40V58Q83 67 74 67H62V92zM38 74H24Q16 74 16 65V50Q16 43 22 43T29 50V61H38z'),
        flat(INK, eye(45, 36) + eye(56, 36)), line('M47 43Q50 46 53 43'), flat(PINK, oval(42, 43, 3, 2) + oval(59, 43, 3, 2)), s(PINK, oval(44, 9, 5) + oval(54, 8, 5)),
      ],
    ],
  },
}

/** 沒有自己背景的國家共用：飛機、小島、山 */
/** 首頁的地球上，一個國家只放一張：[LANDMARKS 的哪一組, 第幾張] */
const ONE: Record<string, [tz: string, n: number]> = {
  TW: ['Asia/Taipei', 0], JP: ['Asia/Tokyo', 0], KR: ['Asia/Seoul', 0], HK: ['Asia/Hong_Kong', 0], CN: ['Asia/Shanghai', 0], SG: ['Asia/Singapore', 1], MY: ['Asia/Singapore', 0],
  TH: ['Asia/Bangkok', 0], AU: ['Australia/Sydney', 0], GB: ['Europe/London', 0], FR: ['Europe/Paris', 1], NL: ['Europe/Paris', 0], IT: ['Europe/Paris', 2], US: ['America/New_York', 1],
}
export function stickerOf(country: string): Shape[] {
  const [tz, n] = ONE[country] ?? ['', 0]
  return (LANDMARKS[tz] ?? ELSEWHERE).art[n]!
}

export const ELSEWHERE = { sky: '#cdeef0', hill: '#9bdcc9', art: [ART.airport!, ART.island!, ART.mountain!] }
