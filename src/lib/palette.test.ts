import { describe, it, expect } from 'vitest'
import { contrastRatio } from './contrast'
import { LIGHT, DARK, cssVar, toRgbTriple, type Theme, type Token } from './palette'

const THEMES: Record<string, Theme> = { светлая: LIGHT, тёмная: DARK }

// Пары «текст на фоне», которые обязаны читаться. Порог 4.5:1 — требование
// WCAG 2.1 AA для основного текста; крупному хватило бы 3:1, но мелкого текста
// в этих парах достаточно, чтобы держать общий порог.
const PAIRS: Array<[Token, Token]> = [
  ['ink', 'bg'],
  ['ink', 'surface'],
  ['ink', 'bgHeader'],
  ['inkMuted', 'bg'],
  ['inkMuted', 'surface'],
  ['accent', 'bg'],
  ['accent', 'surface'],
  ['accentInk', 'accent'],
  ['accentInk', 'positive'],
  ['danger', 'bg'],
  ['danger', 'surface'],
]

describe('палитра проходит по контрасту', () => {
  for (const [themeName, theme] of Object.entries(THEMES)) {
    for (const [fg, bg] of PAIRS) {
      it(`${themeName}: ${fg} на ${bg} — не меньше 4.5:1`, () => {
        expect(contrastRatio(theme[fg], theme[bg])).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
})

describe('обе темы описаны целиком', () => {
  it('набор токенов совпадает', () => {
    expect(Object.keys(DARK).sort()).toEqual(Object.keys(LIGHT).sort())
  })

  it('все значения — шестизначные hex', () => {
    for (const theme of Object.values(THEMES)) {
      for (const [token, value] of Object.entries(theme)) {
        expect(value, token).toMatch(/^#[0-9A-F]{6}$/)
      }
    }
  })

  it('тёмная тема действительно темнее светлой', () => {
    expect(contrastRatio(LIGHT.bg, '#000000')).toBeGreaterThan(contrastRatio(DARK.bg, '#000000'))
  })
})

describe('перевод в CSS', () => {
  it('имя переменной собирается из имени токена', () => {
    expect(cssVar('bg')).toBe('--bg')
    expect(cssVar('bgHeader')).toBe('--bg-header')
    expect(cssVar('surfaceMuted')).toBe('--surface-muted')
    expect(cssVar('accentInk')).toBe('--accent-ink')
  })

  it('цвет переводится в тройку каналов для rgb()', () => {
    expect(toRgbTriple('#FAF6F0')).toBe('250 246 240')
    expect(toRgbTriple('#1A1714')).toBe('26 23 20')
  })
})
