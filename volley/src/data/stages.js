/** 可以選的場地。id 會存在設定裡 */
export const STAGES = [
  { id: 'arena', name: '全國競技場' },
  { id: 'gym', name: '校園體育館・紅' },
  { id: 'gymBlue', name: '校園體育館・藍' },
  { id: 'gymGreen', name: '校園體育館・綠' },
  { id: 'gymGold', name: '校園體育館・黃' },
  { id: 'park', name: '公園' },
  { id: 'beach', name: '沙灘' },
  { id: 'sky', name: '天空' },
  { id: 'moon', name: '月球' },
  { id: 'void', name: '虛空・白' },
  { id: 'night', name: '虛空・藍' },
];
export const validStage = (id) => (STAGES.some((s) => s.id === id) ? id : STAGES[0].id);
