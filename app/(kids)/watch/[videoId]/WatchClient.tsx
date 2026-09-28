'use client'
import { useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronLeft, RotateCcw } from 'lucide-react'
import { SafePlayer } from '@/components/SafePlayer/SafePlayer'

type Suggestion = { id: string; title: string; thumbnailUrl: string }

export function WatchClient({ embedUrl, durationSec, suggestions, initiallyBlocked }: {
  embedUrl: string; durationSec: number; suggestions: Suggestion[]; initiallyBlocked: boolean
}) {
  const router = useRouter()
  const [ended, setEnded] = useState(false)
  const [blocked, setBlocked] = useState(initiallyBlocked)

  const onTick = useCallback(async (seconds: number) => {
    const res = await fetch('/api/heartbeat', { method: 'POST', body: JSON.stringify({ seconds }) })
    const json = await res.json()
    if (json.blocked) setBlocked(true)
  }, [])

  if (blocked) {
    return (
      <div className="pattern-kids flex min-h-screen flex-col items-center justify-center p-6 text-center">
        <div className="text-2xl font-extrabold text-ink">На сегодня всё! ⏰</div>
        <p className="mt-2 text-ink-muted">Время просмотра на сегодня закончилось.</p>
      </div>
    )
  }

  return (
    // Мультяшный фон с приглушёнными траками — экран просмотра единственный, где
    // вокруг видео много пустого места.
    <div className="pattern-kids min-h-screen">
      <div className="mx-auto max-w-3xl p-3">
      <button
        onClick={() => router.push('/')}
        className="mb-3 flex min-h-[44px] items-center gap-1 rounded-full bg-surface px-4 py-1.5 text-sm font-bold text-ink shadow"
      >
        <ChevronLeft className="h-4 w-4" strokeWidth={2} /> Назад
      </button>
      {!ended ? (
        <SafePlayer embedUrl={embedUrl} durationSec={durationSec} onEnded={() => setEnded(true)} onTick={onTick} />
      ) : (
        <div className="rounded-2xl bg-surface-muted p-5">
          <div className="text-center text-lg font-extrabold text-ink">🎉 Видео закончилось!</div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {suggestions.map((s) => (
              <button key={s.id} onClick={() => router.push(`/watch/${s.id}`)} className="rounded-2xl bg-surface p-1.5 text-left shadow">
                <img src={s.thumbnailUrl} alt="" className="aspect-video w-full rounded-xl bg-bg object-cover" />
                <div className="mt-1 line-clamp-2 px-1 text-xs font-bold">{s.title}</div>
              </button>
            ))}
          </div>
          <div className="mt-3 text-center">
            <button
              onClick={() => setEnded(false)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-5 py-2 text-sm font-bold text-accent-ink"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={2} /> Смотреть снова
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  )
}
