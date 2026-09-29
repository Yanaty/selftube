import { describe, it, expect } from 'vitest'
import { newToken, hashToken } from './tokens'

describe('newToken', () => {
  it('выдаёт разные значения', () => {
    expect(newToken()).not.toBe(newToken())
  })

  it('достаточно длинный, чтобы не перебирался', () => {
    // 32 байта в base64url — 43 символа.
    expect(newToken().length).toBeGreaterThanOrEqual(43)
  })

  it('пригоден для куки: только безопасные символы', () => {
    for (let i = 0; i < 20; i++) expect(newToken()).toMatch(/^[A-Za-z0-9_-]+$/)
  })
})

describe('hashToken', () => {
  it('одно и то же значение хешируется одинаково', () => {
    expect(hashToken('abc')).toBe(hashToken('abc'))
  })

  it('разные значения дают разные хеши', () => {
    expect(hashToken('abc')).not.toBe(hashToken('abd'))
  })

  it('по хешу не виден исходный токен', () => {
    const token = newToken()
    expect(hashToken(token)).not.toContain(token)
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/)
  })
})
