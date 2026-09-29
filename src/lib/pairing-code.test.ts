import { describe, it, expect } from 'vitest'
import { CODE_ALPHABET, CODE_LENGTH, generateCode, normalizeCode, isWellFormed } from './pairing-code'

describe('алфавит', () => {
  it('не содержит похожих друг на друга знаков', () => {
    for (const c of ['0', 'O', '1', 'I', 'L']) {
      expect(CODE_ALPHABET, `${c} путается при наборе`).not.toContain(c)
    }
  })

  it('достаточно велик, чтобы код не перебирался', () => {
    // 31^6 — около 887 миллионов против миллиона у шестизначного числа.
    expect(CODE_ALPHABET.length ** CODE_LENGTH).toBeGreaterThan(100_000_000)
  })
})

describe('generateCode', () => {
  it('нужной длины и только из алфавита', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateCode()
      expect(code).toHaveLength(CODE_LENGTH)
      for (const ch of code) expect(CODE_ALPHABET).toContain(ch)
    }
  })

  it('не повторяется', () => {
    const seen = new Set(Array.from({ length: 200 }, () => generateCode()))
    expect(seen.size).toBeGreaterThan(190)
  })

  it('берёт символы через переданный источник случайности', () => {
    expect(generateCode(() => 0)).toBe(CODE_ALPHABET[0].repeat(CODE_LENGTH))
  })
})

describe('normalizeCode', () => {
  it('приводит к верхнему регистру', () => {
    expect(normalizeCode('abcdef')).toBe('ABCDEF')
  })

  it('выкидывает пробелы и дефисы, которыми родитель делит код', () => {
    expect(normalizeCode(' abc-def ')).toBe('ABCDEF')
  })
})

describe('isWellFormed', () => {
  it('принимает правильный код', () => {
    expect(isWellFormed(generateCode())).toBe(true)
  })

  it('отвергает короткий, длинный и с чужими знаками', () => {
    expect(isWellFormed('ABC')).toBe(false)
    expect(isWellFormed('ABCDEFG')).toBe(false)
    expect(isWellFormed('ABCDE0')).toBe(false)
  })
})
