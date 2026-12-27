import type { Page } from '@playwright/test'
import { expect, expectNoSideScroll, inviteLink, joinAs, makeTrip, settled, test, visit } from './helpers'

const tile = (p: Page) => p.getByRole('region', { name: '記帳分帳' })
const book = (p: Page) => p.getByRole('dialog', { name: '帳目' })
/** 攔截匯率服務。1 日圓 = 0.2 元 */
async function rates(p: Page, answer: 'ok' | 'down' = 'ok') {
  const asked: string[] = []
  await p.context().route(/open\.er-api\.com/, (r) => {
    asked.push(r.request().url())
    return answer === 'down' ? r.abort() : r.fulfill({ json: { result: 'success', rates: { TWD: 1, JPY: 5, USD: 0.03 } }, headers: { 'access-control-allow-origin': '*' } })
  })
  return asked
}
async function japan(p: Page, more: Parameters<typeof makeTrip>[1] = {}) {
  const made = await makeTrip(p, { whole: true, ...more })
  await p.getByRole('button', { name: '旅程設定' }).click()
  await p.getByLabel('去哪裡').selectOption('Asia/Tokyo')
  await p.getByRole('button', { name: '儲存' }).click()
  await expect(p.getByText('旅程改好了')).toBeVisible()
  await p.getByRole('button', { name: '收起設定' }).click()
  return made
}
async function add(p: Page, name: string, amount: string, change: (form: ReturnType<Page['getByRole']>) => Promise<unknown> = async () => {}) {
  await tile(p).getByRole('button', { name: '記一筆' }).click()
  const form = p.getByRole('dialog', { name: '記一筆' })
  await form.getByLabel('金額').fill(amount)
  await form.getByLabel('買了什麼').fill(name)
  await change(form)
  await form.getByRole('button', { name: '存起來' }).click()
  await expect(form).toBeHidden()
}

test('匯率自動帶入；記完馬上算好誰給誰，家人同步看到，還了就清掉', async ({ phone }) => {
  const [a, b] = [await phone({ width: 360 }), await phone()]
  const asked = await rates(a)
  await rates(b)
  const { family } = await japan(a)
  await expect(tile(a)).toContainText('誰先付了什麼')
  await expect(tile(a).getByRole('button', { name: '看帳目' })).toBeDisabled()
  await add(a, '居酒屋晚餐', '9000', async (form) => {
    await expect(form.getByText('匯率 1 日圓 = 0.2 元')).toBeVisible()
    await expect(form.getByText('約 1,800 元')).toBeVisible()
    await expect(form.getByText('每人 600 元')).toBeVisible()
    await expectNoSideScroll(a)
  })
  await expect(tile(a)).toContainText('大家花了1,800元')
  await expect(tile(a)).toContainText('別人要給你1,200元')

  await joinAs(b, family, '乙', true)
  await expect(tile(b)).toContainText('你要給別人600元')
  await add(b, '網卡', '300', async (form) => {
    await form.getByText('台幣', { exact: true }).click()
    await expect(form.getByText(/匯率/)).toHaveCount(0)
    await form.getByRole('group', { name: '分給誰' }).getByLabel('甲').uncheck()
    await form.getByRole('group', { name: '分給誰' }).getByLabel('丙').uncheck()
    await expect(form.getByText('每人 300 元')).toBeVisible()
  })
  await tile(a).getByRole('button', { name: '看帳目' }).click()
  await expect(book(a)).toContainText('這樣還，2 次就清')
  await expect(book(a).getByRole('listitem', { name: '居酒屋晚餐' })).toContainText('¥9,000約 1,800 元大家平分')
  await expect(book(a).getByRole('listitem', { name: '網卡' })).toContainText('乙先付300 元只算')
  await expect(book(a)).toContainText('合計2,100 元')
  await expectNoSideScroll(a)
  await book(a).getByRole('button', { name: '乙還給甲了' }).click()
  await a.getByRole('dialog', { name: '乙給甲 600 元了？' }).getByRole('button', { name: '還了' }).click()
  await expect(book(a)).toContainText('這樣還，1 次就清')
  await expect(book(a)).toContainText('合計2,100 元') // 還錢不算花費
  await expect(tile(b)).toContainText('你的部分都清了')
  // 按錯了可以刪掉
  await book(a).getByRole('listitem', { name: '還錢' }).getByRole('button').click()
  await a.getByRole('dialog', { name: '刪掉這筆還錢？' }).getByRole('button', { name: '刪掉' }).click()
  await expect(book(a)).toContainText('這樣還，2 次就清')
  expect(asked).toHaveLength(1)
})

