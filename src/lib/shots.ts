import { MAX_BYTES, MAX_IMAGES } from './reading'

export const MAX_PHOTOS = 4
/** 一段最高是寬的幾倍。整張長截圖直接縮小，字會看不清楚 */
const TALL = 1.4
const WIDTH = 1200

/** 長截圖切成幾段，前後重疊一點，剛好切在中間的那行字才不會不見 */
export function cuts(width: number, height: number, most: number): { y: number; h: number }[] {
  const n = Math.min(most, Math.max(1, Math.ceil(height / (width * TALL))))
  const step = height / n
  const extra = n > 1 ? Math.round(Math.max(60, step * 0.07)) : 0
  return Array.from({ length: n }, (_, i) => {
    const y = i ? Math.round(i * step) - extra : 0
    return { y, h: (i === n - 1 ? height : Math.round((i + 1) * step)) - y }
  })
}

/** 在手機上縮小、切開，準備送去讀。打不開會丟出錯誤 */
export async function readable(file: File): Promise<string[]> {
  const image = await createImageBitmap(file)
  const each = MAX_BYTES / MAX_IMAGES
  try {
    return cuts(image.width, image.height, MAX_IMAGES / MAX_PHOTOS).map(({ y, h }) => {
      const canvas = document.createElement('canvas')
      const g = canvas.getContext('2d')!
      for (const [size, quality] of [[1, 0.85], [1, 0.6], [0.7, 0.6]] as const) {
        const scale = Math.min(1, WIDTH / image.width, (WIDTH * 2) / h) * size
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(h * scale))
        g.fillStyle = '#fff'
        g.fillRect(0, 0, canvas.width, canvas.height)
        g.imageSmoothingQuality = 'high'
        g.drawImage(image, 0, y, image.width, h, 0, 0, canvas.width, canvas.height)
        const url = canvas.toDataURL('image/jpeg', quality)
        if (url.length <= each) return url
      }
      throw new Error('圖片縮小後仍然太大')
    })
  } finally {
    image.close()
  }
}
