// 比賽模擬的所有數值常數（時間：秒；長度：網高 1.39、角色 1.26；最大的場地 18×9）
// 標「量測」的是從公開遊玩影片逐格反推，標「估計」的是影片量不出來、依教學說明抓的手感值

export const FIXED_DT = 1 / 60;

// ── 球 ──
export const GRAVITY = 7; // 量測：接球、拋球、舉球、發球各自擬合都是 6.95～6.97，沒有空氣阻力
export const BALL_RADIUS = 0.19; // 量測
// 量測（粗略）：打進網身只有一筆清楚的（0.25 倍速），往回彈的很少、往上彈起來、沿著網的方向保留大半
export const NET_BOUNCE = { back: 0.08, up: 0.8, along: 0.66 };
// 量測：擦到網帶上緣三次，球幾乎停住，約 0.65 秒後掉在網子另一邊 0.1～0.4 公尺的地方
export const TAPE_ROLL = { through: 0.04, up: 0.5, along: 0.1 };
export const FLOOR_BOUNCE = 0.65; // 量測（粗略）：得分後球在地上彈，兩次落地隔 1.45 秒

// ── 場地：x 為長邊（網在 x = 0），z 為寬邊，y 朝上 ──
// 量測：人越少場地越小，都是 2:1；網高、角色、腳下的圈不變。寬 5.2（1v1）、6.4（2v2）、7.2（3v3）、9（4v4 與練習場）
const court = (wide) => Object.freeze({ k: wide / 9, len: wide, wid: wide / 2, attack: wide / 3 }); // len、wid 是半長、半寬；k 是跟最大的場地比
export const COURTS = { 1: court(5.2), 2: court(6.4), 3: court(7.2), 4: court(9) };
export const FULL_COURT = COURTS[4];
export const NET_HEIGHT = 1.39; // 量測
export const NET_BOTTOM = 0.8; // 量測
export const TAPE = 0.1; // 網帶厚度：打在這裡會擦過去或彈回來
export const SERVE_ZONE = { x: 6, side: 1.6 }; // 量測：底線後 6 深，左右各比場地寬 1.5～1.8；場地變小時深度不變
export const SERVE_SPOT = { back: 0.4, side: 1.7 }; // 量測：發球的人站在底線後一點、自己這邊偏右（side 是最大場地的值，跟著場地縮）
// 量測：外圍的護罩是八面平的牆，在看板裡面 2；得分後的球撞到會彈回來。斜角那幾面：|x|·nx + |z|·nz = n
export const ARENA = { x: 25.5, z: 13.6, nx: 0.672, nz: 0.74, n: 23.66 };
export const ARENA_BOUNCE = 0.75; // 量測（粗略）：兩次撞牆算出來差很多，取中間

// ── 球員 ──
export const CHAR_SCALE = 0.74; // 模型是真人尺寸，縮到頭頂 1.26（量測）
export const HEAD_TOP = 1.26;
export const PLAYER_GRAVITY = 9.2; // 量測：逐格算腳的高度，上下對稱；滿跳滯空 1.08～1.12 秒、短蓄力 0.94 秒
export const RUN_SPEED = 3.8; // 量測：正式版 2v2 三段錄影 35 次以上，各方向一樣快（早期測試版是 3.3）
export const SPRINT_SPEED = 4.9; // 量測：衝刺起跳後的水平速度；正式版乾淨的只有五段，約 4.1～4.8
export const ACCEL = 36; // 量測：逐格擬合六次起跑，落在 18～67，取中間
export const REACH = 1.0; // 半估計：四次撲救量到 0.54～0.81、發球約 0.6～0.7（沒算水平偏移），只知道不會更小；沒有「差一點沒碰到」的樣本可以定上限
export const DIVE_FALL = 0.12; // 量測：撲出去到身體躺平，三次約 0.08、0.10、0.13 秒
export const DIVE_LIE = 0.3; // 撲出去時身體躺平的高度；從腳往前伸一個身長（量測：正面撲救時球離腳 1.6、1.7）

// 跳躍：按住蓄力、放開起跳
export const JUMP_CHARGE_TIME = 0.74; // 量測
export const JUMP_FULL_TIME = 0.7; // 量測：蓄滿後維持滿格這麼久，接著才發白光
export const JUMP_HEIGHT = [0.8, 1.43]; // 量測：1/3 約 1.0、2/3 約 1.2、滿 1.43
export const BAM_HEIGHT = 1.85; // 量測：量表發白光時放開
export const BAM_WINDOW = 0.2; // 量測：白光持續的時間
export const JUMP_DRAIN = 1.7; // 量測（粗略）：錯過白光後，量表這麼久退到零
export const SPRINT_LATE = 0.375; // 玩家實測：蓄跳超過這麼久才按衝刺就衝不起來
export const BAM_STAMINA = 50; // 量測上限：剩 53 還跳得出來，確切門檻沒看到；跳完清空

