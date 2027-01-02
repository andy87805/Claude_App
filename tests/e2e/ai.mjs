// 仿 Workers AI：網站啟動前先載入，攔下送給 Cloudflare 的請求，不會真的連出去
const real = globalThis.fetch
const ANSWERS = { 期末報告小組討論與分工會議: { medium: '小組分工會議', short: '分工會議' } }
globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input)
  if (!url.startsWith('https://api.cloudflare.com/')) return real(input, init)
  const title = JSON.parse(init.body).messages.at(-1).content
  return Response.json({ result: { choices: [{ message: { content: JSON.stringify(ANSWERS[title] ?? { medium: '亂編的', short: '亂編' }) } }] } })
}
