// Web Push 的加密（RFC 8291）和簽章（RFC 8292）。只用標準的 WebCrypto，不需要套件

/** public 給手機訂閱用；private 只留在資料庫和這支程式 */
export type Keys = { public: string; private: JsonWebKey }
export type Item = { endpoint: string; p256dh: string; auth: string; ttl: number; message: unknown }

/** 簽章裡要留一個找得到人的網址 */
const CONTACT = 'https://happy-family-trip.vercel.app'
const TOKEN_LIFE_S = 12 * 3600
const RECORD_SIZE = 4096

export const b64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
export const fromB64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const utf8 = (text: string) => new TextEncoder().encode(text)

function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    all.set(p, at)
    at += p.length
  }
  return all
}

export async function newKeys(): Promise<Keys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  return { public: b64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), private: await crypto.subtle.exportKey('jwk', pair.privateKey) }
}

/** Authorization 標頭，證明通知是這個 APP 送的 */
export async function vapid(endpoint: string, keys: Keys, nowS: number): Promise<string> {
  const text = [{ typ: 'JWT', alg: 'ES256' }, { aud: new URL(endpoint).origin, exp: nowS + TOKEN_LIFE_S, sub: CONTACT }].map((x) => b64(utf8(JSON.stringify(x)))).join('.')
  const { kty, crv, x, y, d } = keys.private
  const key = await crypto.subtle.importKey('jwk', { kty, crv, x, y, d } as JsonWebKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(text))
  return `vapid t=${text}.${b64(new Uint8Array(signature))}, k=${keys.public}`
}

type Once = { salt: Uint8Array<ArrayBuffer>; privateKey: CryptoKey; publicKey: Uint8Array }
async function once(): Promise<Once> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  return { salt: crypto.getRandomValues(new Uint8Array(16)), privateKey: pair.privateKey, publicKey: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)) }
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, secret: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

/** 只有那支手機解得開，推播服務也看不到內容。use 只有測試會指定 */
export async function encrypt(text: string, p256dh: string, auth: string, use?: Once): Promise<Uint8Array<ArrayBuffer>> {
  const { salt, privateKey, publicKey } = use ?? (await once())
  const phone = fromB64(p256dh)
  const theirs = await crypto.subtle.importKey('raw', phone, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, privateKey, 256))
  const secret = await hkdf(fromB64(auth), shared, join(utf8('WebPush: info\0'), phone, publicKey), 32)
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, secret, join(utf8('Content-Encoding: aes128gcm\0')), 16), 'AES-GCM', false, ['encrypt'])
  const iv = await hkdf(salt, secret, join(utf8('Content-Encoding: nonce\0')), 12)
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(utf8(text), new Uint8Array([2])))
  const size = new Uint8Array(4)
  new DataView(size.buffer).setUint32(0, RECORD_SIZE)
  return join(salt, size, new Uint8Array([publicKey.length]), publicKey, new Uint8Array(sealed))
}

const RETRY_MS = 2000
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** gone：手機已經取消通知或移除 APP */
export async function deliver(item: Item, keys: Keys, send: (url: string, init: RequestInit) => Promise<Response> = fetch, wait = pause): Promise<'sent' | 'gone' | 'failed'> {
  const body = await encrypt(JSON.stringify(item.message), item.p256dh, item.auth)
  for (let tries = 0; ; tries++) {
    const status = await send(item.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapid(item.endpoint, keys, Math.floor(Date.now() / 1000)),
        'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(item.ttl), Urgency: 'high',
      },
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    }).then((r) => r.status, () => 599)
    if (status >= 200 && status < 300) return 'sent'
    if (status === 404 || status === 410) return 'gone'
    if (tries > 0 || (status < 500 && status !== 429)) return 'failed'
    await wait(RETRY_MS)
  }
}
