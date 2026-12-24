import { expect, test } from 'vitest'
import { inviteCode } from '@/lib/invite'

const CODE = '0123456789abcdef0123456789abcdef'

test.each([
  ['整段訊息', `一起排「台南三天」的行程 https://example.com/join#${CODE}\n看到再跟我說`],
  ['只有網址', `https://example.com/join#${CODE}`],
  ['只有代碼', CODE],
  ['前後有空白', `  ${CODE}  \n`],
  ['被改成大寫', CODE.toUpperCase()],
])('%s都找得到代碼', (_, text) => {
  expect(inviteCode(text)).toBe(CODE)
})

test.each(['你好', '', 'https://example.com/trip?id=0b6f2a51-1111-4222-8333-444455556666', `${CODE}ab`])('「%s」不是邀請連結', (text) => {
  expect(inviteCode(text)).toBeNull()
})
