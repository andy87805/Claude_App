import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { OfflineReady } from '@/components/OfflineReady'
import { EARLY_SKY } from '@/lib/sky'
import { EARLY_THEME } from '@/lib/theme'
import './globals.css'

export const metadata: Metadata = {
  title: '家庭旅遊',
  description: '全家一起排行程',
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-180.png' },
  appleWebApp: { capable: true, title: '家庭旅遊', statusBarStyle: 'default' },
  robots: { index: false, follow: false },
}
// 狀態列的顏色由 EARLY_SKY 放，不寫在這裡：寫了會多出第二個白色的，iPhone 就變回白的
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' }

const FONT = 'https://fonts.googleapis.com/css2?family=Chiron+GoRound+TC:wght@500;700;900&display=swap'

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-Hant-TW" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONT} />
      </head>
      <body>
        <script dangerouslySetInnerHTML={{ __html: `${EARLY_THEME};${EARLY_SKY}` }} />
        {children}
        <OfflineReady />
      </body>
    </html>
  )
}
