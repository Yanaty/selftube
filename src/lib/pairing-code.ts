import { randomInt } from 'node:crypto'

/**
 * Код привязки детского устройства.
 *
 * Алфавит без похожих знаков: родитель диктует код вслух или переписывает с
 * одного экрана на другой, и пара O/0 стоит дороже, чем четыре выброшенных
 * символа. Остаётся 31 знак, то есть около 887 миллионов шестизначных кодов —
 * против миллиона у шестизначного числа, которое подбирается за вечер.
 */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6

/**
 * Источник случайности по умолчанию — crypto, а не Math.random: это секрет, а
 * не игральная кость. Параметр существует ради тестов.
 */
export function generateCode(pick: (maxExclusive: number) => number = randomInt): string {
  let code = ''
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[pick(CODE_ALPHABET.length)]
  return code
}

/** Родитель набирает как удобно: строчными, с пробелом или дефисом посередине. */
export function normalizeCode(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase()
}

export function isWellFormed(code: string): boolean {
  if (code.length !== CODE_LENGTH) return false
  return [...code].every((ch) => CODE_ALPHABET.includes(ch))
}