// 體力
export const STAMINA_MAX = 100;
export const SPRINT_COST = 33; // 量測：18 次助跑，衝刺 0.6 秒掉兩成
export const STAMINA_REGEN = 14; // 量測（誤差約 ±2），每秒（在地上、沒衝刺；空中不回）
export const GROGGY_REGEN = 10.5; // 量測：累倒時回得比較慢
export const STAMINA_LOW = 40; // 量測：低於這裡體力弧變紅、身體閃紅；累倒的人要回到這裡才起得來
export const SPRINT_RECOVER = 15;
export const DIVE_COST = 50; // 官方公告：魚躍用掉一半體力

// 魚躍與倒地
// 量測：兩支影片共四次撲倒一起擬合（初速 9.9～11.2、衰減 2.8～3.4、0.50～0.57 秒停住、滑 2.6～2.8）；不管球遠近都一樣用力
export const DIVE_SPEED = 10.7, DIVE_DRAG = 3.3;
export const DIVE_TIME = 0.55; // 量測：滑行加起身共約 1.05 秒
export const DOWN_TIME = 0.5;
// 量測：兩次翻滾一起擬合（初速 9.5～10.3、衰減 2.8～3.0、滑約 0.67 秒、2.9～3.1）；和撲倒同樣用力，但邊滾邊站起來，一路滑到站好
export const ROLL_SPEED = 10, ROLL_DRAG = 2.9;
export const ROLL_RANGE = 2.3, ROLL_SIDE = 0.7; // 量測：往身體側邊撲、球又不遠就是翻滾；往正面撲一定是撲倒
export const ROLL_TIME = 0.35, ROLL_UP = 0.3; // 量測：翻滾一圈站起來共約 0.67 秒
export const GROGGY_TIME = STAMINA_LOW / GROGGY_REGEN + 0.05; // 量測：體力不夠還硬撲，約 4 秒起不來
export const CONCUSS_TIME = 1.2; // 量測（一筆）：被撞倒 1.0 秒後開始起身，1.3 秒站穩；撲進網子撞暈用同一個值
export const KNOCK_SLIDE = 2.5, KNOCK_DRAG = 3; // 量測（粗略）：被撞倒的人會往後滑約 0.8 公尺
export const KNOCK_RADIUS = 0.95; // 量測（粗略，兩筆）：撞飛前一格相距約 1.0，另一筆約 1.05～1.2，誤差約 0.15
export const CONCUSS_SPEED = 2; // 估計：撲到網前還有這麼快就會撞暈。量到約 10 會暈、滑到快停不會，中間沒有樣本；跳起來撞網不會暈（量測）
export const DIVE_NET = 0.5; // 量測（一筆）：正面撲進網子時頭先撞到，腳離中線約 0.5
export const BODY_RADIUS = 0.27;

// ── 擊球 ──
export const RECEIVE_APEX = 4.6; // 量測
export const DIVE_APEX = 3.5; // 官方公告：弧線一定比一般接球低
export const SET_POINT = 2.4; // 舉球是「幾秒後到目標上空這個高度」
export const SET_TIME = 1.5; // 量測：輕點 1.5 秒、滿量表 0.37 秒
export const SET_CHARGE_TIME = 0.8; // 量測
export const DUMP_HOLD = 0.15; // 官方公告：空中按住前進這麼久就變二次進攻
export const HIT_CHARGE_TIME = 0.4; // 量測
export const HIT_SPEED = [7, 21]; // 扣球／發球水平速度：輕點 ~ 蓄滿
export const RUN_POWER = 0.16; // 全速助跑加成；滿力＋助跑＋前壓＝28（量測）
export const TOPSPIN_POWER = 1.15; // 量測（粗略）：前壓三球平均 14.6，沒壓的一球 12.7
export const FLOAT_SPEED = [8.5, 13]; // 量測：飄球輕點 ~ 蓄滿
export const FLOAT_WOBBLE = 0.27; // 量測：飄球左右晃的幅度
export const FLOAT_PERIOD = 1.1; // 量測
// 量測：0.25 倍速重錄四球，用球、地上的圈和鏡頭一起擬合。普通彎 4.4；前壓 4.4、5.2、7.2，取平均
export const CURVE = 4.5;
export const CURVE_TIGHT = 5.6;
export const HIT_STOP = 0.23; // 量測：強力擊球時球定格
export const BLOCK_STOP = 0.15; // 量測：球碰到攔網的手定格，攔死與擦手都一樣
export const SLOW_PACE = 0.45, SLOW_SPAN = 0.4; // 量測：強打得分後慢動作約 0.9 秒
export const TOSS_CHARGE_TIME = 0.83; // 量測
export const TOSS_SPEED = [4.2, 7.4]; // 量測上限
export const TOSS_RUN = 3.5; // 量測：蓄滿時往前飛的速度，落地在前面 8 公尺
export const TOSS_UP = 0.14; // 量測：蓄不到這麼多就是直直往上，可以站在原地低手發球
