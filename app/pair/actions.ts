'use server'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { redeemPairingCode, pairDeviceDirectly } from '@/domain/devices/device-service'
import { verifyParent, createSession } from '@/lib/auth'
import { throttleFor } from '@/lib/login-throttle'
import { DEVICE_COOKIE, SESSION_COOKIE } from '@/lib/auth-constants'

const DEVICE_TTL_DAYS = 365

function setDeviceCookie(token: string) {
  cookies().set(DEVICE_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: DEVICE_TTL_DAYS * 24 * 60 * 60,
  })
}

/** Ключ ограничения попыток — адрес: у непривязанного устройства больше ничего нет. */
function clientKey(): string {
  const h = headers()
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
}

export async function pairByCode(_prev: unknown, formData: FormData) {
  const throttle = throttleFor(`pair:${clientKey()}`)
  const blocked = throttle.check()
  if (blocked.blocked) {
    return { error: `Слишком много попыток. Попробуйте через ${Math.ceil(blocked.retryAfterSec / 60)} мин.` }
  }

  const code = String(formData.get('code') ?? '')
  const name = String(formData.get('name') ?? '').trim() || 'Планшет'
  const result = await redeemPairingCode(code, name)
  if (!result) {
    throttle.fail()
    return { error: 'Код не подошёл. Проверьте его или попросите новый — они живут 10 минут.' }
  }

  throttle.reset()
  setDeviceCookie(result.token)
  redirect('/')
}

export async function pairByParentLogin(_prev: unknown, formData: FormData) {
  const throttle = throttleFor(`pair-login:${clientKey()}`)
  const blocked = throttle.check()
  if (blocked.blocked) {
    return { error: `Слишком много попыток. Попробуйте через ${Math.ceil(blocked.retryAfterSec / 60)} мин.` }
  }

  const email = String(formData.get('email') ?? '')
  const password = String(formData.get('password') ?? '')
  const parent = await verifyParent(email, password)
  if (!parent) {
    throttle.fail()
    return { error: 'Почта или пароль не подходят' }
  }

  throttle.reset()
  const { token } = await pairDeviceDirectly(parent.accountId, 'Это устройство')
  setDeviceCookie(token)
  // Родителя заодно пускаем в его сессию: он уже доказал, что это он.
  cookies().set(SESSION_COOKIE, await createSession(parent.id), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  })
  redirect('/')
}
