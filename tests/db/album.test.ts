import { randomUUID } from 'node:crypto'
import type { Snapshot } from '@/lib/types'
import { call, join, newTrip, newUser } from './helpers'
import { quote, sql } from './sql'

test('共用相簿：每個人都看得到、能拿掉；別的網址不收；備份救得回來', async () => {
  const [a, guest] = await Promise.all([newUser(), newUser()])
  const { tripId, inviteCode } = await newTrip(a, ['乙'])
  await join(guest, inviteCode, { name: '客人' })
  const send = (patch: object) => call(a, 'apply_op', { p_trip: tripId, p_id: randomUUID(), p_op: { t: 'trip.update', patch } })
  const album = async (who = a) => (await call<Snapshot>(who, 'get_trip', { p_trip: tripId })).trip.album
  expect(await album()).toBe('')
  const nas = 'https://ug.link/my-nas/photo/share/?id=0a1b'
  await send({ album: nas })
  expect(await album()).toBe(nas)
  const url = 'https://photos.app.goo.gl/AbC123'
  await send({ album: ` ${url} ` })
  expect(await album(guest)).toBe(url)
  for (const bad of ['https://evil.com/x', 'http://ug.link/x', 'https://ug.link.evil.com/x', 'http://photos.app.goo.gl/x', 'javascript:alert(1)', `${url} x`, `https://photos.google.com/${'x'.repeat(401)}`]) await expect(send({ album: bad }), bad).rejects.toThrow('invalid_input')
  sql('select private.daily()')
  await send({ album: '' })
  expect(await album()).toBe('')
  await send({ album: '', name: '改名' })
  sql(`select private.restore_backup((now() at time zone 'Asia/Taipei')::date, ${quote(tripId)})`)
  expect(await album()).toBe(url)
})

test('手機行事曆拿掉了，資料庫裡不留東西', () => {
  expect(sql(`select count(*) from pg_proc where proname like 'calendar%'`)).toBe('0')
  expect(sql(`select count(*) from pg_class where relname like 'calendar%'`)).toBe('0')
})
