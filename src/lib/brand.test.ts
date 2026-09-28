import { describe, it, expect } from 'vitest'
import { APP_NAME, APP_DESCRIPTION } from './brand'
import { LIGHT } from './palette'
import manifest from '../../app/manifest'

describe('манифест собирается из константы', () => {
  const m = manifest()

  it('имя и короткое имя — это APP_NAME', () => {
    expect(m.name).toBe(APP_NAME)
    expect(m.short_name).toBe(APP_NAME)
  })

  it('описание — это APP_DESCRIPTION', () => {
    expect(m.description).toBe(APP_DESCRIPTION)
  })

  it('цвета берутся из палитры, а не вписаны руками', () => {
    expect(m.background_color).toBe(LIGHT.bg)
    expect(m.theme_color).toBe(LIGHT.accent)
  })

  it('приложение остаётся устанавливаемым', () => {
    expect(m.display).toBe('standalone')
    expect(m.start_url).toBe('/')
    expect(m.scope).toBe('/')
  })

  it('оба размера иконки объявлены и для any, и для maskable', () => {
    // Типы Next не принимают "any maskable" одной строкой, поэтому каждый файл
    // объявляется дважды.
    const icons = m.icons ?? []
    for (const size of ['192x192', '512x512']) {
      const forSize = icons.filter((i) => i.sizes === size)
      expect(forSize.map((i) => i.purpose).sort()).toEqual(['any', 'maskable'])
    }
  })
})
