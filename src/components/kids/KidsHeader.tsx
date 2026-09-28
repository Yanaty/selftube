import { Clock, Search } from 'lucide-react'
import { KidsContainer } from './KidsContainer'
import { KidsLogo } from './KidsLogo'

export function KidsHeader({ remainingMinutes }: { remainingMinutes: number | null }) {
  return (
    <div className="sticky top-0 z-10 bg-bg-header">
      <KidsContainer className="flex items-center gap-2 py-3">
        {/* Логотип — та же картинка, что и ярлык приложения; в нём же спрятан вход
            в админку (пять быстрых нажатий). */}
        <KidsLogo />
        <form action="/search" className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            strokeWidth={2}
          />
          <input
            name="q"
            placeholder="Что посмотрим?"
            className="w-full rounded-xl bg-surface py-2 pl-9 pr-4 text-sm text-ink placeholder:text-ink-muted"
          />
        </form>
        {remainingMinutes !== null ? (
          <span className="flex items-center gap-1 rounded-xl bg-positive px-3 py-1.5 text-xs font-bold text-accent-ink">
            <Clock className="h-3.5 w-3.5" strokeWidth={2} /> {remainingMinutes} мин
          </span>
        ) : null}
      </KidsContainer>
    </div>
  )
}
