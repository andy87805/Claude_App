// 比賽模擬的所有數值常數（時間：秒；長度：場地單位，球場 18×9）
// 標「量測」的是從公開遊玩影片逐格反推，標「估計」的是影片量不出來、依教學說明抓的手感值

export const FIXED_DT = 1 / 60;

// ── 球 ──
export const GRAVITY = 7; // 量測：接球、拋球、舉球、發球各自擬合都是 6.95～6.97，沒有空氣阻力
export const BALL_RADIUS = 0.19; // 量測
export const NET_BOUNCE = 0.18; // 估計：撞到網身後水平速度保留比例
export const FLOOR_BOUNCE = 0.65; // 量測（粗略）：得分後球在地上彈，兩次落地隔 1.45 秒

// ── 場地：x 為長邊（網在 x = 0），z 為寬邊，y 朝上 ──
export const COURT_HALF_LEN = 9;
export const COURT_HALF_WID = 4.5;
export const NET_HEIGHT = 1.39; // 量測
export const NET_BOTTOM = 0.8; // 量測
export const TAPE = 0.1; // 網帶厚度：打在這裡會擦過去或彈回來
export const ATTACK_LINE = 3;
export const SERVE_ZONE = 3.2; // 底線後可以發球的深度
export const SERVE_SPOT = { back: 0.4, side: 1.7 }; // 量測：發球的人站在底線後一點、自己這邊偏右
export const ARENA_RADIUS = 19; // 估計：外圍的護罩，得分後的球撞到會彈回來

// ── 球員 ──
export const CHAR_SCALE = 0.74; // 模型是真人尺寸，縮到頭頂 1.26（量測）
export const HEAD_TOP = 1.26;
export const PLAYER_GRAVITY = 9.2; // 量測：逐格算腳的高度，上下對稱；滿跳滯空 1.08～1.12 秒、短蓄力 0.94 秒
export const RUN_SPEED = 3.3; // 量測
export const SPRINT_SPEED = 4.9; // 量測：衝刺起跳後的水平速度
export const ACCEL = 36; // 量測：逐格擬合六次起跑，落在 18～67，取中間
export const REACH = 1.0; // 球心離身體多近碰得到

// 跳躍：按住蓄力、放開起跳
export const JUMP_CHARGE_TIME = 0.74; // 量測
export const JUMP_FULL_TIME = 0.7; // 量測：蓄滿後維持滿格這麼久，接著才發白光
export const JUMP_HEIGHT = [0.8, 1.43]; // 量測：1/3 約 1.0、2/3 約 1.2、滿 1.43
export const BAM_HEIGHT = 1.85; // 量測：量表發白光時放開
export const BAM_WINDOW = 0.2; // 量測：白光持續的時間
export const BAM_STAMINA = 60; // 估計：體力要有這麼多才跳得出來，跳完清空

// 體力
export const STAMINA_MAX = 100;
export const SPRINT_COST = 9; // 估計，每秒
export const STAMINA_REGEN = 14; // 量測（誤差約 ±2），每秒（在地上、沒衝刺；空中不回）
export const GROGGY_REGEN = 10.5; // 量測：累倒時回得比較慢
export const STAMINA_LOW = 40; // 量測：低於這裡體力弧變紅、身體閃紅；累倒的人要回到這裡才起得來
export const SPRINT_RECOVER = 15;
export const DIVE_COST = 50; // 官方公告：魚躍用掉一半體力

// 魚躍與倒地
export const DIVE_SPEED = [2.4, 6.2]; // 依球的遠近
export const DIVE_TIME = 0.42; // 量測：滑行加起身共約 1.05 秒
export const DOWN_TIME = 0.62;
export const ROLL_RANGE = 1.5; // 估計：球就在身邊時改成翻滾
export const ROLL_TIME = 0.35, ROLL_UP = 0.25; // 量測：翻滾一圈站起來共 0.6 秒
export const GROGGY_TIME = STAMINA_LOW / GROGGY_REGEN + 0.05; // 量測：體力不夠還硬撲，約 4 秒起不來
export const CONCUSS_TIME = 1.6; // 估計：高速撞網、被隊友撞倒
export const KNOCK_RADIUS = 0.55;
export const CONCUSS_SPEED = 3; // 往網的速度超過這個值就會撞暈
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
export const TOPSPIN_POWER = 1.15;
export const SLOW_POWER = 0.45;
export const FLOAT_SPEED = 8.5; // 量測
export const FLOAT_WOBBLE = 0.35; // 估計：飄球左右晃的幅度
export const FLOAT_PERIOD = 1.3; // 估計
export const CURVE = 15; // 量測：A／D 彎球的側向加速度
export const CURVE_TIGHT = 21; // 估計：同時前壓
export const HIT_STOP = 0.23; // 量測：強力擊球時球定格
export const SLOW_PACE = 0.45, SLOW_SPAN = 0.4; // 量測：強打得分後慢動作約 0.9 秒
export const TOSS_CHARGE_TIME = 0.83; // 量測
export const TOSS_SPEED = [4.2, 7.4]; // 量測上限
export const TOSS_REACH = 4.2; // 拋球最遠的水平距離
