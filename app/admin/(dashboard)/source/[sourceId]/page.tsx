import Link from 'next/link'
import { Search, ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react'
import { notFound } from 'next/navigation'
import { requireParent } from '@/lib/session'
import { getAdminSource, listAdminSourceVideos } from '@/domain/catalog/catalog-service'
import { setVideoHiddenAction, setFoundHiddenAction } from '../../../actions'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 60

export default async function SourceVideosPage({
  params, searchParams,
}: {
  params: { sourceId: string }
  searchParams: { q?: string; p?: string }
}) {
  const parent = await requireParent()
  const source = await getAdminSource(parent.accountId, params.sourceId)
  if (!source) notFound()

  const query = searchParams.q ?? ''
  const page = Math.max(1, Math.floor(Number(searchParams.p ?? '1')) || 1)
  const { items, total, hidden } = await listAdminSourceVideos(parent.accountId, source.id, {
    offset: (page - 1) * PAGE_SIZE,
    limit: PAGE_SIZE,
    query,
  })
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const path = `/admin/source/${source.id}`
  const pageHref = (p: number) => `${path}?p=${p}${query ? `&q=${encodeURIComponent(query)}` : ''}`

  return (
    <div className="space-y-5">
      <div>
        <Link href="/admin" className="inline-flex items-center gap-1 text-xs text-ink-muted hover:underline"><ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} /> Каталог</Link>
        <div className="mt-1 flex items-center gap-2">
          <h1 className="text-lg font-extrabold">{source.title}</h1>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${source.kind === 'PLAYLIST' ? 'bg-ink/10 text-ink' : 'bg-accent/15 text-accent'}`}>
            {source.kind === 'PLAYLIST' ? 'Плейлист' : 'Канал'}
          </span>
        </div>
        <p className="text-xs text-ink-muted">
          {total} видео{query ? ' по запросу' : ''} · скрыто {hidden}
        </p>
      </div>

      <form action={path} className="flex gap-2">
        <input
          name="q"
          defaultValue={query}
          placeholder="Поиск по названию…"
          className="flex-1 rounded-lg border border-border p-2 text-sm"
        />
        <button className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm text-accent-ink"><Search className="h-4 w-4" strokeWidth={2} /> Найти</button>
        {query ? <Link href={path} className="self-center text-xs text-ink-muted hover:underline">Сбросить</Link> : null}
      </form>

      {query && total > 0 ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed bg-bg p-3 text-sm">
          <span className="text-ink-muted">Со всеми найденными ({total}):</span>
          <form action={setFoundHiddenAction}>
            <input type="hidden" name="sourceId" value={source.id} />
            <input type="hidden" name="q" value={query} />
            <input type="hidden" name="hidden" value="1" />
            <button className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-accent-ink">Скрыть все</button>
          </form>
          <form action={setFoundHiddenAction}>
            <input type="hidden" name="sourceId" value={source.id} />
            <input type="hidden" name="q" value={query} />
            <input type="hidden" name="hidden" value="0" />
            <button className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-ink">Показать все</button>
          </form>
          <span className="text-xs text-ink-muted">Действие обратимо</span>
        </div>
      ) : null}

      {items.length === 0 ? (
        <p className="text-sm text-ink-muted">Ничего не нашлось</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {items.map((v) => (
            <div key={v.id} className={`rounded-xl border bg-surface p-2 ${v.hidden ? 'opacity-60' : ''}`}>
              <div className="relative">
                <img src={v.thumbnailUrl} alt="" className="aspect-video w-full rounded-lg bg-surface-muted object-cover" />
                {v.hidden ? (
                  <span className="absolute left-1 top-1 rounded bg-ink/80 px-1.5 py-0.5 text-[10px] font-bold uppercase text-bg">
                    Скрыто
                  </span>
                ) : null}
              </div>
              <div className="mt-1 line-clamp-2 text-xs font-semibold">{v.title}</div>
              {/* Удаления здесь намеренно нет: видео вернётся при первой же
                  синхронизации, скрытие — единственный работающий способ. */}
              <form action={setVideoHiddenAction} className="mt-1">
                <input type="hidden" name="videoId" value={v.id} />
                <input type="hidden" name="hidden" value={v.hidden ? '0' : '1'} />
                <input type="hidden" name="path" value={path} />
                <button className="flex items-center gap-1 text-xs font-semibold text-accent">
                  {v.hidden ? <Eye className="h-3.5 w-3.5" strokeWidth={2} /> : <EyeOff className="h-3.5 w-3.5" strokeWidth={2} />}
                  {v.hidden ? 'Показать' : 'Скрыть'}
                </button>
              </form>
            </div>
          ))}
        </div>
      )}

      {lastPage > 1 ? (
        <div className="flex items-center justify-center gap-4 text-sm">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 hover:bg-surface-muted"><ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} /> Назад</Link>
          ) : null}
          <span className="text-xs text-ink-muted">Страница {page} из {lastPage}</span>
          {page < lastPage ? (
            <Link href={pageHref(page + 1)} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 hover:bg-surface-muted">Вперёд <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} /></Link>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
