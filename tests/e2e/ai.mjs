// 仿縮短名稱、選分類的小程式：網站啟動前先載入，攔下送給它的請求，不會真的連出去
const real = globalThis.fetch
const ANSWERS = { 期末報告小組討論與分工會議: { medium: '小組分工會議', short: '分工會議' } }
globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input)
  if (url !== 'https://naming.test/') return real(input, init)
  const { title, choices } = JSON.parse(init.body)
  if (choices) return Response.json({ category: { 剪指甲: '生活', 技術分享: '工作', 看楓葉: '生活' }[title] ?? '其他' })
  return Response.json(ANSWERS[title] ?? { medium: '亂編的', short: '亂編' })
}
