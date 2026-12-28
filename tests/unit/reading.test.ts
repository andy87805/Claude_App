import { POST } from '@/app/api/read/route'
import { already, dateHint, parseReading, type ReadItem, rules } from '@/lib/reading'
import type { Day, Snapshot } from '@/lib/types'

const FLIGHT = { no: 'ci 108', from: '桃園', to: '成田', date: '2027-02-02', depart: '08:50', arrive: '13:00', code: 'ABC123', note: '第一航廈' }
const STAY = { name: '上野東誠飯店', local_name: '上野ホテル', check_in: '2027-02-02', check_out: '2027-02-05', check_in_time: '15:00', check_out_time: '11:00', meals: 'breakfast', paid: true, site: 'Booking.com', note: '訂單 123' }
const answer = (o: object) => parseReading(JSON.stringify(o))

test('讀出航班和住宿；住幾晚自己算', () => {
  expect(answer({ flights: [FLIGHT], stays: [STAY] })).toEqual([
    { kind: 'flight', no: 'CI 108', from: '桃園', to: '成田', date: '2027-02-02', start: 530, end: 780, code: 'ABC123', note: '第一航廈' },
    { kind: 'stay', name: '上野東誠飯店', alt: '上野ホテル', date: '2027-02-02', nights: 3, start: 900, end: 660, meals: 'breakfast', paid: true, site: 'Booking.com', note: '訂單 123' },
  ])
})

test('航班編號整理成一樣的寫法', () => {
  const no = (v: string) => (answer({ flights: [{ ...FLIGHT, no: v }] })![0] as { no: string }).no
  expect(['華航 CI 100', 'CI100', 'ci-0100', 'CI 100 (V)'].map(no)).toEqual(Array(4).fill('CI 100'))
  expect(['7C1101', '3K 721', '長榮198', '華航'].map(no)).toEqual(['7C 1101', '3K 721', '長榮198', '華航'])
})

test('AI 前後多說話、包在程式碼框裡也讀得到；完全不是資料就當作失敗', () => {
  expect(parseReading('好的，結果如下：\n```json\n' + JSON.stringify({ flights: [FLIGHT], stays: [] }) + '\n```\n希望有幫助')).toHaveLength(1)
  expect(answer({ flights: [], stays: [] })).toEqual([])
  expect(answer({ flights: null })).toEqual([])
  for (const bad of ['', '我看不懂', '{"flights": [', '[]', 'null']) expect(parseReading(bad), bad).toBeNull()
})

test('看不懂的欄位留空，不讓怪東西進表單', () => {
  const [flight, stay] = answer({
    flights: [{ no: 7, from: '桃'.repeat(50), to: null, date: '2027-02-30', depart: '25:00', arrive: '下午', code: { a: 1 }, note: 'x'.repeat(900) }],
    stays: [{ name: ' 飯店 ', check_in: '2027/2/2', check_out: '2027-02-05', meals: 'lunch', paid: 'yes', check_in_time: '9:05' }],
  })!
  expect(flight).toEqual({ kind: 'flight', no: '7', from: '桃'.repeat(12), to: '', date: null, start: null, end: null, code: '', note: 'x'.repeat(500) })
  expect(stay).toEqual({ kind: 'stay', name: '飯店', alt: '', date: null, nights: null, start: 545, end: null, meals: null, paid: null, site: '', note: '' })
  // 當地名稱跟名稱一樣就不用重複寫
  expect(answer({ stays: [{ name: '湯宿', local_name: '湯宿' }] })![0]).toMatchObject({ alt: '' })
  // 退房在入住之前、住太久：不可信
  expect(answer({ stays: [{ ...STAY, check_out: '2027-02-01' }] })![0]).toMatchObject({ nights: null })
  expect(answer({ stays: [{ ...STAY, check_out: '2028-02-01' }] })![0]).toMatchObject({ nights: null })
  // 沒有編號也沒有時間的不是航班，只是說要去哪裡
  expect(answer({ flights: [{ from: '桃園', to: '東京', date: '2027-02-02' }] })).toEqual([])
  expect(answer({ flights: [{ from: '桃園', to: '東京', depart: '08:50' }] })).toHaveLength(1)
  // 沒有名稱的、重複的不要；太多只留前 12 筆
  expect(answer({ flights: [{ note: '?' }, 'x', null, FLIGHT, FLIGHT], stays: [{ name: '' }] })).toHaveLength(1)
  expect(answer({ stays: Array.from({ length: 30 }, (_, i) => ({ ...STAY, name: `飯店 ${i}` })) })).toHaveLength(12)
})

const PLAN = { name: '淺草寺', type: 'place', date: '2027-02-03', when: '早餐', start: null, end: null, note: '求籤' }

