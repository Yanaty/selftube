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

import { readFileSync } from 'node:fs'

describe('офлайн-страница в sw.js не разошлась с константой', () => {
  const sw = readFileSync('public/sw.js', 'utf8')

  it('название в <title> совпадает с APP_NAME', () => {
    const titles = [...sw.matchAll(/<title>([^<]+)<\/title>/g)].map((m) => m[1])
    expect(titles.length).toBeGreaterThan(0)
    for (const t of titles) expect(t).toBe(APP_NAME)
  })

  it('подпись знака совпадает с APP_NAME', () => {
    const labels = [...sw.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1])
    expect(labels.length).toBeGreaterThan(0)
    for (const l of labels) expect(l).toBe(APP_NAME)
  })

  it('от монстр-трака не осталось следов', () => {
    expect(sw).not.toContain('#2a8ef0')
    expect(sw).not.toContain('#fffbeb')
  })

  it('офлайн-страница покрашена палитрой', () => {
    expect(sw).toContain(LIGHT.bg)
    expect(sw).toContain(LIGHT.ink)
  })
})
