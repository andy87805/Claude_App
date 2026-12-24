// 隊伍與球員資料（除了 5 號 D.Mon，其餘都是原創）
export const TEAM_STYLE = [
  {
    name: '朝霧', full: '朝霧高校', roman: 'ASAGIRI', jersey: '#1f8f63', dark: '#0f5a3e', trim: '#ffffff', accent: '#ffd25e',
    shorts: '#12281f', socks: '#ffffff', shoe: '#ffffff', sole: '#2fbf87', pad: '#17332a', number: '#ffffff', crest: 'mist',
  },
  {
    name: '紫電', full: '紫電學園', roman: 'SHIDEN', jersey: '#6a3bbd', dark: '#3a1d73', trim: '#ffc93c', accent: '#ffc93c',
    shorts: '#1d1433', socks: '#2a1b4d', shoe: '#231a38', sole: '#ffc93c', pad: '#2a1b4d', number: '#ffc93c', crest: 'bolt',
  },
];

// hair 對應 player.glb 裡的髮型（穿自己衣服的人自備頭髮，見 characters.js）；hero 對應 hero_<id>.glb 精細模型（選填）；height 為相對身高
export const ROSTER = [
  [
    { number: 7, name: '森澤 葵衣', role: '主攻', roman: 'MORISAWA', hair: 'side', hero: 'aoi', hairColor: '#5b3a2a', hairTip: '#a8693f', eye: '#3f9c6a', skin: '#ffdcc6', height: 1.03, note: '出手乾脆，越關鍵的球越冷靜' },
    { number: 4, name: '白峰 澪音', role: '舉球', roman: 'SHIRAMINE', hair: 'bob', hairColor: '#8fa6c4', hairTip: '#d5e2f2', eye: '#4f7fc9', skin: '#ffe6d8', height: 1.0, note: '總是看得到全場的節拍器' },
    { number: 12, name: '橘內 小晴', role: '自由', roman: 'KITSUNAI', hair: 'twin', hairColor: '#e0a24a', hairTip: '#ffd98a', eye: '#c9722b', skin: '#ffdcc2', height: 0.96, note: '沒有她撲不到的球' },
    { number: 21, name: '汐暮 澪音', role: '主攻', roman: 'SHIOGURE', hair: 'wave', hero: 'mione', hairColor: '#f9ac94', hairTip: '#b0aede', eye: '#418f9b', skin: '#fddccb', height: 1.02, note: '燈塔的見習守燈人，特別來助陣' },
    { number: 5, name: 'D.Mon', role: '攔中', roman: 'D.MON', hair: 'dmon', hero: 'dmon', hairColor: '#4a2a9c', hairTip: '#2a1746', eye: '#4a5fa8', skin: '#f0c4ac', height: 1.04, note: '把機甲停在場外，徒手也守得住網' },
  ],
  [
    { number: 3, name: '黑部 玲緒', role: '攔中', roman: 'KUROBE', hair: 'pony', hairColor: '#2d2740', hairTip: '#6b4fa0', eye: '#8a5fd6', skin: '#fbd6c0', height: 1.08, note: '網前的一道高牆' },
    { number: 8, name: '緋山 朱里', role: '舉球', roman: 'HIYAMA', hair: 'wolf', hairColor: '#a8323e', hairTip: '#ea6f63', eye: '#d9a02a', skin: '#ffd9c4', height: 1.02, note: '喜歡用假動作騙人' },
    { number: 15, name: '早川 紬希', role: '主攻', roman: 'HAYAKAWA', hair: 'bun', hairColor: '#24586b', hairTip: '#58b3bd', eye: '#2fa5b5', skin: '#f6cdb2', height: 1.05, note: '一記斜線球走天下' },
  ],
];

// 主審：沒有背號、隊徽的素色球衣
export const REFEREE = {
  style: { plain: true, jersey: '#dfeaf5', dark: '#b9cde2', trim: '#24406e', accent: '#24406e', shorts: '#1c2740', socks: '#1c2740', shoe: '#f4f4f4', sole: '#8a94a6', pad: '#ffdcc6', number: '#24406e', crest: 'mist' },
  info: { number: 1, name: '主審', roman: '', hair: 'bob', hairColor: '#2e2a33', hairTip: '#5a5364', eye: '#5b6472', skin: '#ffdcc6', height: 1.02 },
};

/** 由模擬裡的球員（隊伍＋背號）找出球員資料 */
export const playerInfo = (p) => ROSTER[p.team].find((r) => r.number === p.number);