test('讀出行程、交通和票券；沒寫時間就空著，只記早上或下午', () => {
  expect(answer({ plans: [PLAN, { ...PLAN, name: '新幹線 東京到京都', type: 'ride', start: '09:03', end: '11:15' }, { ...PLAN, name: '晴空塔門票', type: 'ticket', date: null, when: '集合後' }] })).toEqual([
    { kind: 'place', name: '淺草寺', date: '2027-02-03', part: '早上', start: null, end: null, note: '求籤' },
    { kind: 'ride', name: '新幹線 東京到京都', date: '2027-02-03', part: '', start: 543, end: 675, note: '求籤' },
    { kind: 'ticket', name: '晴空塔門票', date: null, part: '', start: null, end: null, note: '求籤' },
  ])
  const part = (when: string) => (answer({ plans: [{ ...PLAN, when }] })![0] as { part: string }).part
  expect(['上午', 'lunch', '午後', 'Dinner', '晚上', '中午'].map(part)).toEqual(['早上', '中午', '下午', '晚上', '晚上', '中午'])
  // 機場不是景點
  expect(answer({ plans: [{ name: '小松機場' }, { name: '関西国際空港' }, { name: '機場快線 成田機場', type: 'ride' }] })).toHaveLength(1)
  // 看不懂的種類當作一般行程；沒名稱的不要；很多天的行程表也放得下
  expect(answer({ plans: [{ name: ' 逛街 ', type: '?' }, { type: 'place' }] })).toEqual([{ kind: 'place', name: '逛街', date: null, part: '', start: null, end: null, note: '' }])
  expect(answer({ plans: Array.from({ length: 90 }, (_, i) => ({ ...PLAN, name: `景點 ${i}` })), stays: [STAY] })).toHaveLength(61)
})

test('告訴 AI 第幾天是幾月幾號、星期幾', () => {
  expect(rules('2027-02-27', '2027-03-01')).toContain('第1天 2027-02-27（六）、第2天 2027-02-28（日）、第3天 2027-03-01（一）')
})

