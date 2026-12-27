import type { Member, Snapshot } from './types'

/** 名字查得到的每個人：有去的、沒去的家人、只出現在帳上的 */
export const everyone = (s: Snapshot): Member[] => [...s.members, ...(s.away ?? []), ...(s.others ?? [])]
