import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { SESSION_COOKIE, DEVICE_COOKIE } from '@/lib/auth-constants'
import { redirectUrl } from '@/lib/redirect-url'

/**
 * Быстрая отсечка по НАЛИЧИЮ куки. Настоящая проверка живёт в резолвере и в
 * requireParent: middleware исполняется на edge и в базу не ходит.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  const hasSession = req.cookies.has(SESSION_COOKIE)
  const hasDevice = req.cookies.has(DEVICE_COOKIE)

  if (pathname.startsWith('/admin')) {
    if (pathname.startsWith('/admin/login')) return NextResponse.next()
    // Даже с истёкшей cookie обработчик выхода должен вернуть 303 после POST.
    if (pathname === '/admin/logout' && req.method === 'POST') return NextResponse.next()
    if (!hasSession) return NextResponse.redirect(redirectUrl('/admin/login', req.url))
    return NextResponse.next()
  }

  if (!hasSession && !hasDevice) return NextResponse.redirect(redirectUrl('/pair', req.url))
  return NextResponse.next()
}

// /pair в матчер не входит намеренно: иначе непривязанное устройство
// перенаправлялось бы на страницу привязки бесконечно.
export const config = { matcher: ['/admin/:path*', '/', '/search', '/watch/:path*'] }
