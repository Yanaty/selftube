import Link from 'next/link'

/** Отдельная 404 для админки: детская заглушка тут выглядела бы странно. */
export default function AdminNotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg p-6 text-center">
      <h1 className="text-lg font-extrabold text-ink">Не найдено</h1>
      <p className="text-sm text-ink-muted">Канала, плейлиста или страницы с таким адресом нет.</p>
      <Link href="/admin" className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-accent-ink">
        В каталог
      </Link>
    </div>
  )
}
