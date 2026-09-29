import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { db } from './db'
import { SESSION_COOKIE, DEVICE_COOKIE } from './auth-constants'

const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }),
}))

const redirected = vi.fn((path: string) => {
  throw new Error(`REDIRECT:${path}`)
})
vi.mock('next/navigation', () => ({ redirect: (path: string) => redirected(path) }))

const { getCurrentAccountId } = await import('./account')
const { pairDeviceDirectly } = await import('@/domain/devices/device-service')
const { createSession } = await import('./auth')

let accountId: string

beforeEach(async () => {
  jar.clear()
  redirected.mockClear()
  await db.device.deleteMany({})
  const account = await db.account.create({ data: { name: 'Семья резолвера' } })
  accountId = account.id
})

afterEach(() => vi.clearAllMocks())

describe('getCurrentAccountId', () => {
  it('узнаёт аккаунт по токену устройства', async () => {
    const { token } = await pairDeviceDirectly(accountId, 'Планшет')
    jar.set(DEVICE_COOKIE, token)
    expect(await getCurrentAccountId()).toBe(accountId)
  })

  it('узнаёт аккаунт по родительской сессии', async () => {
    const parent = await db.parent.create({
      data: { accountId, email: `p${Date.now()}@example.com`, passwordHash: 'x' },
    })
    jar.set(SESSION_COOKIE, await createSession(parent.id))
    expect(await getCurrentAccountId()).toBe(accountId)
  })

  it('без кук отправляет на привязку', async () => {
    await expect(getCurrentAccountId()).rejects.toThrow('REDIRECT:/pair')
  })

  it('с мусорным токеном устройства отправляет на привязку', async () => {
    jar.set(DEVICE_COOKIE, 'не-токен')
    await expect(getCurrentAccountId()).rejects.toThrow('REDIRECT:/pair')
  })
})
