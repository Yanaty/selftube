import './globals.css'
import type { ReactNode } from 'react'
import { RegisterServiceWorker } from '@/components/pwa/RegisterServiceWorker'
import { APP_NAME, APP_DESCRIPTION } from '@/lib/brand'
import { LIGHT } from '@/lib/palette'

// Автосинхронизация намеренно выключена: каталог обновляется кнопкой
// «Синхронизировать» в админке. Код планировщика сохранён в src/lib/scheduler.ts —
// чтобы включить обратно, достаточно раскомментировать эти две строки.
// import { startScheduler } from '@/lib/scheduler'
// if (typeof window === 'undefined') startScheduler()

export const metadata = {
  title: APP_NAME,
  applicationName: APP_NAME,
  description: APP_DESCRIPTION,
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' },
  // iOS не умеет prompt на установку, но с этими тегами «На экран Домой» открывает
  // приложение без адресной строки — как отдельную аппку.
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: 'default' as const },
}

export const viewport = {
  themeColor: LIGHT.accent,
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  )
}
