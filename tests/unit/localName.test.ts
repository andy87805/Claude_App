import { POST } from '@/app/api/local-name/route'
import { parseNames } from '@/lib/localName'

test('讀出當地名稱：最多兩個，不要重複、太長或怪的', () => {
  expect(parseNames('```json\n{"names":[" 남산타워 ","N Seoul Tower","南山塔"]}\n```', '南山塔')).toEqual(['남산타워', 'N Seoul Tower'])
  expect(parseNames('{"names":["南山塔","A","A",7,"","' + 'x'.repeat(90) + '"]}', '南山塔')).toEqual(['A'])
  for (const bad of ['', '不知道', '{"names":"x"}', '[]', 'null']) expect(parseNames(bad, 'x')).toEqual([])
})

describe('/api/local-name', () => {
  const trip = { trip: { place: '韓國', country: 'KR', tz: 'Asia/Seoul' }, family: true, stops: [{ name: '別人的行程' }] }
  const ask = async (name: unknown) => (await POST(new Request('https://x', { method: 'POST', headers: { authorization: 'Bearer me' }, body: JSON.stringify({ tripId: 't', name }) }))).json()
  const servers = (snapshot: Response, ai: () => Response = () => Response.json({ choices: [{ message: { content: '{"names":["남산타워"]}' } }] })) => {
    const calls: { url: string; init: RequestInit }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => (calls.push({ url: String(url), init }), String(url).includes('cloudflare') ? ai() : snapshot)))
    return calls
  }
  beforeEach(() => {
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'acc')
    vi.stubEnv('CLOUDFLARE_AI_TOKEN', 'secret')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  test('只送地點名稱和國家，不送行程', async () => {
    const calls = servers(Response.json(trip))
    expect(await ask('南山塔')).toEqual({ names: ['남산타워'] })
    const sent = String(calls[1]!.init.body)
    expect(sent).toContain('南山塔')
    expect(sent).toContain('韓國')
    expect(sent).not.toContain('別人的行程')
    expect(JSON.stringify(calls[0]!.init)).not.toContain('secret')
  })

  test('客人、外人、沒開通、額度用完、名稱不對：都當作沒有翻譯，不會壞掉', async () => {
    for (const no of [Response.json({}, { status: 400 }), Response.json({ ...trip, family: false })]) {
      const calls = servers(no)
      expect(await ask('南山塔')).toEqual({ names: [] })
      expect(calls).toHaveLength(1)
    }
    for (const bad of ['', 7, null, 'x'.repeat(81)]) {
      const calls = servers(Response.json(trip))
      expect(await ask(bad)).toEqual({ names: [] })
      expect(calls.some((c) => c.url.includes('cloudflare'))).toBe(false)
    }
    servers(Response.json(trip), () => new Response('3036', { status: 429 }))
    expect(await ask('南山塔')).toEqual({ names: [] })
    vi.stubEnv('CLOUDFLARE_AI_TOKEN', '')
    servers(Response.json(trip))
    expect(await ask('南山塔')).toEqual({ names: [] })
  })
})
