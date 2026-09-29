import { db } from '@/lib/db'
import type { PlatformAdapter, PlatformVideo } from '@/domain/platform/types'
import { isVisibleToChild } from './visibility'
import { shuffle } from './shuffle'
import { seededRng } from './rng'

async function upsertVideo(
  accountId: string, v: PlatformVideo,
  sourceType: 'MANUAL' | 'CHANNEL', channelId: string | null,
) {
  return db.video.upsert({
    where: { accountId_platform_platformVideoId: { accountId, platform: v.platform, platformVideoId: v.platformVideoId } },
    update: { title: v.title, thumbnailUrl: v.thumbnailUrl, durationSec: v.durationSec, embedUrl: v.embedUrl, publishedAt: v.publishedAt },
    create: {
      accountId, platform: v.platform, platformVideoId: v.platformVideoId,
      title: v.title, thumbnailUrl: v.thumbnailUrl, durationSec: v.durationSec,
      embedUrl: v.embedUrl, sourceType, channelId, publishedAt: v.publishedAt,
    },
  })
}

export async function addVideoByUrl(accountId: string, url: string, adapter: PlatformAdapter) {
  const res = await adapter.resolve(url)
  if (res.kind !== 'video') throw new Error('Ссылка ведёт на канал или плейлист, а не на видео')
  return upsertVideo(accountId, res.video, 'MANUAL', null)
}

/**
 * Добавляет источник целиком — канал или плейлист — и все его видео.
 * Дальше источник живёт одинаково для обоих видов: синхронизируется, выключается,
 * удаляется вместе со своими видео.
 */
export async function addSourceByUrl(accountId: string, url: string, adapter: PlatformAdapter) {
  const res = await adapter.resolve(url)
  if (res.kind !== 'source') throw new Error('Ссылка ведёт на видео, а не на канал или плейлист')
  const src = res.source
  const source = await db.channel.upsert({
    where: {
      accountId_platform_kind_platformChannelId: {
        accountId, platform: src.platform, kind: src.kind, platformChannelId: src.platformSourceId,
      },
    },
    update: { title: src.title, thumbnailUrl: src.thumbnailUrl },
    create: {
      accountId, platform: src.platform, kind: src.kind,
      platformChannelId: src.platformSourceId, title: src.title, thumbnailUrl: src.thumbnailUrl,
    },
  })
  const videos = await adapter.listSourceVideos(src.kind, src.platformSourceId)
  for (const v of videos) await upsertVideo(accountId, v, 'CHANNEL', source.id)
  await db.channel.updateMany({ where: { id: source.id, accountId }, data: { lastSyncedAt: new Date() } })
  return source
}

export async function listChildCatalog(accountId: string) {
  const videos = await db.video.findMany({
    where: { accountId },
    include: { channel: true },
    orderBy: { addedAt: 'desc' },
  })
  return videos.filter((v) =>
    isVisibleToChild({
      hidden: v.hidden,
      sourceType: v.sourceType as 'MANUAL' | 'CHANNEL',
      channelEnabled: v.channel?.enabled ?? true,
    }),
  )
}

export async function searchChildCatalog(accountId: string, query: string) {
  const all = await listChildCatalog(accountId)
  const q = query.trim().toLowerCase()
  if (!q) return all
  return all.filter((v) => v.title.toLowerCase().includes(q))
}

/**
 * Страница детского каталога. Каталог вырастает до тысяч видео, а отдавать их все
 * на клиент — это и тяжёлый payload страницы, и тысячи карточек в DOM.
 *
 * Порядок случайный, но зерно приходит от клиента: пока ребёнок жмёт «Ещё»,
 * перемешивание обязано остаться тем же, иначе одни видео придут дважды, а другие
 * не придут вовсе. Результаты поиска не перемешиваются — там важнее свой порядок.
 */
export async function listChildCatalogPage(
  accountId: string,
  { seed, offset, limit, query = '' }: { seed: number; offset: number; limit: number; query?: string },
) {
  const trimmed = query.trim()
  const all = trimmed ? await searchChildCatalog(accountId, trimmed) : await listChildCatalog(accountId)
  const ordered = trimmed ? all : shuffle(all, seededRng(seed))
  return {
    total: all.length,
    items: ordered.slice(offset, offset + limit).map((v) => ({
      id: v.id,
      title: v.title,
      thumbnailUrl: v.thumbnailUrl,
    })),
  }
}

