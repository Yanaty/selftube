import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getDeviceByToken } from '@/domain/devices/device-service'
import { getParentBySession } from './auth'
import { SESSION_COOKIE, DEVICE_COOKIE } from './auth-constants'

/**
 * Чей это запрос.
 *
 * Сначала смотрим токен устройства — на детском планшете он и есть обычный
 * случай. Потом родительскую сессию: родитель, открывший детскую часть на своём
 * телефоне, должен видеть то же, что ребёнок.
 *
 * Ни того, ни другого — отправляем привязываться. Возвращать «аккаунт по
 * умолчанию», как было в версии на одну семью, теперь нельзя: это был бы чужой
 * каталог.
 */
export async function getCurrentAccountId(): Promise<string> {
  const jar = cookies()

  const deviceToken = jar.get(DEVICE_COOKIE)?.value
  if (deviceToken) {
    const device = await getDeviceByToken(deviceToken)
    if (device) return device.accountId
  }

  const sessionToken = jar.get(SESSION_COOKIE)?.value
  if (sessionToken) {
    const parent = await getParentBySession(sessionToken)
    if (parent) return parent.accountId
  }

  redirect('/pair')
}
