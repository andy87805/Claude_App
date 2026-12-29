/** 和資料庫的檢查一樣（0018） */
const ALBUM = /^https:\/\/(photos\.app\.goo\.gl|photos\.google\.com|(www\.|share\.)?icloud\.com)\/[!-~]+$/

/** 共用相簿的連結哪裡不對；沒問題或空的回傳空字串 */
export const albumProblem = (url: string): string =>
  !url.trim() || (ALBUM.test(url.trim()) && url.trim().length <= 400) ? '' : '請貼 Google 相簿或 iCloud 相簿的分享連結，https 開頭。'
