const decode = (s: string) => s.replace(/&amp;|&#0*38;|&#x26;/gi, '&').replace(/&#0*39;|&apos;/gi, "'").replace(/&quot;/gi, '"')

/** 網頁給人分享時用的代表照片（og:image、twitter:image），一律換成 https */
export function pageImages(html: string, base: string): string[] {
  const found = [...html.matchAll(/<meta\b[^>]*>/gi)].flatMap(([tag]) => {
    const get = (name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(1).find((v) => v !== undefined)
    const what = (get('property') ?? get('name') ?? '').toLowerCase()
    if (!['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'].includes(what)) return []
    try {
      const url = new URL(decode(get('content') ?? '').trim(), base)
      if (!get('content') || !/^https?:$/.test(url.protocol)) return []
      url.protocol = 'https:'
      return url.href.length <= 1000 && !/["<>\s]/.test(url.href) ? [url.href] : []
    } catch {
      return []
    }
  })
  return [...new Set(found)].slice(0, 6)
}
