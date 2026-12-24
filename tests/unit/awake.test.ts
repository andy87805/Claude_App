import { afterEach, expect, test, vi } from 'vitest'
import { GET } from '@/app/api/awake/route'

afterEach(() => vi.unstubAllGlobals())
const answer = async (reply: () => Promise<Response>) => {
  vi.stubGlobal('fetch', vi.fn(reply))
  const res = await GET()
  return [res.status, await res.text()]
}

test('資料庫有回應就回 204，連不上或出錯就回 502', async () => {
  expect(await answer(async () => new Response(null, { status: 204 }))).toEqual([204, ''])
  expect(await answer(async () => new Response('{"message":"x"}', { status: 500 }))).toEqual([502, ''])
  expect(await answer(async () => { throw new TypeError('fetch failed') })).toEqual([502, ''])
})
