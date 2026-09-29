import type { ReactNode } from 'react'
import Link from 'next/link'
import { MonitorPlay, Tablet, Settings, ArrowLeft, LogOut } from 'lucide-react'
import { requireParent } from '@/lib/session'
import { APP_NAME } from '@/lib/brand'

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireParent()
  return (
    <div className="flex min-h-screen">
      <aside className="w-44 border-r border-border bg-bg-header p-4 text-ink">
        <div className="mb-4 font-extrabold">{APP_NAME} <span className="text-xs text-ink-muted">админка</span></div>
        <nav className="space-y-1 text-sm">
          <Link href="/admin" className="flex items-center gap-2 rounded px-2 py-1 hover:bg-surface">
            <MonitorPlay className="h-4 w-4" strokeWidth={2} /> Каталог
          </Link>
          <Link href="/admin/devices" className="flex items-center gap-2 rounded px-2 py-1 hover:bg-surface">
            <Tablet className="h-4 w-4" strokeWidth={2} /> Устройства
          </Link>
          <Link href="/admin/settings" className="flex items-center gap-2 rounded px-2 py-1 hover:bg-surface">
            <Settings className="h-4 w-4" strokeWidth={2} /> Настройки
          </Link>
          <Link href="/" className="mt-4 flex items-center gap-2 rounded px-2 py-1 hover:bg-surface">
            <ArrowLeft className="h-4 w-4" strokeWidth={2} /> К мультикам
          </Link>
          <form action="/admin/logout" method="post">
            <button className="flex items-center gap-2 px-2 py-1 text-left">
              <LogOut className="h-4 w-4" strokeWidth={2} /> Выйти
            </button>
          </form>
        </nav>
      </aside>
      <main className="flex-1 bg-bg p-6">{children}</main>
    </div>
  )
}