test('可以自己改匯率；改過的帳照當時的匯率；修改和刪除', async ({ phone }) => {
  const a = await phone()
  await rates(a)
  await japan(a)
  await add(a, '門票', '1000', async (form) => {
    await form.getByRole('button', { name: '改匯率' }).click()
    await form.getByLabel('1 日圓 等於幾元台幣').fill('0.21')
    await expect(form.getByText('約 210 元')).toBeVisible()
  })
  await tile(a).getByRole('button', { name: '看帳目' }).click()
  await book(a).getByRole('listitem', { name: '門票' }).getByRole('button').click()
  const form = a.getByRole('dialog', { name: '修改這一筆' })
  await expect(form.getByText('匯率 1 日圓 = 0.21 元')).toBeVisible()
  await form.getByLabel('金額').fill('2000')
  await form.getByLabel('哪一天').selectOption({ index: 2 })
  await form.getByRole('button', { name: '存起來' }).click()
  await expect(book(a).getByRole('listitem', { name: '門票' })).toContainText('2/11，甲先付¥2,000約 420 元')
  await book(a).getByRole('listitem', { name: '門票' }).getByRole('button').click()
  await form.getByRole('button', { name: '刪除這一筆' }).click()
  await a.getByRole('dialog', { name: '刪除「門票」？' }).getByRole('button', { name: '刪除' }).click()
  await expect(book(a)).toContainText('都清了')
})

test('匯率查不到、也沒查過：請人自己填，不會記成 0 元', async ({ phone }) => {
  const a = await phone()
  await rates(a, 'down')
  await japan(a)
  await tile(a).getByRole('button', { name: '記一筆' }).click()
  const form = a.getByRole('dialog', { name: '記一筆' })
  await form.getByLabel('金額').fill('1000')
  await form.getByLabel('買了什麼').fill('門票')
  await expect(form.getByRole('button', { name: '存起來' })).toBeDisabled()
  await form.getByLabel('1 日圓 等於幾元台幣').fill('0.2')
  await form.getByRole('button', { name: '存起來' }).click()
  await expect(tile(a)).toContainText('大家花了200元')
})

test('沒有網路也能記，用上次的匯率；連上後家人就看得到', async ({ phone }) => {
  const [a, b] = [await phone(), await phone()]
  await rates(a)
  const { family } = await japan(a)
  await add(a, '早餐', '500')
  await joinAs(b, family, '乙', true)
  await a.context().setOffline(true)
  await add(a, '午餐', '1000')
  await tile(a).getByRole('button', { name: '看帳目' }).click()
  await expect(book(a).getByRole('listitem', { name: '午餐' })).toContainText('等著送出')
  await expect(book(a)).toContainText('合計300 元')
  await a.context().setOffline(false)
  await expect(tile(b)).toContainText('2 筆')
  await expect(book(a).getByText('等著送出')).toHaveCount(0)
})

test('客人能記、能看，只能改自己記的；台灣的旅程只有台幣；電腦上也不會破版', async ({ phone }) => {
  const [a, g] = [await phone({ width: 1280, height: 900 }), await phone({ width: 360 })]
  await makeTrip(a, { whole: true })
  const link = await inviteLink(a)
  await add(a, '很長的名稱'.repeat(8), '123456789.5', async (form) => expect(form.getByText('日圓')).toHaveCount(0))
  await expectNoSideScroll(a)
  await visit(g, link, '客人')
  await g.getByRole('button', { name: '整趟' }).click()
  await add(g, '飲料', '100')
  await tile(g).getByRole('button', { name: '看帳目' }).click()
  await settled(g)
  await expect(book(g).getByRole('listitem', { name: '飲料' }).getByRole('button')).toBeVisible()
  await expect(book(g).getByRole('listitem', { name: /很長的名稱/ }).getByRole('button')).toHaveCount(0)
  await expectNoSideScroll(g)
  await tile(a).getByRole('button', { name: '看帳目' }).click()
  await expectNoSideScroll(a)
})
