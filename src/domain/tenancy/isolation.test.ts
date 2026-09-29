import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '@/lib/db'
import { listChildCatalog, searchChildCatalog, listAdminChannels, setVideoHidden, deleteManualVideo } from '@/domain/catalog/catalog-service'
import { addWatchedSeconds, getStatus, setDailyLimit } from '@/domain/timelimit/timelimit-service'

// Две семьи с ОДИНАКОВЫМИ названиями видео: если фильтр по аккаунту где-то
// потерян, совпадающие названия покажут это сразу.
let a: string
let b: string

async function makeFamily(name: string) {
  const account = await db.account.create({ data: { name } })
  await db.video.create({
    data: {
      accountId: account.id, platform: 'RUTUBE', platformVideoId: `${account.id}-1`,
      title: 'Щенячий патруль 1 серия', thumbnailUrl: '', durationSec: 60,
      embedUrl: 'https://rutube.ru/play/embed/1', sourceType: 'MANUAL',
    },
  })
  return account.id
}

beforeEach(async () => {
  // Чистим только за собой: глобальный deleteMany по этим таблицам запрещён
  // стражем — он обошёл бы accountId.
  a = await makeFamily('Семья А')
  b = await makeFamily('Семья Б')
})

describe('каталог', () => {
  it('каждая семья видит только своё видео', async () => {
    const catalogA = await listChildCatalog(a)
    const catalogB = await listChildCatalog(b)
    expect(catalogA).toHaveLength(1)
    expect(catalogB).toHaveLength(1)
    expect(catalogA[0].id).not.toBe(catalogB[0].id)
    expect(catalogA[0].accountId).toBe(a)
  })

  it('поиск по общему названию не выносит чужое', async () => {
    const found = await searchChildCatalog(a, 'щенячий')
    expect(found).toHaveLength(1)
    expect(found[0].accountId).toBe(a)
  })

  it('список источников в админке не смешивается', async () => {
    await db.channel.create({
      data: { accountId: b, platform: 'RUTUBE', kind: 'CHANNEL', platformChannelId: '1', title: 'Канал Б', thumbnailUrl: '' },
    })
    expect(await listAdminChannels(a)).toHaveLength(0)
    expect(await listAdminChannels(b)).toHaveLength(1)
  })
})

describe('изменения', () => {
  it('нельзя скрыть чужое видео', async () => {
    const [videoB] = await listChildCatalog(b)
    await setVideoHidden(a, videoB.id, true)
    const after = await db.video.findFirst({ where: { id: videoB.id, accountId: b } })
    expect(after?.hidden).toBe(false)
  })

  it('нельзя удалить чужое видео', async () => {
    const [videoB] = await listChildCatalog(b)
    await expect(deleteManualVideo(a, videoB.id)).rejects.toThrow('Видео не найдено')
    expect(await db.video.findFirst({ where: { id: videoB.id, accountId: b } })).not.toBeNull()
  })
})

describe('дневной лимит', () => {
  it('счётчики семей независимы', async () => {
    await setDailyLimit(a, 30)
    await setDailyLimit(b, 30)
    await addWatchedSeconds(a, 600)

    expect((await getStatus(a)).secondsWatched).toBe(600)
    expect((await getStatus(b)).secondsWatched).toBe(0)
  })

  it('исчерпанный лимит одной семьи не блокирует другую', async () => {
    await setDailyLimit(a, 1)
    await setDailyLimit(b, 60)
    await addWatchedSeconds(a, 120)

    expect((await getStatus(a)).blocked).toBe(true)
    expect((await getStatus(b)).blocked).toBe(false)
  })
})
