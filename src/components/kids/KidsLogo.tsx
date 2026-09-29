'use client'
import { useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { pushTap } from './gate-logic'
import { ParentGate } from './ParentGate'

/**
 * Логотип и одновременно скрытый вход в админку: в установленном приложении нет
 * адресной строки, поэтому /admin иначе не открыть. Пять быстрых нажатий →
 * вопрос для взрослых → админка, а если родительской сессии на этом устройстве
 * нет (обычный случай для детского планшета) — форма входа.
 */
export function KidsLogo() {
  const pathname = usePathname()
  const router = useRouter()
  const taps = useRef<number[]>([])
  const [gateOpen, setGateOpen] = useState(false)

  function onTap() {
    const { taps: next, unlocked } = pushTap(taps.current, Date.now())
    taps.current = next
    if (unlocked) setGateOpen(true)
  }

  const icon = <img src="/icon-192.png" alt="" className="h-9 w-9 rounded-xl bg-surface-muted" />

  return (
    <>
      {pathname === '/' ? (
        // На главной логотип никуда не ведёт: иначе каждый тап перезагружал бы
        // страницу, и каталог перемешивался бы прямо под пальцем.
        <button type="button" onClick={onTap} aria-label="Логотип" className="shrink-0">
          {icon}
        </button>
      ) : (
        <Link href="/" aria-label="На главную" onClick={onTap} className="shrink-0">
          {icon}
        </Link>
      )}
      {gateOpen ? (
        <ParentGate
          onClose={() => setGateOpen(false)}
          // Ведём на /admin в любом случае: middleware сам отправит на форму
          // входа, если родительской сессии на этом устройстве нет. Так логика
          // «пускать или спрашивать пароль» остаётся в одном месте.
          onPass={() => router.push('/admin')}
        />
      ) : null}
    </>
  )
}