/**
 * Скрыть или вернуть видео. Скрытие — основной инструмент для видео из каналов и
 * плейлистов: удалять их бессмысленно, ближайшая синхронизация скачает их заново,
 * а флаг hidden синк не трогает намеренно.
 */
export async function setVideoHidden(accountId: string, videoId: string, hidden: boolean) {
  await db.video.updateMany({ where: { id: videoId, accountId }, data: { hidden } })
}

export async function hideVideo(accountId: string, videoId: string) {
  await setVideoHidden(accountId, videoId, true)
}

/**
 * Удаляет видео, добавленное вручную. Для видео из источника удаление запрещено:
 * оно вернулось бы при следующей синхронизации, и родитель решил бы, что фильтр
 * не работает. Для них есть скрытие.
 */
export async function deleteManualVideo(accountId: string, videoId: string) {
  const video = await db.video.findFirst({ where: { id: videoId, accountId } })
  if (!video) throw new Error('Видео не найдено')
  if (video.sourceType !== 'MANUAL') {
    throw new Error('Это видео из канала или плейлиста — его можно только скрыть')
  }
  // deleteMany, а не delete: страж арендатора требует accountId прямо в запросе,
  // а не «проверено строкой выше».
  await db.video.deleteMany({ where: { id: video.id, accountId } })
}

export async function listAdminChannels(accountId: string) {
  return db.channel.findMany({
    where: { accountId },
    orderBy: { addedAt: 'desc' },
    include: { _count: { select: { videos: true } } },
  })
}

export async function listAdminManualVideos(accountId: string) {
  return db.video.findMany({ where: { accountId, sourceType: 'MANUAL' }, orderBy: { addedAt: 'desc' } })
}

export async function getAdminSource(accountId: string, sourceId: string) {
  return db.channel.findFirst({ where: { id: sourceId, accountId } })
}

/**
 * Видео одного источника для админки — со скрытыми вместе, иначе спрятанную серию
 * не вернуть обратно.
 *
 * Фильтрация по названию идёт в JS, а не в SQL: LIKE в SQLite различает регистр
 * кириллицы, и поиск по «ЩЕНЯЧИЙ» ничего бы не нашёл. Источник даже на несколько
 * тысяч видео читается за десятки миллисекунд.
 */
export async function listAdminSourceVideos(
  accountId: string,
  sourceId: string,
  { offset, limit, query = '' }: { offset: number; limit: number; query?: string },
) {
  const q = query.trim()
  // mode: 'insensitive' в Postgres знает регистр кириллицы — раньше из-за SQLite
  // приходилось вычитывать источник целиком и фильтровать в JS.
  const where = {
    accountId,
    channelId: sourceId,
    ...(q ? { title: { contains: q, mode: 'insensitive' as const } } : {}),
  }

  const [total, hidden, items] = await Promise.all([
    db.video.count({ where }),
    db.video.count({ where: { ...where, hidden: true } }),
    db.video.findMany({
      where,
      orderBy: [{ publishedAt: 'desc' }, { addedAt: 'desc' }],
      skip: offset,
      take: limit,
    }),
  ])

  return { total, hidden, items }
}

/**
 * Массово скрыть или вернуть найденное внутри источника: в канале на тысячу видео
 * отсеивать по одному невозможно.
 *
 * Запрос обязателен намеренно — иначе одним кликом скрывался бы весь канал.
 * Возвращает число реально изменённых видео (те, что уже в нужном состоянии, не
 * считаются).
 */
export async function setFoundVideosHidden(
  accountId: string,
  sourceId: string,
  { query, hidden }: { query: string; hidden: boolean },
): Promise<number> {
  const q = query.trim()
  if (!q) throw new Error('Массовое скрытие работает только по поисковому запросу')

  const result = await db.video.updateMany({
    where: {
      accountId,
      channelId: sourceId,
      hidden: !hidden,
      title: { contains: q, mode: 'insensitive' },
    },
    data: { hidden },
  })
  return result.count
}

export async function deleteChannel(accountId: string, channelId: string) {
  await db.video.deleteMany({ where: { accountId, channelId } })
  await db.channel.deleteMany({ where: { id: channelId, accountId } })
}
