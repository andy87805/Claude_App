const MODEL = '@cf/google/gemma-4-26b-a4b-it'

/** 有沒有開通免費的 AI。金鑰只在伺服器 */
export const aiReady = () => Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_AI_TOKEN)

/** 問 AI，請它回 JSON。quota 是今天的免費額度用完了 */
export async function askAi(messages: object[], maxTokens: number, timeoutMs: number): Promise<{ text: string } | { why: 'quota' | 'failed' }> {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_AI_TOKEN: token } = process.env
  const body = JSON.stringify({
    model: MODEL, temperature: 0, max_completion_tokens: maxTokens,
    response_format: { type: 'json_object' }, chat_template_kwargs: { enable_thinking: false }, messages,
  })
  const once = async () => {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(timeoutMs), headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body,
    })
    return { ok: res.ok, status: res.status, text: await res.text() }
  }
  // 那邊偶爾會卡住不回應，再問一次通常就好
  const res = await once().catch(once)
  // 免費額度用完是 3036；3040 是那邊太忙，等一下就好
  if (!res.ok) return { why: res.status === 429 && /3036|daily free/.test(res.text) ? 'quota' : 'failed' }
  const { choices } = JSON.parse(res.text) as { choices?: { message?: { content?: string } }[] }
  return { text: choices?.[0]?.message?.content ?? '' }
}
