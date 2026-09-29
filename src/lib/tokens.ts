import { createHash, randomBytes } from 'node:crypto'

/**
 * Секреты кук: родительская сессия и токен устройства.
 *
 * В базе лежит только хеш. Соль здесь не нужна и даже вредна: токен — это 256
 * бит случайности, словарём его не берут, а по солёному хешу пришлось бы искать
 * перебором всех строк вместо поиска по индексу.
 */

export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
