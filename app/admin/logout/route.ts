import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { destroySession, SESSION_COOKIE } from '@/lib/auth'
import { redirectUrl } from '@/lib/redirect-url'

export async function POST(req: Request) {
  const token = cookies().get(SESSION_COOKIE)?.value
  if (token) await destroySession(token)
  cookies().delete(SESSION_COOKIE)
  // После POST браузер должен открыть страницу входа через GET.
  return NextResponse.redirect(redirectUrl('/admin/login', req.url), 303)
}
