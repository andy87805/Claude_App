import { expect, test, vi } from 'vitest'
import worker from '../../naming-worker/worker.js'

const ISSUER = 'https://oidc.test/team'
const SUBJECT = 'owner:team:project:app:environment:production'
const AUDIENCE = 'https://vercel.test/team'
const TITLE = '小朋友學校運動會與家長座談'
const b64 = (o: unknown) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url')
const newPair = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as Promise<CryptoKeyPair>
const now = Math.floor(Date.now() / 1000)
const good = { iss: ISSUER, sub: SUBJECT, aud: AUDIENCE, nbf: now - 10, exp: now + 600 }

const ours = await newPair()
const theirs = await newPair()
const jwk = { ...(await crypto.subtle.exportKey('jwk', ours.publicKey)), kid: 'k1' }
vi.stubGlobal('fetch', async (url: string) => {
  expect(url).toBe(`${ISSUER}/.well-known/jwks`)
  return Response.json({ keys: [jwk] })
})
const sign = async (claims: object, { pair = ours, head = { alg: 'RS256', kid: 'k1' } as object } = {}) => {
  const text = `${b64(head)}.${b64(claims)}`
  return `${text}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, Buffer.from(text))).toString('base64url')}`
}
const run = vi.fn(async (..._: any[]): Promise<any> => ({ choices: [{ message: { content: '{"medium":"學校運動會","short":"運動會"}' } }] }))
const env = { AI: { run }, ISSUER, SUBJECT, AUDIENCE }
const send = async (token: string, body: unknown = { title: TITLE }, method = 'POST') =>
  worker.fetch(new Request('https://naming.test', { method, headers: { authorization: `Bearer ${token}` }, ...(method === 'POST' && { body: JSON.stringify(body) }) }), env)
beforeEach(() => { run.mockClear() })

test('正式網站來的，回傳 AI 的答案；只送名稱給 AI', async () => {
  const res = await send(await sign(good), { title: TITLE, note: '秘密備註' })
  expect(res.status).toBe(200)
  expect(await res.text()).toBe('{"medium":"學校運動會","short":"運動會"}')
  const [model, input] = run.mock.calls[0]
  expect(model).toBe('@cf/google/gemma-4-26b-a4b-it')
  expect(input.messages.at(-1)).toEqual({ role: 'user', content: TITLE })
  expect(JSON.stringify(input)).not.toContain('秘密備註')
})
test('別人不能用', async () => {
  const [h, c, s] = (await sign(good)).split('.')
  const bad = {
    沒有: '', 亂打: 'a.b.c', 少一段: `${h}.${c}`,
    過期: await sign({ ...good, exp: now - 60 }), 沒有期限: await sign({ ...good, exp: undefined }), 還沒生效: await sign({ ...good, nbf: now + 600 }),
    別的專案: await sign({ ...good, sub: 'owner:team:project:other:environment:production' }), 預覽版: await sign({ ...good, sub: 'owner:team:project:app:environment:preview' }),
    別的團隊: await sign({ ...good, iss: 'https://oidc.test/other' }), 別的用途: await sign({ ...good, aud: 'https://x.test' }),
    別人簽的: await sign(good, { pair: theirs }), 沒簽: `${b64({ alg: 'none', kid: 'k1' })}.${c}.`, 別的演算法: await sign(good, { head: { alg: 'HS256', kid: 'k1' } }),
    不認得的鑰匙: await sign(good, { head: { alg: 'RS256', kid: 'k2' } }), 改過內容: `${h}.${b64({ ...good, exp: now + 9999 })}.${s}`,
  }
  for (const [why, token] of Object.entries(bad)) expect((await send(token)).status, why).toBe(401)
  expect(run).not.toHaveBeenCalled()
})
test('名稱不對就不問 AI', async () => {
  const token = await sign(good)
  for (const body of [{}, { title: '' }, { title: 1 }, { title: '長'.repeat(101) }, null, []]) expect((await send(token, body)).status).toBe(400)
  expect((await send(token, null, 'GET')).status).toBe(405)
  expect(run).not.toHaveBeenCalled()
})
test('AI 出錯時回 503，記錄裡沒有行程名稱', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const token = await sign(good)
  run.mockRejectedValueOnce(new Error(`4006: 額度用完 ${TITLE}`))
  expect((await send(token)).status).toBe(503)
  run.mockResolvedValueOnce({})
  expect((await send(token)).status).toBe(503)
  expect(JSON.stringify(log.mock.calls)).not.toContain(TITLE)
  log.mockRestore()
})

describe('選分類', () => {
  const choices = ['工作', '生活', '家事', '其他']
  test('只能從給的分類裡選', async () => {
    run.mockResolvedValueOnce({ choices: [{ message: { content: '{"category":"家事"}' } }] })
    const res = await send(await sign(good), { title: '整理陽台', choices, note: '秘密備註' })
    expect(await res.text()).toBe('{"category":"家事"}')
    const [, input] = run.mock.calls[0]
    expect(input.response_format.json_schema.schema.properties.category.enum).toEqual(choices)
    expect(input.messages.at(-1).content).toBe('分類清單：工作、生活、家事、其他\n行程名稱：整理陽台')
    expect(JSON.stringify(input)).not.toContain('秘密備註')
  })
  test('清單不對就不問 AI', async () => {
    const token = await sign(good)
    for (const bad of [[], '工作', [1], [''], ['長'.repeat(9)], Array(41).fill('工作'), null]) expect((await send(token, { title: '整理陽台', choices: bad })).status).toBe(400)
    expect(run).not.toHaveBeenCalled()
  })
})
