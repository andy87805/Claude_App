import { body, json, remember, rpc, token } from '@/lib/server'

type Signed = { token?: string; error?: string }

/** 登入；有 code 時是第一次開通，同時設定密碼 */
export async function POST(req: Request): Promise<Response> {
  const { password = '', code } = await body(req)
  const { status, data } = code
    ? await rpc<Signed>('set_up', { code: String(code), password: String(password) })
    : await rpc<Signed>('sign_in', { password: String(password) })
  if (status !== 200 || !data) return json({ error: 'server' }, 502)
  if (!data.token) return json({ error: data.error }, 403)
  await remember(data.token)
  return json({ ok: true })
}

/** 換密碼 */
export async function PUT(req: Request): Promise<Response> {
  const { old_password = '', new_password = '' } = await body(req)
  const { status, data } = await rpc<Signed>('change_password', { token: await token(), old_password: String(old_password), new_password: String(new_password) })
  if (status !== 200) return json({ error: 'server' }, status)
  return data?.error ? json({ error: data.error }, 403) : json({ ok: true })
}

export async function DELETE(): Promise<Response> {
  await rpc('sign_out', { token: await token() })
  await remember('')
  return json({ ok: true })
}
