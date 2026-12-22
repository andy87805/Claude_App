// 物件圖層：0 為一般；其餘決定哪些攝影機看得到
/** 影子替身，只有燈光的攝影機看得到 */
export const SHADOW_LAYER = 1;
/** 只在主畫面出現、不進地板倒影（描邊、觀眾），省一半繪圖量 */
export const DETAIL_LAYER = 2;
