/** 和資料庫的檢查一樣（0019） */
const ALBUM = /^https:\/\/(photos\.app\.goo\.gl|photos\.google\.com|(www\.|share\.)?icloud\.com|(www\.)?ug\.link)\/[!-~]+$/

/** 綠聯給的連結可能是 http，兩種都打得開，一律存 https */
export const tidyAlbum = (url: string): string => url.trim().replace(/^http:\/\/(?=(www\.)?ug\.link\/)/, 'https://')

/** 共用相簿的連結哪裡不對；沒問題或空的回傳空字串 */
export const albumProblem = (url: string): string => {
  const link = tidyAlbum(url)
  return !link || (ALBUM.test(link) && link.length <= 400) ? '' : '請只貼 Google 相簿、iCloud 或綠聯 NAS 的分享連結。'
}

export const isNas = (url: string): boolean => /^https:\/\/(www\.)?ug\.link\/[!-~]+$/.test(tidyAlbum(url))

/** 綠聯「邀請朋友上傳」的連結哪裡不對（0020） */
export const uploadProblem = (url: string, album: string): string => {
  const link = tidyAlbum(url)
  if (!link) return ''
  if (!isNas(link) || link.length > 400) return '上傳照片請貼綠聯「邀請朋友上傳」的連結，ug.link 開頭。'
  return link === tidyAlbum(album) ? '兩個連結一樣。上傳照片要用「邀請朋友上傳」做出來的另一條連結。' : ''
}
