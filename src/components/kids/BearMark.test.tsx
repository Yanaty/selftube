import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { BearMark } from './BearMark'
import { APP_NAME } from '@/lib/brand'

afterEach(() => cleanup())

describe('BearMark', () => {
  it('подписан именем приложения', () => {
    render(<BearMark />)
    expect(screen.getByRole('img', { name: APP_NAME })).toBeTruthy()
  })

  it('размер задаётся снаружи', () => {
    render(<BearMark size={64} />)
    const svg = screen.getByRole('img', { name: APP_NAME })
    expect(svg.getAttribute('width')).toBe('64')
    expect(svg.getAttribute('height')).toBe('64')
  })

  it('уши отделены от головы вырезом цвета плашки', () => {
    const { container } = render(<BearMark />)
    const halos = container.querySelectorAll('[data-part="ear-halo"]')
    expect(halos.length).toBe(2)
    // Вырез обязан совпадать с плашкой, иначе вместо просвета получится ободок.
    const tile = container.querySelector('[data-part="tile"]')!.getAttribute('fill')
    for (const halo of halos) expect(halo.getAttribute('fill')).toBe(tile)
  })
})
