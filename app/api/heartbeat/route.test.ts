import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db } from '@/lib/db'
import { getStatus } from '@/domain/timelimit/timelimit-service'
import { DEVICE_COOKIE } from '@/lib/auth-constants'

const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }),
}))
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`)
  },
}))

const { POST } = await import('./route')
const { pairDeviceDirectly } = await import('@/domain/devices/device-service')

let accountId: string

beforeEach(async () => {
  jar.clear()
  await db.device.deleteMany({})
  // Счётчик времени не чистим: аккаунт в каждом тесте новый, а глобальная
  // чистка DailyUsage теперь и запрещена стражем — она обошла бы accountId.
  const account = await db.account.create({ data: { name: 'Семья пульса' } })
  accountId = account.id
  const { token } = await pairDeviceDirectly(accountId, 'Планшет')
  jar.set(DEVICE_COOKIE, token)
})

function beat(seconds: number) {
  return POST(new Request('http://x/api/heartbeat', { method: 'POST', body: JSON.stringify({ seconds }) }))
}

describe('POST /api/heartbeat', () => {
  it('добавляет секунды и возвращает статус', async () => {
    const json = await (await beat(5)).json()
    expect(json.blocked).toBe(false)
    expect((await getStatus(accountId)).secondsWatched).toBe(5)
  })

  it('ограничивает секунды сверху (защита от накрутки)', async () => {
    await beat(99999)
    expect((await getStatus(accountId)).secondsWatched).toBeLessThanOrEqual(30)
  })

  it('без куки устройства секунды не засчитываются никому', async () => {
    jar.clear()
    await expect(beat(5)).rejects.toThrow('REDIRECT:/pair')
    expect((await getStatus(accountId)).secondsWatched).toBe(0)
  })
})