describe('/api/read', () => {
  const trip = { trip: { startDate: '2027-02-02', endDate: '2027-02-12' }, family: true }
  const ask = async (body: object) => (await POST(new Request('https://x/api/read', { method: 'POST', headers: { authorization: 'Bearer me' }, body: JSON.stringify({ tripId: 't', ...body }) }))).json()
  /** 第一次是資料庫，第二次是 AI */
  const servers = (snapshot: Response, ai: () => Response = () => Response.json({ choices: [{ message: { content: JSON.stringify({ flights: [FLIGHT] }) } }] })) => {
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
  const photo = 'data:image/jpeg;base64,AAAA'

  test('家人才能用；客人和外人不會送到 AI', async () => {
    for (const no of [Response.json({}, { status: 400 }), Response.json({ ...trip, family: false })]) {
      const calls = servers(no)
      expect(await ask({ text: 'CI108' })).toEqual({ ok: false, why: 'denied' })
      expect(calls).toHaveLength(1)
    }
  })

  test('文字和照片一起送，附上旅程日期；金鑰只給 Cloudflare', async () => {
    const calls = servers(Response.json(trip))
    expect(await ask({ text: 'CI108 桃園成田', images: [photo] })).toMatchObject({ ok: true, items: [{ no: 'CI 108' }] })
    expect(JSON.stringify(calls[0]!.init)).not.toContain('secret')
    const sent = String(calls[1]!.init.body)
    expect(calls[1]!.url).toContain('/accounts/acc/')
    for (const part of ['CI108 桃園成田', photo, '2027-02-02', '2027-02-12']) expect(sent).toContain(part)
  })

  test('沒有內容、不是照片、太大都不送', async () => {
    for (const bad of [{}, { text: '  ' }, { images: ['https://evil.example/x.jpg'] }, { images: ['data:image/svg+xml;base64,AAAA'] }, { images: Array(17).fill(photo) }, { images: [`${photo}${'A'.repeat(4_200_000)}`] }]) {
      const calls = servers(Response.json(trip))
      expect(await ask(bad), JSON.stringify(bad).slice(0, 60)).toEqual({ ok: false, why: 'bad' })
      expect(calls.some((c) => c.url.includes('cloudflare'))).toBe(false)
    }
  })

  test('AI 卡住沒回應，自動再問一次；兩次都不行才說讀不到', async () => {
    let tries = 0
    const good = Response.json({ choices: [{ message: { content: JSON.stringify({ flights: [FLIGHT] }) } }] })
    servers(Response.json(trip), () => {
      if (++tries === 1) throw new DOMException('timeout', 'TimeoutError')
      return good
    })
    expect(await ask({ text: 'x' })).toMatchObject({ ok: true, items: [{ no: 'CI 108' }] })
    tries = 0
    servers(Response.json(trip), () => {
      tries++
      throw new DOMException('timeout', 'TimeoutError')
    })
    expect(await ask({ text: 'x' })).toEqual({ ok: false, why: 'failed' })
    expect(tries).toBe(2)
  })

  test('額度用完、AI 壞掉、還沒開通分開說', async () => {
    servers(Response.json(trip), () => Response.json({ errors: [{ code: 3036, message: 'You have used up your daily free allocation of 10,000 neurons' }] }, { status: 429 }))
    expect(await ask({ text: 'x' })).toEqual({ ok: false, why: 'quota' })
    servers(Response.json(trip), () => Response.json({ errors: [] }, { status: 500 }))
    expect(await ask({ text: 'x' })).toEqual({ ok: false, why: 'failed' })
    servers(Response.json(trip), () => Response.json({ choices: [{ message: { content: '看不懂' } }] }))
    expect(await ask({ text: 'x' })).toEqual({ ok: false, why: 'failed' })
    vi.stubEnv('CLOUDFLARE_AI_TOKEN', '')
    expect(await ask({ text: 'x' })).toEqual({ ok: false, why: 'off' })
  })
})

test('日期不在旅程裡要說明；行程裡已經有的標出來', () => {
  const [flight, stay] = answer({ flights: [FLIGHT], stays: [STAY] }) as [ReadItem, ReadItem]
  const days = [{ id: 'd1', date: '2027-02-02' }] as Day[]
  expect(dateHint(days, flight)).toBe('')
  expect(dateHint([], flight)).toContain('2027/2/2')
  expect(dateHint(days, { ...flight, date: null })).toContain('沒看到日期')
  const view = (...stops: object[]) => ({ days, stops }) as unknown as Snapshot
  const fly = (more: object, flight: object = {}) => ({ dayId: 'd1', name: 'x', fixedMin: 530, stayMin: 250, flight: { no: 'CI108', from: '桃園', to: '成田', ...flight }, ...more })
  const sleep = (name: string, stay: object = {}, more: object = {}) => ({ dayId: 'd1', name, fixedMin: null, stay: { nights: 3, alt: '', ...stay }, ...more })
  expect(already(view(), flight)).toBeNull()
  expect(already(view(fly({})), flight)).toBe('same')
  expect(already(view(fly({ fixedMin: null, stayMin: 0 })), flight)).toBe('same')
  expect(already(view(fly({ fixedMin: 600 })), flight)).toBe('differs')
  expect(already(view(fly({ deleted: true })), flight)).toBeNull()
  expect(already(view(fly({ dayId: 'd2' })), flight)).toBeNull()
  // 同一班飛機、不同航空公司的編號；同航線不同班就是新的
  expect(already(view(fly({}, { no: 'JL 5042' })), flight)).toBe('same')
  expect(already(view(fly({ fixedMin: 900 }, { no: 'CI 104' })), flight)).toBeNull()
  // 飯店的中文名、當地名、多寫幾個字都認得；同一天另一間就是新的
  expect(already(view(sleep('上野東誠飯店')), stay)).toBe('same')
  expect(already(view(sleep('上野 東誠飯店（本館）')), stay)).toBe('same')
  expect(already(view(sleep('Ueno', { alt: '上野ホテル' })), stay)).toBe('same')
  expect(already(view(sleep('上野東誠飯店', { nights: 2 })), stay)).toBe('differs')
  expect(already(view(sleep('淺草飯店')), stay)).toBeNull()
  expect(already(view(sleep('飯店')), stay)).toBeNull()
  // 行程：同一天、名稱差一點也認得；沒寫哪一天的就看每一天和想去清單
  const [plan, someday] = answer({ plans: [{ ...PLAN, date: '2027-02-02', start: '10:00' }, { ...PLAN, date: null }] }) as [ReadItem, ReadItem]
  const visit = (name: string, more: object = {}) => ({ dayId: 'd1', name, fixedMin: null, ...more })
  expect(already(view(visit('去淺草寺拜拜')), plan)).toBe('same')
  expect(already(view(visit('淺草寺', { fixedMin: 540 })), plan)).toBe('differs')
  expect(already(view(visit('淺草寺', { dayId: 'd2' })), plan)).toBeNull()
  expect(already(view(visit('淺草寺', { dayId: 'd2' })), someday)).toBe('same')
  expect(already({ ...view(), wishes: [{ id: 'w', name: '淺草寺', stopId: null, likes: [] }] } as unknown as Snapshot, someday)).toBe('same')
  expect(already(view(visit('淺草')), plan)).toBeNull()
})
