/** 與資料庫的上限相同 */
const MAX_LENGTH = 120_000
const ATTEMPTS: [size: number, type: string, quality?: number][] = [
  [192, 'image/png'],
  [192, 'image/webp', 0.9],
  [144, 'image/png'],
  [192, 'image/jpeg', 0.85],
  [128, 'image/jpeg', 0.7],
]

/** 把照片裁成正方形並縮小。優先用 PNG 保留透明背景，太大才換格式 */
export async function shrinkAvatar(file: File): Promise<string> {
  const image = await createImageBitmap(file)
  const side = Math.min(image.width, image.height)
  const x = (image.width - side) / 2
  const y = (image.height - side) * 0.15 // 直式照片的臉通常在上半部

  const render = (size: number, type: string, quality?: number) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const g = canvas.getContext('2d')!
    if (type === 'image/jpeg') {
      g.fillStyle = '#fff'
      g.fillRect(0, 0, size, size)
    }
    g.imageSmoothingQuality = 'high'
    g.drawImage(image, x, y, side, side, 0, 0, size, size)
    return canvas.toDataURL(type, quality) // 不支援的格式會自動變成 PNG
  }

  try {
    for (const [size, type, quality] of ATTEMPTS) {
      const url = render(size, type, quality)
      if (url.length <= MAX_LENGTH) return url
    }
    throw new Error('圖片縮小後仍然太大')
  } finally {
    image.close()
  }
}
