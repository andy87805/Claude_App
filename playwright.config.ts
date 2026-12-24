import { defineConfig } from '@playwright/test'
import { localEnv } from './tests/localEnv'

// 設定 BASE_URL 時，改測已經上線的網址
const remote = process.env.BASE_URL
const port = 3100
const local = remote ? null : localEnv()

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 25_000,
  expect: { timeout: 7_000 },
  reporter: 'list',
  use: { baseURL: remote ?? `http://localhost:${port}`, trace: 'retain-on-failure', locale: 'zh-TW', timezoneId: 'Asia/Taipei' },
  webServer: local
    ? {
        command: `npm run build && npm run start -- -p ${port}`,
        url: `http://localhost:${port}`,
        reuseExistingServer: true,
        timeout: 180_000,
        env: { NEXT_PUBLIC_SUPABASE_URL: local.url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.key },
      }
    : undefined,
})
