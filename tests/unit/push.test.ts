import { b64, deliver, encrypt, fromB64, newKeys, vapid } from '../../supabase/functions/push/push'

/** 手機那一端的解密，照 RFC 8291 */
async function decrypt(body: Uint8Array, keys: CryptoKeyPair, auth: Uint8Array) {
  const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number) =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']), length * 8))
  const text = (s: string) => new TextEncoder().encode(s)
  const join = (...a: Uint8Array[]) => new Uint8Array(a.flatMap((x) => [...x]))
  const [salt, theirs, cipher] = [body.slice(0, 16), body.slice(21, 86), body.slice(86)]
  const pub = await crypto.subtle.importKey('raw', theirs as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, keys.privateKey, 256))
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))
  const ikm = await hkdf(auth, shared, join(text('WebPush: info\0'), mine, theirs), 32)
  const key = await crypto.subtle.importKey('raw', (await hkdf(salt, ikm, text('Content-Encoding: aes128gcm\0'), 16)) as BufferSource, 'AES-GCM', false, ['decrypt'])
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: (await hkdf(salt, ikm, text('Content-Encoding: nonce\0'), 12)) as BufferSource }, key, cipher as BufferSource))
  expect(plain.at(-1)).toBe(2)
  return new TextDecoder().decode(plain.slice(0, -1))
}

async function phone() {
  const keys = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const auth = crypto.getRandomValues(new Uint8Array(16))
  return { keys, auth, p256dh: b64(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))), authText: b64(auth) }
}

test('加密的格式跟 RFC 8291 的範例一模一樣', async () => {
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'
  const raw = fromB64(pub)
  const jwk = { kty: 'EC', crv: 'P-256', x: b64(raw.slice(1, 33)), y: b64(raw.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }
  const privateKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])
  const body = await encrypt('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg',
    { salt: fromB64('DGv6ra1nlYgDCS1FRnbzlw'), privateKey, publicKey: raw })
  expect(b64(body)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
})

test('簽章驗得過，寫明是給哪個推播服務、什麼時候過期', async () => {
  const keys = await newKeys()
  const header = await vapid('https://web.push.apple.com/abc', keys, 1_800_000_000)
  const [, token, k] = /^vapid t=(.+), k=(.+)$/.exec(header)!
  expect(k).toBe(keys.public)
  const [head, claims, signature] = token!.split('.')
  expect(JSON.parse(new TextDecoder().decode(fromB64(claims!)))).toEqual({ aud: 'https://web.push.apple.com', exp: 1_800_043_200, sub: 'https://happy-family-trip.vercel.app' })
  const pub = await crypto.subtle.importKey('raw', fromB64(k!) as BufferSource, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, fromB64(signature!) as BufferSource, new TextEncoder().encode(`${head}.${claims}`))).toBe(true)
})

describe('送出', () => {
  const start = async (answers: (number | 'down')[]) => {
    const p = await phone()
    const item = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: p.p256dh, auth: p.authText, ttl: 1800, message: { title: '媽媽改了行程', body: '第 2 天' } }
    const sent: { url: string; init: RequestInit }[] = []
    const send = async (url: string, init: RequestInit) => {
      sent.push({ url, init })
      const answer = answers[sent.length - 1]!
      if (answer === 'down') throw new TypeError('down')
      return new Response(null, { status: answer })
    }
    return { p, sent, result: await deliver(item, await newKeys(), send, async () => {}) }
  }

  test('手機解得開，內容完整', async () => {
    const { p, sent, result } = await start([201])
    expect(result).toBe('sent')
    expect(sent[0]!.init.headers).toMatchObject({ TTL: '1800', 'Content-Encoding': 'aes128gcm' })
    expect(JSON.parse(await decrypt(sent[0]!.init.body as Uint8Array, p.keys, p.auth))).toEqual({ title: '媽媽改了行程', body: '第 2 天' })
  })

  test('手機已經取消的要刪掉；暫時壞掉的再試一次', async () => {
    expect((await start([410])).result).toBe('gone')
    expect((await start([404])).result).toBe('gone')
    expect((await start([503, 201])).result).toBe('sent')
    expect((await start(['down', 'down'])).result).toBe('failed')
    const refused = await start([400])
    expect([refused.result, refused.sent.length]).toEqual(['failed', 1])
  })
})
