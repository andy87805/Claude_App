import { allHolidays } from '@/lib/holidays'

export async function GET(): Promise<Response> {
  return Response.json({ data: await allHolidays() }, { headers: { 'cache-control': 'private, max-age=86400' } })
}
