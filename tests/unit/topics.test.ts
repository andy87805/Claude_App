import { DEFAULT, type Category } from '@/lib/prefs'
import { hear, parseSpeech } from '@/lib/speech'
import { choicesFor } from '@/lib/topics'

const now = { date: '2027-01-06', time: '10:00' }
const cat = (id: string, name: string): Category => ({ id, name, color: 'red' })
/** [名稱, 用了哪一類, 新建哪一類] */
const say = (text: string, more: Category[] = [], categories = [...DEFAULT.categories, ...more]) => {
  const h = hear(text, now, now.date, { ...DEFAULT, categories }, true)!
  return [h.event.title, h.fresh ? null : categories.find((c) => c.id === h.event.category)!.name, h.fresh?.name ?? null]
}

describe('照說的內容選分類', () => {
  test.each([
    ['明天下午三點客戶會議', '客戶會議', '工作'],
    ['後天晚上七點瑜珈課', '瑜珈課', '運動'],
    ['週末大掃除', '大掃除', '生活'],
    ['下週五驗車', '驗車', '生活'],
    ['明天去買牛奶', '買牛奶', '生活'],
    ['明天剪頭髮', '剪頭髮', '生活'],
    ['明天打電話', '打電話', '其他'],
  ])('%s：已經有適合的', (text, title, category) => expect(say(text)).toEqual([title, category, null]))

  test.each([
    ['明天帶狗狗打預防針', '帶狗狗打預防針', '寵物'],
    ['15號繳信用卡', '繳信用卡', '財務'],
    ['每週六早上十點日文課', '日文課', '學習'],
    ['明天看牙醫', '看牙醫', '健康'],
    ['明天早上八點吃藥', '吃藥', '健康'],
    ['明天和朋友見面', '和朋友見面', '聚會'],
    ['下個月五號去日本自由行', '去日本自由行', '旅遊'],
    ['週五看電影', '看電影', '娛樂'],
    ['明天中午十二點吃午餐', '吃午餐', '飲食'],
    ['明天和客戶吃飯', '和客戶吃飯', '飲食'],
    ['明天晚上七點和朋友吃火鍋', '和朋友吃火鍋', '飲食'],
    ['週六公司聚餐', '公司聚餐', '聚會'],
  ])('%s：沒有適合的就建', (text, title, fresh) => expect(say(text)).toEqual([title, null, fresh]))

  test('有專屬的分類就先用，名稱不一樣也認得', () => {
    expect(say('明天看牙醫', [cat('a1', '健康')])).toEqual(['看牙醫', '健康', null])
    expect(say('明天帶貓咪洗澡', [cat('a1', '毛小孩')])).toEqual(['帶貓咪洗澡', '毛小孩', null])
    expect(say('明天買菜', [cat('a1', '購物')])).toEqual(['買菜', '購物', null])
    expect(say('明天接小孩', [cat('a1', '毛小孩')])).toEqual(['接小孩', '生活', null])
    expect(say('明天繳電費', [cat('money', '家用')])).toEqual(['繳電費', '家用', null])
  })
  test('吃飯的事：有類似的就用，不能建新的才放生活', () => {
    expect(say('明天中午吃午餐', [cat('a1', '美食')])).toEqual(['吃午餐', '美食', null])
    expect(parseSpeech('明天中午吃午餐', now)).toMatchObject({ title: '吃午餐', category: 'life' })
    expect(hear('明天中午吃午餐', now, now.date, DEFAULT, false)).toMatchObject({ event: { category: 'life' }, fresh: null })
  })
  test('寧可用已經有的，不多建', () => expect(say('中秋採買', [cat('a1', '購物')])).toEqual(['中秋採買', '購物', null]))
  test('刪掉「生活」之後，日常的事也會建專屬的', () => expect(say('明天大掃除', [], [cat('work', '工作'), cat('other', '其他')])).toEqual(['大掃除', null, '家事']))
  test('新的分類用還沒用過的顏色', () => {
    const colors = DEFAULT.categories.map((c) => c.color)
    for (const t of ['帶狗散步', '繳電費', '看牙醫', '吃午餐', '日文課']) expect(colors).not.toContain(hear(t, now, now.date, DEFAULT, true)!.fresh!.color)
  })
})

