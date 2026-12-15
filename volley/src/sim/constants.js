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
