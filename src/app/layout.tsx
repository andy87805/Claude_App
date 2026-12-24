import type { ReactNode } from 'react'

export const metadata = { title: '家庭旅遊', description: '全家一起排行程' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  )
}
