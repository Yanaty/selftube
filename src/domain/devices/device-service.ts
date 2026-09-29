import { db } from '@/lib/db'
import { newToken, hashToken } from '@/lib/tokens'
import { generateCode, normalizeCode, isWellFormed } from '@/lib/pairing-code'

/**
 * Привязка детских устройств.
 *
 * Устройству выдаётся собственный долгоживущий токен, а не логин родителя:
 * пароль от админки не должен жить на планшете, который держит ребёнок.
 */

export const PAIRING_TTL_MS = 10 * 60 * 1000
const DEVICE_TTL_DAYS = 365
// Отметку «виделось» обновляем не чаще раза в час: иначе каждый показ страницы
// превращался бы в запись в базу.
const TOUCH_INTERVAL_MS = 60 * 60 * 1000

export async function createPairingCode(accountId: string) {
  const code = generateCode()
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS)
  await db.pairingCode.create({ data: { code, accountId, expiresAt } })
  return { code, expiresAt }
}

/**
 * Обменивает код на токен устройства. Возвращает null на любом отказе —
 * истёк, уже использован, не существует — и не объясняет, на каком именно:
 * подсказка помогала бы перебору.
 */
export async function redeemPairingCode(
  input: string,
  deviceName: string,
): Promise<{ token: string } | null> {
  const code = normalizeCode(input)
  if (!isWellFormed(code)) return null

  const row = await db.pairingCode.findUnique({ where: { code } })
  if (!row || row.usedAt || row.expiresAt < new Date()) return null

  // Гасим код первым: если две попытки придут одновременно, вторая увидит
  // usedAt и уйдёт ни с чем.
  const consumed = await db.pairingCode.updateMany({
    where: { code, usedAt: null },
    data: { usedAt: new Date() },
  })
  if (consumed.count === 0) return null

  return pairDeviceDirectly(row.accountId, deviceName)
}

/** Привязка без кода: родитель вошёл по паролю прямо на детском устройстве. */
export async function pairDeviceDirectly(accountId: string, deviceName: string) {
  const token = newToken()
  await db.device.create({
    data: { accountId, name: deviceName.trim() || 'Устройство', tokenHash: hashToken(token) },
  })
  return { token }
}

export async function getDeviceByToken(token: string) {
  if (!token) return null
  const device = await db.device.findUnique({ where: { tokenHash: hashToken(token) } })
  if (!device || device.revokedAt) return null

  const tooOld = Date.now() - device.createdAt.getTime() > DEVICE_TTL_DAYS * 864e5
  if (tooOld) return null

  const lastSeen = device.lastSeenAt?.getTime() ?? 0
  if (Date.now() - lastSeen > TOUCH_INTERVAL_MS) {
    await db.device.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } })
  }
  return device
}

export async function listDevices(accountId: string) {
  return db.device.findMany({
    where: { accountId, revokedAt: null },
    orderBy: { createdAt: 'desc' },
  })
}

export async function revokeDevice(accountId: string, deviceId: string) {
  await db.device.updateMany({ where: { id: deviceId, accountId }, data: { revokedAt: new Date() } })
}
