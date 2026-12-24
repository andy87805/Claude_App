import { call, listen, newTrip, newUser } from './helpers'

/** 即時服務在第一個人連線時才開始監聽資料庫，剛醒來的瞬間會漏通知；測試前先等它準備好 */
export default async function warmup() {
  const user = await newUser()
  const { tripId, people } = await newTrip(user)
  const phone = await listen(user, tripId)
  for (let i = 0; i < 40 && phone.got.length === 0; i++) {
    await call(user, 'save_person', { p_person: people['甲'], p_name: '甲', p_avatar: null })
    await new Promise((r) => setTimeout(r, 250))
  }
  await phone.close()
  if (phone.got.length === 0) throw new Error('即時服務沒有回應')
}
