import { execFileSync } from 'node:child_process'

/** 本機 Supabase 的網址與公開金鑰；先用 npx supabase start 啟動 */
export function localEnv(): { url: string; key: string } {
  if (process.env.TEST_API_URL && process.env.TEST_KEY) return { url: process.env.TEST_API_URL, key: process.env.TEST_KEY }
  const out = execFileSync('npx', ['supabase', 'status', '-o', 'json'], { stdio: ['ignore', 'pipe', 'ignore'] })
  const { API_URL, PUBLISHABLE_KEY } = JSON.parse(out.toString())
  return { url: API_URL, key: PUBLISHABLE_KEY }
}