describe('自己說分類', () => {
  test.each([
    ['明天下午三點看牙醫放到健康分類', '看牙醫', '健康'],
    ['明天下午三點看牙醫，分類是健康', '看牙醫', '健康'],
    ['放到樂團分類，明天晚上八點練團', '練團', '樂團'],
  ])('%s', (text, title, fresh) => expect(say(text)).toEqual([title, null, fresh]))
  test('已經有的就用', () => {
    expect(say('明天看電影放到工作分類')).toEqual(['看電影', '工作', null])
    for (const t of ['分類工作', '分類加到工作', '分類放到工作', '分類設成工作', '分類到工作', '放到工作', '加到工作']) expect(say(`明天看電影${t}`), t).toEqual(['看電影', '工作', null])
    expect(say('明天把牛奶放到冰箱')[0]).toBe('牛奶放到冰箱')
  })
  test('名稱裡本來就有「分類」', () => {
    expect(say('明天資料分類整理')[0]).toBe('資料分類整理')
    expect(say('明天垃圾分類')[0]).toBe('垃圾分類')
  })
  test('在網頁打字不會建分類，沒有那一類就留在名稱裡', () => {
    expect(parseSpeech('明天練團放到樂團分類', now)).toMatchObject({ title: '練團放到樂團分類' })
    expect(parseSpeech('明天繳電費', now)).toMatchObject({ title: '繳電費', category: 'life' })
  })
})

describe('名稱只留重點', () => {
  test.each([
    ['我明天下午三點要去看牙醫', '看牙醫'],
    ['嗯明天下午三點我想跟小明吃飯', '跟小明吃飯'],
    ['幫我記得明天早上九點要交報告謝謝', '交報告'],
    ['明天下午三點看牙醫記得提醒我', '看牙醫'],
    ['我們下週六要去台南玩', '去台南玩'],
    ['明天要求加薪', '要求加薪'],
    ['明天我家聚餐', '我家聚餐'],
  ])('%s → %s', (text, title) => expect(parseSpeech(text, now)?.title).toBe(title))
})

describe('看不出來時給 AI 選的分類', () => {
  const unsure = (text: string, categories = DEFAULT.categories) => hear(text, now, now.date, { ...DEFAULT, categories }, true)!.unsure
  test('規則認得、自己說了分類的不用問；看不出來、只有線索、像兩類的要問', () => {
    for (const t of ['明天看牙醫', '明天繳電費', '明天打電話放到工作分類', '明天打電話放到樂團分類']) expect(unsure(t), t).toBe(false)
    for (const t of ['明天那件事', '明天整理陽台', '明天整理工作桌', '明天買便當', '明天部門聚餐']) expect(unsure(t), t).toBe(true)
  })
  test('先列已經有的，再列還沒有的，最後是「其他」；有得放的不重複列', () => {
    const list = choicesFor(DEFAULT.categories, true)
    expect(list.map((c) => c.name)).toEqual(['工作', '生活', '運動', '寵物', '健康', '聚會', '飲食', '旅遊', '娛樂', '學習', '財務', '其他'])
    expect(list.find((c) => c.name === '運動')).toEqual({ name: '運動', category: 'sport', fresh: null })
    expect(list.find((c) => c.name === '娛樂')).toMatchObject({ category: 'other', fresh: { id: 'fun', name: '娛樂' } })
    expect(list.at(-1)).toEqual({ name: '其他', category: 'other', fresh: null })
    expect(choicesFor([...DEFAULT.categories, cat('a1', '毛小孩')], true).map((c) => c.name)).not.toContain('寵物')
  })
  test('不能再建時只列已經有的', () => expect(choicesFor(DEFAULT.categories, false).map((c) => c.name)).toEqual(['工作', '生活', '運動', '其他']))
  test('「其他」改過名字就兩個都列', () => expect(choicesFor([cat('work', '工作'), cat('other', '雜事')], false)).toEqual([
    { name: '工作', category: 'work', fresh: null }, { name: '雜事', category: 'other', fresh: null }, { name: '其他', category: 'other', fresh: null },
  ]))
})
