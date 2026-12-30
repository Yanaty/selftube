// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { middleware } from './middleware'
import { POST as logout } from './app/admin/logout/route'

vi.mock('next/headers', () => ({
  cookies: () => ({ get: () => undefined, delete: vi.fn() }),
}))

afterEach(() => vi.unstubAllEnvs())

describe('Перенаправления за обратным прокси', () => {
  it.each([
    ['/', '/pair'],
    ['/admin', '/admin/login'],
    ['/admin/settings', '/admin/login'],
  ])('использует публичный адрес для %s', (path, target) => {
    vi.stubEnv('APP_URL', 'https://family.example.com/')
    const request = new NextRequest('http://localhost:3000' + path)
    const response = middleware(request)
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('https://family.example.com' + target)
  })

  it('после выхода открывает форму входа методом GET', async () => {
    vi.stubEnv('APP_URL', 'https://family.example.com')
    const request = new NextRequest('http://localhost:3000/admin/logout', { method: 'POST' })
    expect(middleware(request).headers.get('x-middleware-next')).toBe('1')
    const response = await logout(request)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('https://family.example.com/admin/login')
  })

  it('без APP_URL сохраняет локальный порт', () => {
    vi.stubEnv('APP_URL', undefined)
    const response = middleware(new NextRequest('http://localhost:3010/admin'))
    expect(response.headers.get('location')).toBe('http://localhost:3010/admin/login')
  })
})
