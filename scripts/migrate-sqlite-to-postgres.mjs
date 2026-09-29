// Одноразовый переезд единственной семьи из SQLite в Postgres.
//
//   node scripts/migrate-sqlite-to-postgres.mjs --sqlite ./dev.db --name "Моя семья"
//
// Целевая база должна быть пустой: это разовый переезд, а не синхронизация.
// Если в исходном файле накопились аккаунты от старых прогонов тестов, укажите
// нужный явно: --account default-account. Без этого переедут и они.
//
// Сессии НЕ переносятся: родителю нужно войти заново, а планшет один раз
// привязать в разделе «Устройства». Токена устройства у него пока нет, и
// взяться ему неоткуда.
//
// Скрипт идемпотентен: аккаунты, источники и видео сверяются по id, родители —
// по почте. Повторный запуск ничего не задваивает.
//
// Нужен better-sqlite3, который из зависимостей убран вместе с переездом:
//   npm install --no-save better-sqlite3
import 'dotenv/config'
import Database from 'better-sqlite3'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : process.argv[i + 1]
}

const sqlitePath = arg('sqlite', './dev.db')
const familyName = arg('name', 'Моя семья')
const onlyAccount = arg('account')
const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL не задана')
  process.exit(1)
}

const src = new Database(sqlitePath, { readonly: true })
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })

const rows = (sql) => src.prepare(sql).all()

// Фильтр по аккаунту применяется ко всем таблицам разом: переносим либо одну
// семью целиком, либо все, что есть в файле.
const keep = (r) => !onlyAccount || (r.accountId ?? r.id) === onlyAccount
const date = (v) => (v === null || v === undefined ? null : new Date(v))

try {
  for (const a of rows('SELECT * FROM Account').filter(keep)) {
    await db.account.upsert({
      where: { id: a.id },
      update: {},
      create: { id: a.id, name: familyName, createdAt: date(a.createdAt) ?? new Date() },
    })
  }

  for (const p of rows('SELECT * FROM Parent').filter(keep)) {
    // Ключ — почта, а не id: она и есть уникальный ключ родителя. Upsert по id
    // на повторном запуске пытался бы вставить второго родителя с той же почтой
    // и падал на ограничении.
    await db.parent.upsert({
      where: { email: p.email },
      update: {},
      create: {
        id: p.id, accountId: p.accountId, email: p.email,
        passwordHash: p.passwordHash, createdAt: date(p.createdAt) ?? new Date(),
      },
    })
  }

  for (const c of rows('SELECT * FROM Channel').filter(keep)) {
    await db.channel.upsert({
      where: { id: c.id },
      update: {},
      create: {
        id: c.id, accountId: c.accountId, platform: c.platform, kind: c.kind,
        platformChannelId: c.platformChannelId, title: c.title, thumbnailUrl: c.thumbnailUrl,
        enabled: !!c.enabled, lastSyncedAt: date(c.lastSyncedAt), addedAt: date(c.addedAt) ?? new Date(),
      },
    })
  }

  for (const v of rows('SELECT * FROM Video').filter(keep)) {
    await db.video.upsert({
      where: { id: v.id },
      update: {},
      create: {
        id: v.id, accountId: v.accountId, platform: v.platform, platformVideoId: v.platformVideoId,
        title: v.title, thumbnailUrl: v.thumbnailUrl, durationSec: v.durationSec, embedUrl: v.embedUrl,
        sourceType: v.sourceType, channelId: v.channelId, hidden: !!v.hidden,
        publishedAt: date(v.publishedAt), addedAt: date(v.addedAt) ?? new Date(),
      },
    })
  }

  for (const s of rows('SELECT * FROM Setting').filter(keep)) {
    await db.setting.upsert({
      where: { accountId: s.accountId },
      update: {},
      create: { accountId: s.accountId, dailyLimitMinutes: s.dailyLimitMinutes },
    })
  }

  for (const u of rows('SELECT * FROM DailyUsage').filter(keep)) {
    await db.dailyUsage.upsert({
      where: { accountId_date: { accountId: u.accountId, date: u.date } },
      update: {},
      create: { accountId: u.accountId, date: u.date, secondsWatched: u.secondsWatched },
    })
  }

  const where = onlyAccount ? { accountId: onlyAccount } : {}
  const counts = {
    родители: await db.parent.count({ where }),
    источники: await db.channel.count({ where }),
    видео: await db.video.count({ where }),
  }
  console.log('В целевой базе теперь:', counts)
  console.log('Дальше: войти в /admin и привязать детское устройство в разделе «Устройства».')
} finally {
  src.close()
  await db.$disconnect()
}
