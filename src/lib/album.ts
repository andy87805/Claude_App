/** 和資料庫的檢查一樣（0019） */
const ALBUM = /^https:\/\/(photos\.app\.goo\.gl|photos\.google\.com|(www\.|share\.)?icloud\.com|(www\.)?ug\.link)\/[!-~]+$/

/** 綠聯給的連結可能是 http，兩種都打得開，一律存 https */
export const tidyAlbum = (url: string): string => url.trim().replace(/^http:\/\/(?=(www\.)?ug\.link\/)/, 'https://')

/** 共用相簿的連結哪裡不對；沒問題或空的回傳空字串 */
export const albumProblem = (url: string): string => {
  const link = tidyAlbum(url)
  return !link || (ALBUM.test(link) && link.length <= 400) ? '' : '請只貼 Google 相簿、iCloud 或綠聯 NAS 的分享連結。'
}
