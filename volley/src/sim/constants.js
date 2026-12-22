// 比賽模擬的所有數值常數（單位：公尺、秒）

// 時間與物理
export const FIXED_DT = 1 / 60;
export const GRAVITY = 9.81;
export const BALL_RADIUS = 0.105;
export const AIR_DRAG = 0.05; // 每秒速度衰減比例
export const NET_BOUNCE = 0.3; // 撞網後水平速度保留比例

// 場地：x 為長邊（網在 x = 0），z 為寬邊，y 朝上
export const COURT_HALF_LEN = 9;
export const COURT_HALF_WID = 4.5;
export const NET_HEIGHT = 2.24; // 女子網高
export const ATTACK_LINE = 3;

// 觸球與擊球
export const REACH = 1.1; // 水平觸球距離
export const SET_HEIGHT = 1.6; // 站著時球高於此＝舉球
export const HEAD_TOP = 1.7; // 站立時頭頂高度
export const ARM_REACH_UP = 1.0; // 頭頂以上手搆得到的高度
export const RECEIVE_APEX = 4.5;
export const SET_APEX = 4.0;
export const SPIKE_SPEED = [16, 26]; // 依時機評價內插
export const SERVE_SPEED = [11, 20];
export const JUMP_SERVE_SWEET = 0.85; // 跳發的甜蜜點（蓄力值）
export const JUMP_SERVE_WINDOW = 0.3; // 離甜蜜點多遠就完全失準
export const JUMP_SERVE_ERROR = [0.5, 4.5]; // 落點誤差：抓準 ~ 完全失準
export const HIT_ERROR = { receive: 2.5, set: 1.5, spike: 2.0, serve: 2.0 }; // 評價 0 時的最大落點誤差

// 球員移動
export const RUN_SPEED = 4.5;
export const SPRINT_SPEED = 7.0;
export const ACCEL = 30;
export const STAMINA_MAX = 100;
export const SPRINT_COST = 22; // 每秒
export const STAMINA_REGEN = 12; // 每秒（沒衝刺且在地上）
export const JUMP_SPEED = 4.2;
export const SPRINT_RECOVER = 20; // 體力用光後，要回到這個值才能再衝刺
export const DIVE_COST = 30;
export const DIVE_SPEED = 6.5;
export const DIVE_TIME = 0.45;
export const DOWN_TIME = 0.9;
export const KNOCK_RADIUS = 0.75; // 魚躍時撞到隊友的距離
