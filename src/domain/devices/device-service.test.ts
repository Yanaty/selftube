import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '@/lib/db'
import { hashToken } from '@/lib/tokens'
import {
  createPairingCode,
  redeemPairingCode,
  getDeviceByToken,
  listDevices,
  revokeDevice,
  pairDeviceDirectly,
  PAIRING_TTL_MS,
} from './device-service'

let accountId: string

beforeEach(async () => {
  await db.device.deleteMany({})
  await db.pairingCode.deleteMany({})
  const account = await db.account.create({ data: { name: 'Тестовая семья' } })
  accountId = account.id
})

describe('createPairingCode', () => {
  it('выдаёт код со сроком жизни', async () => {
    const before = Date.now()
    const { code, expiresAt } = await createPairingCode(accountId)
    expect(code).toHaveLength(6)
    expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before + PAIRING_TTL_MS - 1000)
  })
})

describe('redeemPairingCode', () => {
  it('обменивает код на токен устройства', async () => {
    const { code } = await createPairingCode(accountId)
    const result = await redeemPairingCode(code, 'Планшет Миши')
    expect(result).not.toBeNull()

    const device = await getDeviceByToken(result!.token)
    expect(device?.accountId).toBe(accountId)
    expect(device?.name).toBe('Планшет Миши')
  })

  it('в базе лежит хеш токена, а не сам токен', async () => {
    const { code } = await createPairingCode(accountId)
    const { token } = (await redeemPairingCode(code, 'Планшет'))!
    const rows = await db.device.findMany({ where: { accountId } })
    expect(rows[0].tokenHash).toBe(hashToken(token))
    expect(JSON.stringify(rows)).not.toContain(token)
  })

  it('принимает код, набранный строчными и с дефисом', async () => {
    const { code } = await createPairingCode(accountId)
    const messy = `${code.slice(0, 3).toLowerCase()}-${code.slice(3).toLowerCase()}`
    expect(await redeemPairingCode(messy, 'Планшет')).not.toBeNull()
  })

  it('второй раз тот же код не работает', async () => {
    const { code } = await createPairingCode(accountId)
    expect(await redeemPairingCode(code, 'Первый')).not.toBeNull()
    expect(await redeemPairingCode(code, 'Второй')).toBeNull()
  })

  it('истёкший код не работает', async () => {
    const { code } = await createPairingCode(accountId)
    await db.pairingCode.update({
      where: { code },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    expect(await redeemPairingCode(code, 'Планшет')).toBeNull()
  })

  it('выдуманный код не работает', async () => {
    expect(await redeemPairingCode('ZZZZZZ', 'Планшет')).toBeNull()
  })
})

describe('getDeviceByToken', () => {
  it('отозванное устройство больше не узнаётся', async () => {
    const { code } = await createPairingCode(accountId)
    const { token } = (await redeemPairingCode(code, 'Планшет'))!
    const device = await getDeviceByToken(token)

    await revokeDevice(accountId, device!.id)
    expect(await getDeviceByToken(token)).toBeNull()
  })

  it('чужой аккаунт не может отозвать устройство', async () => {
    const other = await db.account.create({ data: { name: 'Чужая семья' } })
    const { code } = await createPairingCode(accountId)
    const { token } = (await redeemPairingCode(code, 'Планшет'))!
    const device = await getDeviceByToken(token)

    await revokeDevice(other.id, device!.id)
    expect(await getDeviceByToken(token)).not.toBeNull()
  })

  it('мусорный токен не роняет и ничего не находит', async () => {
    expect(await getDeviceByToken('не-токен')).toBeNull()
    expect(await getDeviceByToken('')).toBeNull()
  })
})

describe('pairDeviceDirectly', () => {
  it('привязывает без кода — путь «я родитель» на самом устройстве', async () => {
    const { token } = await pairDeviceDirectly(accountId, 'Единственный планшет')
    const device = await getDeviceByToken(token)
    expect(device?.accountId).toBe(accountId)
  })
})

describe('listDevices', () => {
  it('показывает устройства только своей семьи и без отозванных', async () => {
    const other = await db.account.create({ data: { name: 'Чужая семья' } })
    await pairDeviceDirectly(accountId, 'Мой')
    await pairDeviceDirectly(other.id, 'Чужой')

    const mine = await listDevices(accountId)
    expect(mine.map((d) => d.name)).toEqual(['Мой'])
  })
})
