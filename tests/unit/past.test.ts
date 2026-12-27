import { expect, test } from 'vitest'
import { splitTrips } from '@/lib/home'

const trip = (id: string, startDate: string, endDate: string) => ({ id, name: id, startDate, endDate })

test('最後一天還在首頁，隔天才算去過；去過的由新到舊', () => {
  const trips = [trip('前年', '2025-05-01', '2025-05-03'), trip('剛結束', '2027-02-02', '2027-02-11'), trip('最後一天', '2027-02-02', '2027-02-12'), trip('以後', '2027-05-01', '2027-05-02')]
  const { coming, past } = splitTrips(trips, '2027-02-12')
  expect(coming.map((t) => t.id)).toEqual(['最後一天', '以後'])
  expect(past.map((t) => t.id)).toEqual(['剛結束', '前年'])
})
