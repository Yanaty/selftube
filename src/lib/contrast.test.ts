import { describe, it, expect } from 'vitest'
import { toChannels, relativeLuminance, contrastRatio } from './contrast'

describe('toChannels', () => {
  it('разбирает шестизначный hex', () => {
    expect(toChannels('#FAF6F0')).toEqual([250, 246, 240])
  })

  it('не различает регистр и терпит пробелы', () => {
    expect(toChannels('  #b14e38  ')).toEqual([177, 78, 56])
  })

  it('отвергает всё, что не шестизначный hex', () => {
    expect(() => toChannels('#fff')).toThrow()
    expect(() => toChannels('rgb(0,0,0)')).toThrow()
  })
})

describe('relativeLuminance', () => {
  it('у белого 1, у чёрного 0', () => {
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 5)
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 5)
  })
})

describe('contrastRatio', () => {
  it('предельное отношение чёрного и белого — 21', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 2)
  })

  it('цвет сам с собой даёт 1', () => {
    expect(contrastRatio('#B14E38', '#B14E38')).toBeCloseTo(1, 5)
  })

  it('порядок аргументов не важен', () => {
    const a = contrastRatio('#FAF6F0', '#3D3A36')
    const b = contrastRatio('#3D3A36', '#FAF6F0')
    expect(a).toBeCloseTo(b, 10)
  })
})
