/** 從整段訊息、網址或代碼裡找出邀請代碼（32 個十六進位字元） */
export const inviteCode = (text: string): string | null => /(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/i.exec(text)?.[0].toLowerCase() ?? null
