import { lookup } from 'node:dns'
import { get } from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'

// 分兩份：放在一起時，::ffff:0:0/96 會把所有 IPv4 也擋掉
const inside4 = new BlockList()
const inside6 = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) inside4.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [['::', 96], ['::ffff:0:0', 96], ['64:ff9b::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) inside6.addSubnet(net, bits, 'ipv6')

export const isPublic = (ip: string): boolean => (isIP(ip) === 4 && !inside4.check(ip)) || (isIP(ip) === 6 && !inside6.check(ip, 'ipv6'))

/** 使用者貼的網址：只准一般的 https 網站 */
export function safeUrl(text: string): URL | null {
  try {
    const url = new URL(text.trim())
    const host = url.hostname.replace(/^\[|\]$/g, '')
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && !isIP(host) && host.includes('.') ? url : null
  } catch {
    return null
  }
}

/** 連線時才檢查，查到的位址就是連過去的位址 */
const publicOnly: LookupFunction = (host, options, done) =>
  lookup(host, { ...options, all: true }, (error, found) => {
    if (error || found.length === 0 || !found.every((a) => isPublic(a.address))) return done(error ?? new Error('not public'), '', 4)
    if (options.all) done(null, found as never)
    else done(null, found[0]!.address, found[0]!.family)
  })

const MAX_BYTES = 1_500_000
const TIMEOUT_MS = 10_000

/** 讀網頁的開頭。網址本身是圖片時，html 是 null */
export async function safeGet(url: URL, hops = 4): Promise<{ url: URL; html: string | null }> {
  const res = await new Promise<{ next?: string; html: string | null }>((resolve, reject) => {
    const request = get(url, { lookup: publicOnly, signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'user-agent': 'Mozilla/5.0 (compatible; family-trip)', accept: 'text/html,image/*', 'accept-language': 'zh-TW,zh,ja,en' } }, (r) => {
      const end = (value: { next?: string; html: string | null }) => {
        resolve(value)
        r.destroy()
      }
      const type = r.headers['content-type'] ?? ''
      if (r.statusCode! >= 300 && r.statusCode! < 400 && r.headers.location) return end({ next: r.headers.location, html: null })
      if (r.statusCode !== 200) return reject(new Error(`page ${r.statusCode}`)), r.destroy()
      if (type.startsWith('image/')) return end({ html: null })
      if (!type.includes('html')) return reject(new Error('not a page')), r.destroy()
      const parts: Buffer[] = []
      let size = 0
      // 要找的都在 <head>，網址只有英數字，所以不管是什麼編碼都讀得到
      const all = () => end({ html: Buffer.concat(parts).toString('latin1') })
      r.on('data', (d: Buffer) => {
        parts.push(d)
        size += d.length
        if (size > MAX_BYTES) all()
      })
      r.on('end', all)
      r.on('error', reject)
    })
    request.on('error', reject)
  })
  if (res.next === undefined) return { url, html: res.html }
  const next = safeUrl(new URL(res.next, url).href)
  if (!next || hops === 0) throw new Error('bad redirect')
  return safeGet(next, hops - 1)
}
