/** 介面與特效一律用「我方綠、對方粉紅」，跟球衣顏色無關 */
export const HOME = { color: '#95f394', deep: '#3d9a55', ink: '#12331d' };
export const AWAY = { color: '#e965b8', deep: '#8f2f74', ink: '#3a0f2d' };
export const sideOf = (team, home) => (team === home ? HOME : AWAY);
/** 觀戰（兩隊都是電腦）時，左邊那隊算我方 */
export const homeTeam = (m) => m.config.humanTeam ?? 0;
