import { describe, it, expect } from 'vitest'
import { mentionsAccountId, guardArgs, TENANT_MODELS } from './tenant-guard'

describe('mentionsAccountId', () => {
  it('находит ключ на верхнем уровне', () => {
    expect(mentionsAccountId({ accountId: 'a1' })).toBe(true)
  })

  it('находит ключ внутри составного ключа', () => {
    // Именно так выглядит where у upsert видео.
    expect(
      mentionsAccountId({
        accountId_platform_platformVideoId: { accountId: 'a1', platform: 'RUTUBE', platformVideoId: 'v' },
      }),
    ).toBe(true)
  })

  it('находит ключ внутри массива AND', () => {
    expect(mentionsAccountId({ AND: [{ hidden: false }, { accountId: 'a1' }] })).toBe(true)
  })

  it('не находит там, где его нет', () => {
    expect(mentionsAccountId({ id: 'v1' })).toBe(false)
    expect(mentionsAccountId(undefined)).toBe(false)
    expect(mentionsAccountId(null)).toBe(false)
  })
})

describe('guardArgs', () => {
  it('пропускает запрос к таблице семьи с accountId', () => {
    expect(() => guardArgs('Video', 'findMany', { where: { accountId: 'a1' } })).not.toThrow()
  })

  it('роняет запрос к таблице семьи без accountId', () => {
    expect(() => guardArgs('Video', 'delete', { where: { id: 'v1' } })).toThrow(/accountId/)
  })

  it('засчитывает accountId в data, а не только в where', () => {
    expect(() => guardArgs('DailyUsage', 'create', { data: { accountId: 'a1', date: '2026-01-01' } })).not.toThrow()
  })

  it('засчитывает accountId в create и update у upsert', () => {
    expect(() =>
      guardArgs('Channel', 'upsert', {
        where: { id: 'c1' },
        create: { accountId: 'a1', title: 'x' },
        update: { title: 'x' },
      }),
    ).not.toThrow()
  })

  it('не трогает таблицы вне правила', () => {
    // Их и ищут не по аккаунту: сессию по хешу токена, родителя по почте.
    expect(() => guardArgs('Session', 'findUnique', { where: { tokenHash: 'h' } })).not.toThrow()
    expect(() => guardArgs('Parent', 'findUnique', { where: { email: 'a@b.c' } })).not.toThrow()
    expect(() => guardArgs('Account', 'count', {})).not.toThrow()
    expect(() => guardArgs('Device', 'findUnique', { where: { tokenHash: 'h' } })).not.toThrow()
  })

  it('под правилом ровно четыре таблицы с данными семьи', () => {
    expect([...TENANT_MODELS].sort()).toEqual(['Channel', 'DailyUsage', 'Setting', 'Video'])
  })
})
