/** 可以選的時區；名稱是大家熟悉的地方 */
export const ZONES = [
  ['Asia/Taipei', '台灣'], ['Asia/Tokyo', '日本'], ['Asia/Seoul', '韓國'], ['Asia/Hong_Kong', '香港、澳門'],
  ['Asia/Shanghai', '中國'], ['Asia/Singapore', '新加坡、馬來西亞'], ['Asia/Bangkok', '泰國、越南'],
  ['Australia/Sydney', '澳洲東岸'], ['Europe/London', '英國'], ['Europe/Paris', '西歐'],
  ['America/New_York', '美國東岸'], ['America/Los_Angeles', '美國西岸'],
] as const

export const zoneName = (tz: string): string => ZONES.find(([z]) => z === tz)?.[1] ?? tz
