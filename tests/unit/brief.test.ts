import { expect, test } from 'vitest'
import { brief } from '@/lib/brief'
import { ems, shorts } from '@/lib/events'

const cut = (text: string, room = 8) => brief(text, (s) => ems(s) <= room)

test('放得下就不動', () => {
  for (const name of ['剪頭髮', '爸爸生日聚餐訂位', '和小美吃飯', '準備簡報']) expect(cut(name)).toBe(name)
})
test('長的名稱留下重點', () => {
  expect(cut('測試超級無敵長的名字')).toBe('測試長的名字')
  expect(cut('和設計團隊討論新版首頁')).toBe('討論新版首頁')
  expect(cut('帶爸媽去宜蘭泡溫泉順便逛夜市')).toBe('宜蘭泡溫泉')
  expect(cut('準備下一季的產品規劃簡報和預算表')).toBe('產品規劃簡報')
  expect(cut('繳交第三季營業稅申報資料')).toBe('營業稅申報資料')
  expect(cut('客戶簡報（記得帶筆電和轉接頭）')).toBe('客戶簡報')
  expect(cut('看牙醫，要帶健保卡和上次的藥單')).toBe('看牙醫')
  expect(cut('記得打電話給房東問漏水')).toBe('打電話給房東')
})
test('只有一行時縮得更短', () => {
  expect(cut('部門週會改線上', 4)).toBe('部門週會')
  expect(cut('產品規劃簡報和預算表', 4)).toBe('產品規劃')
})
test('「回診」是一個詞，不會拆開；也不會只剩一個字', () => {
  expect(cut('陪奶奶回診拿藥', 5)).toBe('陪奶奶回診')
  expect([...cut('繳信用卡費', 3)].length).toBeGreaterThan(1)
})
test('英文照單字截，不會截在字的中間', () => {
  expect(cut('Dentist appointment with Dr. Chen', 12)).toBe('Dentist appointment')
})
test('怎麼樣都不會變成空的，也一定放得下', () => {
  for (const name of ['的的的的的的的的的的', '（全部都在括號裡面的名稱）', '去去去去去去去去去去去', '和和和和和和和和和和', 'Supercalifragilisticexpialidocious', '🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉', '，，，，，，，，，，，，']) for (const room of [1.3, 4, 8]) {
    const short = cut(name, room)
    expect(short.trim()).not.toBe('')
    expect(ems(short)).toBeLessThanOrEqual(room)
  }
})
test('給小工具的幾種短名稱：由長到短，都比原本短，而且不重複', () => {
  expect(shorts('剪髮')).toEqual([])
  expect(shorts('看牙醫')).toEqual([])
  const list = shorts('帶爸媽去宜蘭泡溫泉順便逛夜市')
  expect(list[0]).toBe('帶爸媽去宜蘭泡溫泉')
  expect(list).toContain('宜蘭泡溫泉')
  expect(ems(list.at(-1)!)).toBeLessThanOrEqual(3)
  expect(new Set(list).size).toBe(list.length)
  for (let i = 1; i < list.length; i++) expect(ems(list[i])).toBeLessThan(ems(list[i - 1]))
})
