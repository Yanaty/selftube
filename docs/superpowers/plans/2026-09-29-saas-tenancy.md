# SaaS B1: аренда и доступ — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Научить приложение обслуживать много семей: каждый запрос знает свой аккаунт, детское устройство привязывается кодом и получает собственный токен, данные лежат в Postgres.

**Architecture:** Общая схема с колонкой `accountId`; от пропущенного фильтра защищает расширение Prisma, которое роняет запрос к таблицам семьи без `accountId`. Две независимые сессии с разными правами: родительская (админка) и устройства (только детская часть). Оба токена хранятся хешами, в куке живёт секрет.

**Tech Stack:** Next.js 14 (App Router), TypeScript, Prisma 7 + Postgres (`@prisma/adapter-pg`), Vitest, bcryptjs.

**Spec:** `docs/superpowers/specs/2026-09-29-saas-tenancy-design.md`

---

## Перед началом

**Нужен запущенный Docker.** Тесты с первой же задачи ходят в настоящий
Postgres. На машине разработки Docker установлен, но на момент написания плана не
запущен — подними Docker Desktop, иначе задача 1 остановится на первом же шаге.

**Ветка:** `saas-tenancy`, она уже создана, в ней лежит коммит со спеком.

**Порядок.** Задача 1 переводит проект на Postgres, ничего не добавляя: её цель —
вернуть 217 существующих тестов в зелёное на новой СУБД. Всё остальное строится
сверху. Задачи 2–5 — механизмы (токены, страж, коды, устройства), 6–9 —
подключение к интерфейсу, 10–13 — эксплуатация и переезд.

## Структура файлов

**Создаются:**

| Файл | Ответственность |
|---|---|
| `docker-compose.test.yml` | Postgres для тестов и локальной разработки |
| `src/lib/tokens.ts` | выпуск и хеширование секретов кук |
| `src/lib/tenant-guard.ts` | расширение Prisma: запрет запросов без `accountId` |
| `src/lib/pairing-code.ts` | чистая логика кода привязки (алфавит, генерация, нормализация) |
| `src/domain/devices/device-service.ts` | коды привязки и устройства: выдача, погашение, отзыв |
| `app/pair/page.tsx`, `app/pair/PairForm.tsx`, `app/pair/actions.ts` | экран привязки |
| `app/admin/(dashboard)/devices/page.tsx`, `.../devices/actions.ts` | раздел «Устройства» |
| `scripts/create-account.mjs` | заведение семьи |
| `scripts/migrate-sqlite-to-postgres.mjs` | одноразовый переезд данных |
| `src/domain/tenancy/isolation.test.ts` | главный тест спека: две семьи не видят друг друга |

**Переписываются:** `prisma/schema.prisma`, `src/lib/db.ts`, `src/lib/auth.ts`,
`src/lib/account.ts`, `middleware.ts`, `prisma/seed.mjs`, `docker-compose.yml`,
`Dockerfile`, `.github/workflows/ci.yml`.

**Правятся точечно:** `src/lib/auth-constants.ts`, `src/domain/catalog/catalog-service.ts`,
`src/domain/sync/sync-service.ts`, `src/components/kids/KidsLogo.tsx`,
`app/admin/(dashboard)/layout.tsx`, `vitest.config.ts`, `package.json`,
`.env.example`, `.env.deploy.example`, `README.md`.

---

## Task 1: Переезд на Postgres

Ничего не добавляем. Цель — те же 217 тестов, но против Postgres.

**Files:**
- Create: `docker-compose.test.yml`
- Modify: `prisma/schema.prisma`, `src/lib/db.ts`, `prisma/seed.mjs`, `package.json`, `.env`, `.env.example`, `vitest.config.ts`, `.github/workflows/ci.yml`

- [ ] **Step 1: Поднять Postgres для разработки и тестов**

Создай `docker-compose.test.yml`:

```yaml
# Postgres для локальной разработки и тестов. К боевому docker-compose.yml
# отношения не имеет: там своя база со своим томом.
#
#   docker compose -f docker-compose.test.yml up -d
#
services:
  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: selftube
      POSTGRES_PASSWORD: selftube
      POSTGRES_DB: selftube_dev
    ports:
      - "5433:5432"
    volumes:
      - dev-db:/var/lib/postgresql/data

volumes:
  dev-db:
```

Порт 5433, а не 5432: на машине разработчика уже может стоять свой Postgres, и
конфликт портов даёт невнятную ошибку подключения.

Run: `docker compose -f docker-compose.test.yml up -d`
Expected: `Container selftube-postgres-1  Started`

Проверь, что база отвечает:
Run: `docker compose -f docker-compose.test.yml exec postgres pg_isready -U selftube`
Expected: `accepting connections`

- [ ] **Step 2: Переключить схему на Postgres**

В `prisma/schema.prisma` замени блок `datasource`:

```prisma
datasource db {
  provider = "postgresql"
}
```

- [ ] **Step 3: Поменять адаптер**

Run: `npm install @prisma/adapter-pg pg && npm uninstall @prisma/adapter-better-sqlite3 better-sqlite3`

Перепиши `src/lib/db.ts`:

```ts
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

/**
 * Строка подключения обязательна. Раньше здесь стоял запасной вариант
 * `file:./dev.db`, и приложение молча поднималось на пустой локальной базе,
 * если переменная не доехала. С общей базой всех семей такая тишина опаснее
 * падения.
 */
function databaseUrl(): string {
  const url = process.env.DATABASE_URL
  if (!url || url.trim() === '') {
    throw new Error('DATABASE_URL не задана — проверьте .env')
  }
  return url
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

// PrismaPg принимает строку подключения или pg.PoolConfig ПЕРВЫМ позиционным
// аргументом. У прежнего адаптера SQLite форма была другой ({ url: … }) —
// не копируйте её по памяти.
export const db =
  globalForPrisma.prisma ?? new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl() }) })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
```

- [ ] **Step 4: Поправить сид**

В `prisma/seed.mjs` замени первые строки подключения:

```js
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import bcrypt from 'bcryptjs'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL не задана')
  process.exit(1)
}
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
```

Остальное тело `main()` не трогай — оно станет dev-only в задаче 13.

- [ ] **Step 5: Прописать строку подключения**

В `.env` и `.env.example`:

```
DATABASE_URL=postgresql://selftube:selftube@localhost:5433/selftube_dev
```

- [ ] **Step 6: Создать первую миграцию**

`prisma.config.mjs` уже объявляет каталог миграций, отдельной настройки не нужно.

Run: `npx prisma migrate dev --name init`
Expected: создаётся `prisma/migrations/<метка>_init/migration.sql`, схема
применяется, клиент перегенерируется.

- [ ] **Step 7: Заменить `db:push` на миграции в package.json**

В `scripts` замени строку `"db:push": "prisma db push"` на:

```json
    "db:migrate": "prisma migrate dev",
    "db:deploy": "prisma migrate deploy",
```

- [ ] **Step 8: Обновить комментарий в vitest.config.ts**

Причина запрета параллелизма поменялась — блокировок SQLite больше нет:

```ts
  // fileParallelism отключён: тестовые файлы делят одну базу и чистят её между
  // прогонами, параллельные воркеры затирали бы данные друг друга.
  test: { environment: 'jsdom', globals: true, fileParallelism: false },
```

- [ ] **Step 9: Обновить CI**

В `.github/workflows/ci.yml` замени блок `env` и добавь сервис:

```yaml
jobs:
  check:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_USER: selftube
          POSTGRES_PASSWORD: selftube
          POSTGRES_DB: selftube_test
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
    env:
      DATABASE_URL: postgresql://selftube:selftube@localhost:5432/selftube_test
```

И замени шаг `- run: npx prisma db push` на:

```yaml
      - run: npx prisma migrate deploy
```

- [ ] **Step 10: Прогнать всё**

Run: `npm test`
Expected: PASS, 217 тестов.

Если падают тесты, писавшие в базу, — смотри на сообщение Prisma: скорее всего
не применены миграции. `npx prisma migrate deploy` и повтори.

Run: `npx tsc --noEmit && npm run build`
Expected: чисто, сборка проходит.

- [ ] **Step 11: Коммит**

```bash
git add -A
git commit -m "feat(db): move from SQLite to Postgres with versioned migrations"
```

---

## Task 2: Токены хранятся хешами

Сейчас `Session.id` — это и есть сырой токен из куки. В базе со всеми семьями
дамп означает угон всех живых сессий.

**Files:**
- Create: `src/lib/tokens.ts`, `src/lib/tokens.test.ts`
- Modify: `prisma/schema.prisma`, `src/lib/auth.ts`, `src/lib/auth.test.ts`

- [ ] **Step 1: Написать падающий тест**

Создай `src/lib/tokens.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { newToken, hashToken } from './tokens'

describe('newToken', () => {
  it('выдаёт разные значения', () => {
    expect(newToken()).not.toBe(newToken())
  })

  it('достаточно длинный, чтобы не перебирался', () => {
    // 32 байта в base64url — 43 символа.
    expect(newToken().length).toBeGreaterThanOrEqual(43)
  })

  it('пригоден для куки: только безопасные символы', () => {
    for (let i = 0; i < 20; i++) expect(newToken()).toMatch(/^[A-Za-z0-9_-]+$/)
  })
})

describe('hashToken', () => {
  it('одно и то же значение хешируется одинаково', () => {
    expect(hashToken('abc')).toBe(hashToken('abc'))
  })

  it('разные значения дают разные хеши', () => {
    expect(hashToken('abc')).not.toBe(hashToken('abd'))
  })

  it('по хешу не виден исходный токен', () => {
    const token = newToken()
    expect(hashToken(token)).not.toContain(token)
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/)
  })
})
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run src/lib/tokens.test.ts`
Expected: FAIL — `Failed to resolve import "./tokens"`.

- [ ] **Step 3: Написать модуль**

Создай `src/lib/tokens.ts`:

```ts
import { createHash, randomBytes } from 'node:crypto'

/**
 * Секреты кук: родительская сессия и токен устройства.
 *
 * В базе лежит только хеш. Соль здесь не нужна и даже вредна: токен — это 256
 * бит случайности, словарём его не берут, а по солёному хешу пришлось бы искать
 * перебором всех строк вместо поиска по индексу.
 */

export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
```

- [ ] **Step 4: Запустить и убедиться, что проходит**

Run: `npx vitest run src/lib/tokens.test.ts`
Expected: PASS, 6 тестов.

- [ ] **Step 5: Добавить `tokenHash` в схему**

В `prisma/schema.prisma` замени модель `Session`:

```prisma
model Session {
  // id — обычный идентификатор строки. Секрет живёт в куке, а здесь лежит только
  // его sha256: дамп базы не должен отдавать живые сессии.
  id        String   @id @default(cuid())
  tokenHash String   @unique
  parentId  String
  expiresAt DateTime
  parent    Parent   @relation(fields: [parentId], references: [id], onDelete: Cascade)
}
```

Run: `npx prisma migrate dev --name session_token_hash`
Expected: миграция создана и применена.

- [ ] **Step 6: Перевести auth.ts на хеши**

В `src/lib/auth.ts` удали функцию `newSessionToken` и замени три функции:

```ts
import { db } from './db'
import bcrypt from 'bcryptjs'
import { newToken, hashToken } from './tokens'
import { SESSION_COOKIE } from './auth-constants'

const SESSION_TTL_DAYS = 30

export async function createSession(parentId: string): Promise<string> {
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 864e5)
  const token = newToken()
  await db.session.create({ data: { tokenHash: hashToken(token), parentId, expiresAt } })
  // Наружу отдаётся секрет, в базе остался только его хеш.
  return token
}

export async function getParentBySession(token: string) {
  if (!token) return null
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { parent: true },
  })
  if (!session) return null
  if (session.expiresAt < new Date()) {
    await db.session.delete({ where: { id: session.id } }).catch(() => {})
    return null
  }
  return session.parent
}

export async function destroySession(token: string) {
  await db.session.deleteMany({ where: { tokenHash: hashToken(token) } })
}
```

Функция `setParentPassword` принимает `keepSessionId` — теперь ей удобнее
принимать сам токен, потому что вызывающий код читает его из куки:

```ts
/**
 * Меняет пароль и выкидывает все прочие сессии: если пароль меняют из-за того,
 * что он утёк, чужой вход должен оборваться.
 */
export async function setParentPassword(parentId: string, password: string, keepToken?: string) {
  await db.parent.update({ where: { id: parentId }, data: { passwordHash: await bcrypt.hash(password, 10) } })
  await db.session.deleteMany({
    where: keepToken ? { parentId, NOT: { tokenHash: hashToken(keepToken) } } : { parentId },
  })
}
```

Вызов в `app/admin/(dashboard)/settings/actions.ts` уже передаёт значение куки
(`cookies().get(SESSION_COOKIE)?.value`), то есть именно токен — менять там
ничего не нужно, но проверь глазами, что это так.

- [ ] **Step 7: Поправить тесты auth**

В `src/lib/auth.test.ts` убери `newSessionToken` из импорта — функции больше нет.
Затем замени блок `describe('токен сессии', …)` целиком на:

```ts
describe('токен сессии', () => {
  it('криптослучайный, а не предсказуемый идентификатор', () => {
    const a = newToken()
    const b = newToken()
    expect(a).not.toBe(b)
    // 32 байта в base64url — 43 символа; cuid был бы короче и предсказуем.
    expect(a.length).toBeGreaterThanOrEqual(43)
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/)
  })

  it('в базе лежит хеш, а не сам токен', async () => {
    const p = await verifyParent(EMAIL, 'secret123')
    const token = await createSession(p!.id)

    const rows = await db.session.findMany({ where: { parentId: p!.id } })
    expect(rows).toHaveLength(1)
    expect(rows[0].tokenHash).toBe(hashToken(token))
    // Самое важное: сырого токена в строке нет ни в одном поле.
    expect(JSON.stringify(rows[0])).not.toContain(token)
  })

  it('по выданному токену родитель находится', async () => {
    const p = await verifyParent(EMAIL, 'secret123')
    const token = await createSession(p!.id)
    expect((await getParentBySession(token))?.id).toBe(p!.id)
  })
})
```

И добавь импорт в шапку файла:

```ts
import { newToken, hashToken } from './tokens'
```

`EMAIL` и `verifyParent` в этом файле уже есть — фикстура заводит родителя в
`beforeEach`.

- [ ] **Step 8: Прогнать тесты**

Run: `npm test`
Expected: PASS.

- [ ] **Step 9: Коммит**

```bash
git add -A
git commit -m "feat(auth): store session tokens hashed"
```

---

## Task 3: Страж арендатора

**Files:**
- Create: `src/lib/tenant-guard.ts`, `src/lib/tenant-guard.test.ts`
- Modify: `src/lib/db.ts`, `src/domain/catalog/catalog-service.ts`, `src/domain/sync/sync-service.ts`

- [ ] **Step 1: Написать падающий тест**

Создай `src/lib/tenant-guard.test.ts`:

```ts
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
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run src/lib/tenant-guard.test.ts`
Expected: FAIL — `Failed to resolve import "./tenant-guard"`.

- [ ] **Step 3: Написать страж**

Создай `src/lib/tenant-guard.ts`:

```ts
/**
 * Запрет на запросы к данным семьи без accountId.
 *
 * Дисциплина «не забудь фильтр» не выдерживает дистанции, а цена одной забытой
 * проверки здесь — показать одной семье каталог другой. Поэтому запрет сделан
 * механизмом: запрос без accountId падает, а не проходит незамеченным.
 *
 * Под правилом только таблицы, которые хранят данные семьи. Остальные выведены
 * осознанно, потому что их и ищут не по аккаунту: Session и Device — по хешу
 * токена, PairingCode — по коду, Parent — по почте при входе, Account — по id.
 */

export const TENANT_MODELS = new Set(['Video', 'Channel', 'Setting', 'DailyUsage'])

const MAX_DEPTH = 6

export function mentionsAccountId(value: unknown, depth = 0): boolean {
  if (depth > MAX_DEPTH || value === null || typeof value !== 'object') return false
  if (Array.isArray(value)) return value.some((item) => mentionsAccountId(item, depth + 1))
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (key === 'accountId') return true
    if (mentionsAccountId(nested, depth + 1)) return true
  }
  return false
}

export function guardArgs(model: string | undefined, operation: string, args: unknown): void {
  if (!model || !TENANT_MODELS.has(model)) return
  const a = (args ?? {}) as Record<string, unknown>
  if (
    mentionsAccountId(a.where) ||
    mentionsAccountId(a.data) ||
    mentionsAccountId(a.create) ||
    mentionsAccountId(a.update)
  ) {
    return
  }
  throw new Error(
    `Запрос ${model}.${operation} без accountId. Данные одной семьи могли уехать другой — ` +
      'добавьте accountId в where или data.',
  )
}
```

- [ ] **Step 4: Запустить и убедиться, что проходит**

Run: `npx vitest run src/lib/tenant-guard.test.ts`
Expected: PASS, 11 тестов.

- [ ] **Step 5: Подключить страж к клиенту**

В `src/lib/db.ts` оберни клиент. Полный файл:

```ts
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { guardArgs } from './tenant-guard'

function databaseUrl(): string {
  const url = process.env.DATABASE_URL
  if (!url || url.trim() === '') {
    throw new Error('DATABASE_URL не задана — проверьте .env')
  }
  return url
}

function createClient() {
  // PrismaPg принимает строку подключения или pg.PoolConfig ПЕРВЫМ позиционным
  // аргументом. У прежнего адаптера SQLite форма была другой ({ url: … }).
  const base = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl() }) })
  return base.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          guardArgs(model, operation, args)
          return query(args)
        },
      },
    },
  })
}

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient> }

export const db = globalForPrisma.prisma ?? createClient()
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
```

- [ ] **Step 6: Найти места, которые страж уронит**

Run: `npm test`
Expected: FAIL — падения в тестах каталога и синхронизации с сообщением
«без accountId». Это ожидаемо: страж нашёл три места, полагавшихся на проверку
строкой выше.

- [ ] **Step 7: Починить три места**

В `src/domain/catalog/catalog-service.ts`, функция `deleteManualVideo`:

```ts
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
```

Там же, в конце `addSourceByUrl`:

```ts
  await db.channel.updateMany({ where: { id: source.id, accountId }, data: { lastSyncedAt: new Date() } })
  return source
```

В `src/domain/sync/sync-service.ts`, в конце `syncChannel`:

```ts
  await db.channel.updateMany({ where: { id: channel.id, accountId }, data: { lastSyncedAt: new Date() } })
  return { synced: videos.length }
```

- [ ] **Step 8: Прогнать тесты**

Run: `npm test`
Expected: PASS, 228 тестов (217 прежних + 11 новых).

- [ ] **Step 9: Коммит**

```bash
git add -A
git commit -m "feat(tenancy): reject queries to family data without accountId"
```

---

## Task 4: Код привязки

Чистая логика без базы: алфавит, генерация, нормализация ввода.

**Files:**
- Create: `src/lib/pairing-code.ts`, `src/lib/pairing-code.test.ts`

- [ ] **Step 1: Написать падающий тест**

Создай `src/lib/pairing-code.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { CODE_ALPHABET, CODE_LENGTH, generateCode, normalizeCode, isWellFormed } from './pairing-code'

describe('алфавит', () => {
  it('не содержит похожих друг на друга знаков', () => {
    for (const c of ['0', 'O', '1', 'I', 'L']) {
      expect(CODE_ALPHABET, `${c} путается при наборе`).not.toContain(c)
    }
  })

  it('достаточно велик, чтобы код не перебирался', () => {
    // 31^6 — около 887 миллионов против миллиона у шестизначного числа.
    expect(CODE_ALPHABET.length ** CODE_LENGTH).toBeGreaterThan(100_000_000)
  })
})

describe('generateCode', () => {
  it('нужной длины и только из алфавита', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateCode()
      expect(code).toHaveLength(CODE_LENGTH)
      for (const ch of code) expect(CODE_ALPHABET).toContain(ch)
    }
  })

  it('не повторяется', () => {
    const seen = new Set(Array.from({ length: 200 }, () => generateCode()))
    expect(seen.size).toBeGreaterThan(190)
  })

  it('берёт символы через переданный источник случайности', () => {
    expect(generateCode(() => 0)).toBe(CODE_ALPHABET[0].repeat(CODE_LENGTH))
  })
})

describe('normalizeCode', () => {
  it('приводит к верхнему регистру', () => {
    expect(normalizeCode('abcdef')).toBe('ABCDEF')
  })

  it('выкидывает пробелы и дефисы, которыми родитель делит код', () => {
    expect(normalizeCode(' abc-def ')).toBe('ABCDEF')
  })
})

describe('isWellFormed', () => {
  it('принимает правильный код', () => {
    expect(isWellFormed(generateCode())).toBe(true)
  })

  it('отвергает короткий, длинный и с чужими знаками', () => {
    expect(isWellFormed('ABC')).toBe(false)
    expect(isWellFormed('ABCDEFG')).toBe(false)
    expect(isWellFormed('ABCDE0')).toBe(false)
  })
})
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run src/lib/pairing-code.test.ts`
Expected: FAIL — модуль не разрешается.

- [ ] **Step 3: Написать модуль**

Создай `src/lib/pairing-code.ts`:

```ts
import { randomInt } from 'node:crypto'

/**
 * Код привязки детского устройства.
 *
 * Алфавит без похожих знаков: родитель диктует код вслух или переписывает с
 * одного экрана на другой, и пара O/0 стоит дороже, чем четыре выброшенных
 * символа. Остаётся 31 знак, то есть около 887 миллионов шестизначных кодов —
 * против миллиона у шестизначного числа, которое подбирается за вечер.
 */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6

/**
 * Источник случайности по умолчанию — crypto, а не Math.random: это секрет, а
 * не игральная кость. Параметр существует ради тестов.
 */
export function generateCode(pick: (maxExclusive: number) => number = randomInt): string {
  let code = ''
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[pick(CODE_ALPHABET.length)]
  return code
}

/** Родитель набирает как удобно: строчными, с пробелом или дефисом посередине. */
export function normalizeCode(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase()
}

export function isWellFormed(code: string): boolean {
  if (code.length !== CODE_LENGTH) return false
  return [...code].every((ch) => CODE_ALPHABET.includes(ch))
}
```

- [ ] **Step 4: Запустить и убедиться, что проходит**

Run: `npx vitest run src/lib/pairing-code.test.ts`
Expected: PASS, 8 тестов.

- [ ] **Step 5: Коммит**

```bash
git add src/lib/pairing-code.ts src/lib/pairing-code.test.ts
git commit -m "feat(pairing): add the pairing code alphabet and generator"
```

---

## Task 5: Устройства и коды в базе

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `src/domain/devices/device-service.ts`, `src/domain/devices/device-service.test.ts`

- [ ] **Step 1: Добавить модели**

В `prisma/schema.prisma` добавь две модели и допиши связи:

```prisma
model Device {
  id         String    @id @default(cuid())
  accountId  String
  name       String
  // В базе только хеш; секрет живёт в куке устройства.
  tokenHash  String    @unique
  createdAt  DateTime  @default(now())
  lastSeenAt DateTime?
  revokedAt  DateTime?
  account    Account   @relation(fields: [accountId], references: [id], onDelete: Cascade)

  @@index([accountId])
}

model PairingCode {
  code      String    @id
  accountId String
  createdAt DateTime  @default(now())
  expiresAt DateTime
  usedAt    DateTime?
  account   Account   @relation(fields: [accountId], references: [id], onDelete: Cascade)

  @@index([accountId])
}
```

В модель `Account` добавь имя семьи и обратные связи:

```prisma
model Account {
  id           String        @id @default(cuid())
  name         String
  createdAt    DateTime      @default(now())
  parents      Parent[]
  channels     Channel[]
  videos       Video[]
  setting      Setting?
  usage        DailyUsage[]
  devices      Device[]
  pairingCodes PairingCode[]
}
```

Поле `name` обязательное, а строка в базе уже есть. Миграция создаст колонку со
значением по умолчанию, чтобы не упасть:

Run: `npx prisma migrate dev --name devices_and_pairing`

Когда Prisma спросит про значение для существующих строк, укажи `Моя семья`.

- [ ] **Step 2: Починить создание аккаунтов в тестах и сиде**

`name` обязателен, а шесть мест создают аккаунт без него — после миграции они
перестанут компилироваться. Добавь имя в каждом:

| Файл | Строка | Имя |
|---|---|---|
| `src/lib/auth.test.ts` | `db.account.upsert(… create: { id: ACC })` | `'Семья auth-теста'` |
| `src/lib/account.test.ts` | то же | `'Семья резолвера'` |
| `src/domain/timelimit/timelimit-service.test.ts` | то же | `'Семья лимитов'` |
| `src/domain/catalog/catalog-service.test.ts` | то же | `'Семья каталога'` |
| `src/domain/sync/sync-service.test.ts` | то же | `'Семья синхронизации'` |
| `app/api/heartbeat/route.test.ts` | то же | `'Семья пульса'` |
| `prisma/seed.mjs` | `create: { id: 'default-account' }` | `'Тестовая семья'` |

Образец правки:

```ts
await db.account.upsert({ where: { id: ACC }, update: {}, create: { id: ACC, name: 'Семья auth-теста' } })
```

`src/lib/account.test.ts` и `app/api/heartbeat/route.test.ts` будут переписаны
целиком в задаче 6 — там достаточно, чтобы они компилировались.

Run: `npx tsc --noEmit`
Expected: чисто.

- [ ] **Step 3: Написать падающий тест**

Создай `src/domain/devices/device-service.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '@/lib/db'
import { hashToken } from '@/lib/tokens'
import {
  createPairingCode,
  redeemPairingCode,
  getDeviceByToken,
  listDevices,
  revokeDevice,
  pairDeviceDirectly,
  PAIRING_TTL_MS,
} from './device-service'

let accountId: string

beforeEach(async () => {
  await db.device.deleteMany({})
  await db.pairingCode.deleteMany({})
  const account = await db.account.create({ data: { name: 'Тестовая семья' } })
  accountId = account.id
})

describe('createPairingCode', () => {
  it('выдаёт код со сроком жизни', async () => {
    const before = Date.now()
    const { code, expiresAt } = await createPairingCode(accountId)
    expect(code).toHaveLength(6)
    expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before + PAIRING_TTL_MS - 1000)
  })
})

describe('redeemPairingCode', () => {
  it('обменивает код на токен устройства', async () => {
    const { code } = await createPairingCode(accountId)
    const result = await redeemPairingCode(code, 'Планшет Миши')
    expect(result).not.toBeNull()

    const device = await getDeviceByToken(result!.token)
    expect(device?.accountId).toBe(accountId)
    expect(device?.name).toBe('Планшет Миши')
  })

  it('в базе лежит хеш токена, а не сам токен', async () => {
    const { code } = await createPairingCode(accountId)
    const { token } = (await redeemPairingCode(code, 'Планшет'))!
    const rows = await db.device.findMany({ where: { accountId } })
    expect(rows[0].tokenHash).toBe(hashToken(token))
    expect(JSON.stringify(rows)).not.toContain(token)
  })

  it('принимает код, набранный строчными и с дефисом', async () => {
    const { code } = await createPairingCode(accountId)
    const messy = `${code.slice(0, 3).toLowerCase()}-${code.slice(3).toLowerCase()}`
    expect(await redeemPairingCode(messy, 'Планшет')).not.toBeNull()
  })

  it('второй раз тот же код не работает', async () => {
    const { code } = await createPairingCode(accountId)
    expect(await redeemPairingCode(code, 'Первый')).not.toBeNull()
    expect(await redeemPairingCode(code, 'Второй')).toBeNull()
  })

  it('истёкший код не работает', async () => {
    const { code } = await createPairingCode(accountId)
    await db.pairingCode.update({
      where: { code },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    expect(await redeemPairingCode(code, 'Планшет')).toBeNull()
  })

  it('выдуманный код не работает', async () => {
    expect(await redeemPairingCode('ZZZZZZ', 'Планшет')).toBeNull()
  })
})

describe('getDeviceByToken', () => {
  it('отозванное устройство больше не узнаётся', async () => {
    const { code } = await createPairingCode(accountId)
    const { token } = (await redeemPairingCode(code, 'Планшет'))!
    const device = await getDeviceByToken(token)

    await revokeDevice(accountId, device!.id)
    expect(await getDeviceByToken(token)).toBeNull()
  })

  it('чужой аккаунт не может отозвать устройство', async () => {
    const other = await db.account.create({ data: { name: 'Чужая семья' } })
    const { code } = await createPairingCode(accountId)
    const { token } = (await redeemPairingCode(code, 'Планшет'))!
    const device = await getDeviceByToken(token)

    await revokeDevice(other.id, device!.id)
    expect(await getDeviceByToken(token)).not.toBeNull()
  })

  it('мусорный токен не роняет и ничего не находит', async () => {
    expect(await getDeviceByToken('не-токен')).toBeNull()
    expect(await getDeviceByToken('')).toBeNull()
  })
})

describe('pairDeviceDirectly', () => {
  it('привязывает без кода — путь «я родитель» на самом устройстве', async () => {
    const { token } = await pairDeviceDirectly(accountId, 'Единственный планшет')
    const device = await getDeviceByToken(token)
    expect(device?.accountId).toBe(accountId)
  })
})

describe('listDevices', () => {
  it('показывает устройства только своей семьи и без отозванных', async () => {
    const other = await db.account.create({ data: { name: 'Чужая семья' } })
    await pairDeviceDirectly(accountId, 'Мой')
    await pairDeviceDirectly(other.id, 'Чужой')

    const mine = await listDevices(accountId)
    expect(mine.map((d) => d.name)).toEqual(['Мой'])
  })
})
```

- [ ] **Step 4: Запустить и убедиться, что падает**

Run: `npx vitest run src/domain/devices/device-service.test.ts`
Expected: FAIL — `Failed to resolve import "./device-service"`.

- [ ] **Step 5: Написать сервис**

Создай `src/domain/devices/device-service.ts`:

```ts
import { db } from '@/lib/db'
import { newToken, hashToken } from '@/lib/tokens'
import { generateCode, normalizeCode, isWellFormed } from '@/lib/pairing-code'

/**
 * Привязка детских устройств.
 *
 * Устройству выдаётся собственный долгоживущий токен, а не логин родителя:
 * пароль от админки не должен жить на планшете, который держит ребёнок.
 */

export const PAIRING_TTL_MS = 10 * 60 * 1000
const DEVICE_TTL_DAYS = 365
// Отметку «виделось» обновляем не чаще раза в час: иначе каждый показ страницы
// превращался бы в запись в базу.
const TOUCH_INTERVAL_MS = 60 * 60 * 1000

export async function createPairingCode(accountId: string) {
  const code = generateCode()
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS)
  await db.pairingCode.create({ data: { code, accountId, expiresAt } })
  return { code, expiresAt }
}

/**
 * Обменивает код на токен устройства. Возвращает null на любом отказе —
 * истёк, уже использован, не существует — и не объясняет, на каком именно:
 * подсказка помогала бы перебору.
 */
export async function redeemPairingCode(
  input: string,
  deviceName: string,
): Promise<{ token: string } | null> {
  const code = normalizeCode(input)
  if (!isWellFormed(code)) return null

  const row = await db.pairingCode.findUnique({ where: { code } })
  if (!row || row.usedAt || row.expiresAt < new Date()) return null

  // Гасим код первым: если две попытки придут одновременно, вторая увидит
  // usedAt и уйдёт ни с чем.
  const consumed = await db.pairingCode.updateMany({
    where: { code, usedAt: null },
    data: { usedAt: new Date() },
  })
  if (consumed.count === 0) return null

  return pairDeviceDirectly(row.accountId, deviceName)
}

/** Привязка без кода: родитель вошёл по паролю прямо на детском устройстве. */
export async function pairDeviceDirectly(accountId: string, deviceName: string) {
  const token = newToken()
  await db.device.create({
    data: { accountId, name: deviceName.trim() || 'Устройство', tokenHash: hashToken(token) },
  })
  return { token }
}

export async function getDeviceByToken(token: string) {
  if (!token) return null
  const device = await db.device.findUnique({ where: { tokenHash: hashToken(token) } })
  if (!device || device.revokedAt) return null

  const tooOld = Date.now() - device.createdAt.getTime() > DEVICE_TTL_DAYS * 864e5
  if (tooOld) return null

  const lastSeen = device.lastSeenAt?.getTime() ?? 0
  if (Date.now() - lastSeen > TOUCH_INTERVAL_MS) {
    await db.device.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } })
  }
  return device
}

export async function listDevices(accountId: string) {
  return db.device.findMany({
    where: { accountId, revokedAt: null },
    orderBy: { createdAt: 'desc' },
  })
}

export async function revokeDevice(accountId: string, deviceId: string) {
  await db.device.updateMany({ where: { id: deviceId, accountId }, data: { revokedAt: new Date() } })
}
```

- [ ] **Step 6: Запустить и убедиться, что проходит**

Run: `npx vitest run src/domain/devices/device-service.test.ts`
Expected: PASS, 13 тестов.

- [ ] **Step 7: Коммит**

```bash
git add -A
git commit -m "feat(devices): pair child devices with short-lived codes"
```

---

## Task 6: Резолвер аккаунта и middleware

**Files:**
- Modify: `src/lib/auth-constants.ts`, `src/lib/account.ts`, `src/lib/account.test.ts`, `middleware.ts`

- [ ] **Step 1: Добавить имя куки устройства**

В `src/lib/auth-constants.ts` добавь рядом с существующей константой:

```ts
export const DEVICE_COOKIE = 'selftube_device'
```

- [ ] **Step 2: Написать падающий тест**

Перепиши `src/lib/account.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { db } from './db'
import { SESSION_COOKIE, DEVICE_COOKIE } from './auth-constants'

const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }),
}))

const redirected = vi.fn((path: string) => {
  throw new Error(`REDIRECT:${path}`)
})
vi.mock('next/navigation', () => ({ redirect: (path: string) => redirected(path) }))

const { getCurrentAccountId } = await import('./account')
const { pairDeviceDirectly } = await import('@/domain/devices/device-service')
const { createSession } = await import('./auth')

let accountId: string

beforeEach(async () => {
  jar.clear()
  redirected.mockClear()
  await db.device.deleteMany({})
  const account = await db.account.create({ data: { name: 'Семья резолвера' } })
  accountId = account.id
})

afterEach(() => vi.clearAllMocks())

describe('getCurrentAccountId', () => {
  it('узнаёт аккаунт по токену устройства', async () => {
    const { token } = await pairDeviceDirectly(accountId, 'Планшет')
    jar.set(DEVICE_COOKIE, token)
    expect(await getCurrentAccountId()).toBe(accountId)
  })

  it('узнаёт аккаунт по родительской сессии', async () => {
    const parent = await db.parent.create({
      data: { accountId, email: `p${Date.now()}@example.com`, passwordHash: 'x' },
    })
    jar.set(SESSION_COOKIE, await createSession(parent.id))
    expect(await getCurrentAccountId()).toBe(accountId)
  })

  it('без кук отправляет на привязку', async () => {
    await expect(getCurrentAccountId()).rejects.toThrow('REDIRECT:/pair')
  })

  it('с мусорным токеном устройства отправляет на привязку', async () => {
    jar.set(DEVICE_COOKIE, 'не-токен')
    await expect(getCurrentAccountId()).rejects.toThrow('REDIRECT:/pair')
  })
})
```

- [ ] **Step 3: Запустить и убедиться, что падает**

Run: `npx vitest run src/lib/account.test.ts`
Expected: FAIL — `getCurrentAccountId` возвращает константу `default-account`.

- [ ] **Step 4: Переписать резолвер**

Перепиши `src/lib/account.ts`:

```ts
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getDeviceByToken } from '@/domain/devices/device-service'
import { getParentBySession } from './auth'
import { SESSION_COOKIE, DEVICE_COOKIE } from './auth-constants'

/**
 * Чей это запрос.
 *
 * Сначала смотрим токен устройства — на детском планшете он и есть обычный
 * случай. Потом родительскую сессию: родитель, открывший детскую часть на своём
 * телефоне, должен видеть то же, что ребёнок.
 *
 * Ни того, ни другого — отправляем привязываться. Возвращать «аккаунт по
 * умолчанию», как было в версии на одну семью, теперь нельзя: это был бы чужой
 * каталог.
 */
export async function getCurrentAccountId(): Promise<string> {
  const jar = cookies()

  const deviceToken = jar.get(DEVICE_COOKIE)?.value
  if (deviceToken) {
    const device = await getDeviceByToken(deviceToken)
    if (device) return device.accountId
  }

  const sessionToken = jar.get(SESSION_COOKIE)?.value
  if (sessionToken) {
    const parent = await getParentBySession(sessionToken)
    if (parent) return parent.accountId
  }

  redirect('/pair')
}
```

Функция `requireAccount()` и константа `DEFAULT_ACCOUNT_ID` из этого файла
удаляются: аккаунта по умолчанию больше не существует. Проверь, что на них никто
не ссылается:

Run: `grep -rn "DEFAULT_ACCOUNT_ID\|requireAccount\b" app src`
Expected: пусто.

- [ ] **Step 5: Расширить middleware**

Перепиши `middleware.ts`:

```ts
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { SESSION_COOKIE, DEVICE_COOKIE } from '@/lib/auth-constants'

/**
 * Быстрая отсечка по НАЛИЧИЮ куки. Настоящая проверка живёт в резолвере и в
 * requireParent: middleware исполняется на edge и в базу не ходит.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  const hasSession = req.cookies.has(SESSION_COOKIE)
  const hasDevice = req.cookies.has(DEVICE_COOKIE)

  if (pathname.startsWith('/admin')) {
    if (pathname.startsWith('/admin/login')) return NextResponse.next()
    if (!hasSession) return NextResponse.redirect(new URL('/admin/login', req.url))
    return NextResponse.next()
  }

  if (!hasSession && !hasDevice) return NextResponse.redirect(new URL('/pair', req.url))
  return NextResponse.next()
}

// /pair в матчер не входит намеренно: иначе непривязанное устройство
// перенаправлялось бы на страницу привязки бесконечно.
export const config = { matcher: ['/admin/:path*', '/', '/search', '/watch/:path*'] }
```

- [ ] **Step 6: Переписать тест пульса**

`app/api/heartbeat/route.test.ts` импортирует `DEFAULT_ACCOUNT_ID`, которого
больше нет, — без правки файл даже не соберётся. Роут теперь берёт аккаунт из
куки, поэтому тесту нужна кука устройства. Замени файл целиком:

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db } from '@/lib/db'
import { getStatus } from '@/domain/timelimit/timelimit-service'
import { DEVICE_COOKIE } from '@/lib/auth-constants'

const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }),
}))
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`)
  },
}))

const { POST } = await import('./route')
const { pairDeviceDirectly } = await import('@/domain/devices/device-service')

let accountId: string

beforeEach(async () => {
  jar.clear()
  await db.dailyUsage.deleteMany({})
  await db.device.deleteMany({})
  const account = await db.account.create({ data: { name: 'Семья пульса' } })
  accountId = account.id
  const { token } = await pairDeviceDirectly(accountId, 'Планшет')
  jar.set(DEVICE_COOKIE, token)
})

function beat(seconds: number) {
  return POST(new Request('http://x/api/heartbeat', { method: 'POST', body: JSON.stringify({ seconds }) }))
}

describe('POST /api/heartbeat', () => {
  it('добавляет секунды и возвращает статус', async () => {
    const json = await (await beat(5)).json()
    expect(json.blocked).toBe(false)
    expect((await getStatus(accountId)).secondsWatched).toBe(5)
  })

  it('ограничивает секунды сверху (защита от накрутки)', async () => {
    await beat(99999)
    expect((await getStatus(accountId)).secondsWatched).toBeLessThanOrEqual(30)
  })

  it('без куки устройства секунды не засчитываются никому', async () => {
    jar.clear()
    await expect(beat(5)).rejects.toThrow('REDIRECT:/pair')
    expect((await getStatus(accountId)).secondsWatched).toBe(0)
  })
})
```

Третий тест — не формальность: он проверяет, что чужой запрос без привязки не
может жечь лимит произвольной семьи.

- [ ] **Step 7: Прогнать тесты**

Run: `npx vitest run src/lib/account.test.ts app/api/heartbeat/route.test.ts`
Expected: PASS, 7 тестов.

Run: `npm test`
Expected: PASS. Экран `/pair` ещё не создан, но ни один тест на него не ходит —
резолвер проверяется через мок `redirect`.

- [ ] **Step 8: Коммит**

```bash
git add -A
git commit -m "feat(tenancy): resolve the account from device or parent session"
```

---

## Task 7: Экран привязки

**Files:**
- Create: `app/pair/page.tsx`, `app/pair/PairForm.tsx`, `app/pair/actions.ts`

- [ ] **Step 1: Серверные действия**

Создай `app/pair/actions.ts`:

```ts
'use server'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { redeemPairingCode, pairDeviceDirectly } from '@/domain/devices/device-service'
import { verifyParent, createSession } from '@/lib/auth'
import { throttleFor } from '@/lib/login-throttle'
import { DEVICE_COOKIE, SESSION_COOKIE } from '@/lib/auth-constants'

const DEVICE_TTL_DAYS = 365

function setDeviceCookie(token: string) {
  cookies().set(DEVICE_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: DEVICE_TTL_DAYS * 24 * 60 * 60,
  })
}

/** Ключ ограничения попыток — адрес: у непривязанного устройства больше ничего нет. */
function clientKey(): string {
  const h = headers()
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
}

export async function pairByCode(_prev: unknown, formData: FormData) {
  const throttle = throttleFor(`pair:${clientKey()}`)
  const blocked = throttle.check()
  if (blocked.blocked) {
    return { error: `Слишком много попыток. Попробуйте через ${Math.ceil(blocked.retryAfterSec / 60)} мин.` }
  }

  const code = String(formData.get('code') ?? '')
  const name = String(formData.get('name') ?? '').trim() || 'Планшет'
  const result = await redeemPairingCode(code, name)
  if (!result) {
    throttle.fail()
    return { error: 'Код не подошёл. Проверьте его или попросите новый — они живут 10 минут.' }
  }

  throttle.reset()
  setDeviceCookie(result.token)
  redirect('/')
}

export async function pairByParentLogin(_prev: unknown, formData: FormData) {
  const throttle = throttleFor(`pair-login:${clientKey()}`)
  const blocked = throttle.check()
  if (blocked.blocked) {
    return { error: `Слишком много попыток. Попробуйте через ${Math.ceil(blocked.retryAfterSec / 60)} мин.` }
  }

  const email = String(formData.get('email') ?? '')
  const password = String(formData.get('password') ?? '')
  const parent = await verifyParent(email, password)
  if (!parent) {
    throttle.fail()
    return { error: 'Почта или пароль не подходят' }
  }

  throttle.reset()
  const { token } = await pairDeviceDirectly(parent.accountId, 'Это устройство')
  setDeviceCookie(token)
  // Родителя заодно пускаем в его сессию: он уже доказал, что это он.
  cookies().set(SESSION_COOKIE, await createSession(parent.id), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  })
  redirect('/')
}
```

- [ ] **Step 2: Форма**

Создай `app/pair/PairForm.tsx`:

```tsx
'use client'
import { useState } from 'react'
import { useFormState } from 'react-dom'

// Форма состояния — как в app/admin/AddForm.tsx: начальное значение { error: '' },
// поэтому проверять на существование объекта не нужно.
type Action = (prev: unknown, formData: FormData) => Promise<{ error: string }>

export function PairForm({ pairByCode, pairByParentLogin }: { pairByCode: Action; pairByParentLogin: Action }) {
  const [mode, setMode] = useState<'code' | 'parent'>('code')
  const [codeState, codeAction] = useFormState(pairByCode, { error: '' })
  const [loginState, loginAction] = useFormState(pairByParentLogin, { error: '' })

  if (mode === 'parent') {
    return (
      <form action={loginAction} className="space-y-3">
        <input name="email" type="email" placeholder="Почта родителя" required
          className="w-full rounded-xl border border-border bg-surface p-3 text-ink" />
        <input name="password" type="password" placeholder="Пароль" required
          className="w-full rounded-xl border border-border bg-surface p-3 text-ink" />
        {loginState.error ? <p className="text-sm text-danger">{loginState.error}</p> : null}
        <button className="min-h-[44px] w-full rounded-xl bg-accent px-4 font-bold text-accent-ink">
          Привязать это устройство
        </button>
        <button type="button" onClick={() => setMode('code')} className="w-full text-sm text-ink-muted underline">
          У меня есть код
        </button>
      </form>
    )
  }

  return (
    <form action={codeAction} className="space-y-3">
      <input name="code" placeholder="Код из админки" required autoComplete="off"
        inputMode="text" autoCapitalize="characters"
        className="w-full rounded-xl border border-border bg-surface p-3 text-center text-2xl tracking-[0.3em] text-ink" />
      <input name="name" placeholder="Чьё это устройство? Например, «Планшет Миши»"
        className="w-full rounded-xl border border-border bg-surface p-3 text-ink" />
      {codeState.error ? <p className="text-sm text-danger">{codeState.error}</p> : null}
      <button className="min-h-[44px] w-full rounded-xl bg-accent px-4 font-bold text-accent-ink">
        Привязать
      </button>
      <button type="button" onClick={() => setMode('parent')} className="w-full text-sm text-ink-muted underline">
        Я родитель, войти по паролю
      </button>
    </form>
  )
}
```

- [ ] **Step 3: Страница**

Создай `app/pair/page.tsx`:

```tsx
import { BearMark } from '@/components/kids/BearMark'
import { APP_NAME } from '@/lib/brand'
import { PairForm } from './PairForm'
import { pairByCode, pairByParentLogin } from './actions'

export const dynamic = 'force-dynamic'

export default function PairPage() {
  return (
    <div className="pattern-kids flex min-h-screen flex-col items-center justify-center gap-4 p-6">
      <BearMark size={96} className="rounded-3xl shadow-lg" />
      <h1 className="text-xl font-extrabold text-ink">{APP_NAME}</h1>
      <p className="max-w-xs text-center text-sm text-ink-muted">
        Чтобы начать смотреть, попросите родителя открыть настройки и создать код для этого устройства.
      </p>
      <div className="w-full max-w-xs">
        <PairForm pairByCode={pairByCode} pairByParentLogin={pairByParentLogin} />
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Проверить сборку и тесты**

Run: `npx tsc --noEmit && npm test && npm run build`
Expected: чисто, тесты зелёные, сборка проходит.

- [ ] **Step 5: Коммит**

```bash
git add app/pair
git commit -m "feat(pairing): add the device pairing screen"
```

---

## Task 8: Раздел «Устройства» в админке

**Files:**
- Create: `app/admin/(dashboard)/devices/page.tsx`, `app/admin/(dashboard)/devices/actions.ts`
- Modify: `app/admin/(dashboard)/layout.tsx`

- [ ] **Step 1: Действия**

Создай `app/admin/(dashboard)/devices/actions.ts`:

```ts
'use server'
import { revalidatePath } from 'next/cache'
import { requireParent } from '@/lib/session'
import { createPairingCode, revokeDevice } from '@/domain/devices/device-service'

export async function createCodeAction() {
  const parent = await requireParent()
  await createPairingCode(parent.accountId)
  revalidatePath('/admin/devices')
}

export async function revokeDeviceAction(formData: FormData) {
  const parent = await requireParent()
  await revokeDevice(parent.accountId, String(formData.get('deviceId')))
  revalidatePath('/admin/devices')
}
```

- [ ] **Step 2: Страница**

Создай `app/admin/(dashboard)/devices/page.tsx`:

```tsx
import { Plus, X } from 'lucide-react'
import { requireParent } from '@/lib/session'
import { db } from '@/lib/db'
import { listDevices } from '@/domain/devices/device-service'
import { createCodeAction, revokeDeviceAction } from './actions'

export const dynamic = 'force-dynamic'

export default async function DevicesPage() {
  const parent = await requireParent()
  const [devices, codes] = await Promise.all([
    listDevices(parent.accountId),
    db.pairingCode.findMany({
      where: { accountId: parent.accountId, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return (
    <div className="max-w-xl space-y-5">
      <h1 className="text-xl font-bold text-ink">Устройства</h1>
      <p className="text-sm text-ink-muted">
        Чтобы ребёнок смотрел мультики на планшете, создайте код и наберите его на этом планшете.
        Пароль на детское устройство вводить не нужно.
      </p>

      <form action={createCodeAction}>
        <button className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-accent px-4 py-2 font-bold text-accent-ink">
          <Plus className="h-4 w-4" strokeWidth={2} /> Создать код
        </button>
      </form>

      {codes.length > 0 ? (
        <div className="space-y-2">
          {codes.map((c) => (
            <div key={c.code} className="rounded-xl border border-border bg-surface p-3 text-center">
              <div className="text-3xl font-extrabold tracking-[0.3em] text-ink">{c.code}</div>
              <div className="mt-1 text-xs text-ink-muted">
                действует до {c.expiresAt.toLocaleTimeString('ru')}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="divide-y divide-border rounded-xl border border-border bg-surface">
        {devices.length === 0 ? (
          <p className="p-3 text-sm text-ink-muted">Пока ни одного устройства</p>
        ) : (
          devices.map((d) => (
            <div key={d.id} className="flex items-center gap-3 p-3">
              <div className="flex-1">
                <div className="text-sm font-bold text-ink">{d.name}</div>
                <div className="text-xs text-ink-muted">
                  привязано {d.createdAt.toLocaleDateString('ru')}
                  {d.lastSeenAt ? ` · заходило ${d.lastSeenAt.toLocaleDateString('ru')}` : ' · ещё не заходило'}
                </div>
              </div>
              <form action={revokeDeviceAction}>
                <input type="hidden" name="deviceId" value={d.id} />
                <button className="flex items-center gap-1 text-xs text-danger">
                  <X className="h-3.5 w-3.5" strokeWidth={2} /> Отвязать
                </button>
              </form>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Ссылка в боковом меню**

В `app/admin/(dashboard)/layout.tsx` добавь `Tablet` в импорт из `lucide-react`
и пункт между «Каталог» и «Настройки»:

```tsx
          <Link href="/admin/devices" className="flex items-center gap-2 rounded px-2 py-1 hover:bg-surface">
            <Tablet className="h-4 w-4" strokeWidth={2} /> Устройства
          </Link>
```

Проверь, что глиф существует в установленной версии:

Run: `node -e "console.log('Tablet' in require('lucide-react'))"`
Expected: `true`. Если `false` — возьми `Smartphone`.

- [ ] **Step 4: Проверить**

Run: `npx tsc --noEmit && npm run build`
Expected: чисто.

- [ ] **Step 5: Коммит**

```bash
git add app/admin
git commit -m "feat(admin): manage paired devices and pairing codes"
```

---

## Task 9: Родительская калитка ведёт на вход

Пять нажатий по логотипу вели прямо в админку. Теперь на детском устройстве
родительской сессии обычно нет, и калитка должна вести на форму входа.

**Files:**
- Modify: `src/components/kids/KidsLogo.tsx`

- [ ] **Step 1: Поменять переход**

В `src/components/kids/KidsLogo.tsx` замени обработчик успешного ответа:

```tsx
      {gateOpen ? (
        <ParentGate
          onClose={() => setGateOpen(false)}
          // Ведём на /admin в любом случае: middleware сам отправит на форму
          // входа, если родительской сессии на этом устройстве нет. Так логика
          // «пускать или спрашивать пароль» остаётся в одном месте.
          onPass={() => router.push('/admin')}
        />
      ) : null}
```

Код не меняется — меняется его смысл, поэтому важен комментарий. Добавь его и
поправь комментарий в шапке файла:

```tsx
/**
 * Логотип и одновременно скрытый вход в админку: в установленном приложении нет
 * адресной строки, поэтому /admin иначе не открыть. Пять быстрых нажатий →
 * вопрос для взрослых → админка, а если родительской сессии на этом устройстве
 * нет (обычный случай для детского планшета) — форма входа.
 */
```

- [ ] **Step 2: Проверить тесты калитки**

Run: `npx vitest run src/components/kids/KidsLogo.test.tsx`
Expected: PASS, 4 теста — они проверяют жест и пример, а не то, что за дверью.

- [ ] **Step 3: Коммит**

```bash
git add src/components/kids/KidsLogo.tsx
git commit -m "docs(kids): the parent gate now leads to login on child devices"
```

---

## Task 10: Заведение аккаунта скриптом

**Files:**
- Create: `scripts/create-account.mjs`
- Modify: `package.json`

- [ ] **Step 1: Скрипт**

Создай `scripts/create-account.mjs`:

```js
// Заведение семьи. Самостоятельная регистрация — это следующий кусок SaaS (B2),
// а первым семьям аккаунт заводится руками: быстрее и без почтового провайдера.
//
//   npm run account:create -- --name "Семья Петровых" --email mail@example.com --password секрет
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import bcrypt from 'bcryptjs'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL не задана')
  process.exit(1)
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

const name = arg('name')
const email = arg('email')
const password = arg('password')

if (!name || !email || !password) {
  console.error('Нужны все три: --name "Семья" --email mail@example.com --password секрет')
  process.exit(1)
}
if (password.length < 8) {
  console.error('Пароль короче 8 символов — админка всё равно не даст такой поставить')
  process.exit(1)
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })

try {
  const existing = await db.parent.findUnique({ where: { email } })
  if (existing) {
    console.error(`Родитель с почтой ${email} уже есть`)
    process.exit(1)
  }

  const account = await db.account.create({ data: { name } })
  await db.setting.create({ data: { accountId: account.id, dailyLimitMinutes: null } })
  await db.parent.create({
    data: { accountId: account.id, email, passwordHash: await bcrypt.hash(password, 10) },
  })

  console.log(`Готово. Аккаунт ${account.id} («${name}»), родитель ${email}.`)
  console.log('Дальше: войти в /admin и создать код для детского устройства в разделе «Устройства».')
} finally {
  await db.$disconnect()
}
```

- [ ] **Step 2: Команда в package.json**

```json
    "account:create": "node scripts/create-account.mjs",
```

- [ ] **Step 3: Проверить на живой базе**

Run: `npm run account:create -- --name "Проверочная семья" --email check@example.com --password проверка123`
Expected: `Готово. Аккаунт <id> («Проверочная семья»), родитель check@example.com.`

Повтори ту же команду:
Expected: `Родитель с почтой check@example.com уже есть` и код возврата 1.

Убери проверочные данные:
Run: `npx prisma studio` не нужен — достаточно
`node -e "…"` не требуется: строку удалит следующий прогон тестов, который
чистит базу. Если хочешь убрать сразу, выполни SQL:

```bash
docker compose -f docker-compose.test.yml exec postgres \
  psql -U selftube -d selftube_dev -c "DELETE FROM \"Parent\" WHERE email='check@example.com';"
```

- [ ] **Step 4: Коммит**

```bash
git add scripts/create-account.mjs package.json
git commit -m "feat(accounts): add a script to create a family account"
```

---

## Task 11: Главный тест — две семьи не видят друг друга

Это центральная проверка всего спека. Если она зелёная, продукт можно показывать
чужим людям; если нет — нельзя.

**Files:**
- Create: `src/domain/tenancy/isolation.test.ts`

- [ ] **Step 1: Написать тест**

Создай `src/domain/tenancy/isolation.test.ts`:

```ts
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
  await db.video.deleteMany({})
  await db.channel.deleteMany({})
  await db.dailyUsage.deleteMany({})
  await db.setting.deleteMany({})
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
    const after = await db.video.findUnique({ where: { id: videoB.id } })
    expect(after?.hidden).toBe(false)
  })

  it('нельзя удалить чужое видео', async () => {
    const [videoB] = await listChildCatalog(b)
    await expect(deleteManualVideo(a, videoB.id)).rejects.toThrow('Видео не найдено')
    expect(await db.video.findUnique({ where: { id: videoB.id } })).not.toBeNull()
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
```

- [ ] **Step 2: Запустить**

Run: `npx vitest run src/domain/tenancy/isolation.test.ts`
Expected: PASS, 7 тестов.

Если какой-то падает — это **настоящая утечка между семьями**, а не проблема
теста. Чини код, не тест.

- [ ] **Step 3: Коммит**

```bash
git add src/domain/tenancy/isolation.test.ts
git commit -m "test(tenancy): prove two families cannot see each other's data"
```

---

## Task 12: Поиск без учёта регистра средствами базы

Фильтрация в JS появилась потому, что `LIKE` в SQLite не различает регистр
кириллицы. В Postgres это решается запросом.

**Files:**
- Modify: `src/domain/catalog/catalog-service.ts`

- [ ] **Step 1: Перевести поиск внутри источника на SQL**

В `listAdminSourceVideos` замени чтение всех видео с фильтрацией в JS:

```ts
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
```

- [ ] **Step 2: Перевести массовое скрытие**

В `setFoundVideosHidden` замени вычитывание всех видео:

```ts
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
```

- [ ] **Step 3: Прогнать тесты каталога**

Run: `npx vitest run src/domain/catalog/catalog-service.test.ts`
Expected: PASS. Тесты проверяют поведение (регистр, количество), а не способ
фильтрации, поэтому переезд в SQL им безразличен.

Run: `npm test`
Expected: PASS.

- [ ] **Step 4: Коммит**

```bash
git add src/domain/catalog/catalog-service.ts
git commit -m "perf(catalog): filter source videos in SQL instead of JS"
```

---

## Task 13: Переезд боевых данных и деплой

**Files:**
- Create: `scripts/migrate-sqlite-to-postgres.mjs`
- Modify: `docker-compose.yml`, `Dockerfile`, `.env.deploy.example`, `prisma/seed.mjs`, `package.json`, `README.md`

- [ ] **Step 1: Скрипт переезда**

Создай `scripts/migrate-sqlite-to-postgres.mjs`:

```js
// Одноразовый переезд единственной семьи из SQLite в Postgres.
//
//   node scripts/migrate-sqlite-to-postgres.mjs --sqlite ./dev.db --name "Моя семья"
//
// Сессии НЕ переносятся: родителю нужно войти заново, а планшет один раз
// привязать в разделе «Устройства». Токена устройства у него пока нет, и
// взяться ему неоткуда.
//
// Скрипт идемпотентен по id: повторный запуск не задваивает записи.
import Database from 'better-sqlite3'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : process.argv[i + 1]
}

const sqlitePath = arg('sqlite', './dev.db')
const familyName = arg('name', 'Моя семья')
const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL не задана')
  process.exit(1)
}

const src = new Database(sqlitePath, { readonly: true })
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })

const rows = (sql) => src.prepare(sql).all()
const date = (v) => (v === null || v === undefined ? null : new Date(v))

try {
  for (const a of rows('SELECT * FROM Account')) {
    await db.account.upsert({
      where: { id: a.id },
      update: {},
      create: { id: a.id, name: familyName, createdAt: date(a.createdAt) ?? new Date() },
    })
  }

  for (const p of rows('SELECT * FROM Parent')) {
    await db.parent.upsert({
      where: { id: p.id },
      update: {},
      create: {
        id: p.id, accountId: p.accountId, email: p.email,
        passwordHash: p.passwordHash, createdAt: date(p.createdAt) ?? new Date(),
      },
    })
  }

  for (const c of rows('SELECT * FROM Channel')) {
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

  for (const v of rows('SELECT * FROM Video')) {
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

  for (const s of rows('SELECT * FROM Setting')) {
    await db.setting.upsert({
      where: { accountId: s.accountId },
      update: {},
      create: { accountId: s.accountId, dailyLimitMinutes: s.dailyLimitMinutes },
    })
  }

  for (const u of rows('SELECT * FROM DailyUsage')) {
    await db.dailyUsage.upsert({
      where: { accountId_date: { accountId: u.accountId, date: u.date } },
      update: {},
      create: { accountId: u.accountId, date: u.date, secondsWatched: u.secondsWatched },
    })
  }

  const counts = {
    аккаунты: await db.account.count(),
    родители: await db.parent.count(),
    источники: await db.channel.count(),
    видео: await db.video.count(),
  }
  console.log('Перенесено:', counts)
  console.log('Дальше: войти в /admin и привязать детское устройство в разделе «Устройства».')
} finally {
  src.close()
  await db.$disconnect()
}
```

Скрипту нужен `better-sqlite3`, который задача 1 удалила. Ставь его разово и
убирай после переезда:

```bash
npm install --no-save better-sqlite3
```

- [ ] **Step 2: Postgres в боевом compose**

В `docker-compose.yml` добавь сервис и поправь приложение:

```yaml
services:
  app:
    image: ${APP_IMAGE:-ghcr.io/yanaty/selftube:latest}
    restart: unless-stopped
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      DATABASE_URL: postgresql://selftube:${POSTGRES_PASSWORD}@postgres:5432/selftube
    expose:
      - "8080"

  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: selftube
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: selftube
    volumes:
      - pg-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U selftube"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  pg-data:
```

Том `app-data` и переменные `SEED_PARENT_EMAIL`/`SEED_PARENT_PASSWORD` из сервиса
`app` убираются: файла базы больше нет, сид со старта уходит.

В `.env.deploy.example` замени строки сида на:

```
# Пароль базы. Задайте длинный случайный, менять его потом больно.
POSTGRES_PASSWORD=
```

- [ ] **Step 3: Старт контейнера без сида**

В `Dockerfile` замени `CMD`:

```dockerfile
# migrate deploy вместо db push: на боевой базе с данными чужих семей db push
# либо откажется стартовать, либо потеряет колонку. Сид убран — аккаунты
# заводит scripts/create-account.mjs.
CMD ["sh", "-c", "npx prisma migrate deploy && npx next start -p 8080"]
```

- [ ] **Step 4: Сид только для разработки**

В начало `main()` в `prisma/seed.mjs` добавь:

```js
  if (process.env.NODE_ENV === 'production') {
    console.error('Сид не для боевой базы: аккаунты заводит scripts/create-account.mjs')
    process.exit(1)
  }
```

И в том же файле замени создание аккаунта, чтобы у него было имя:

```js
  const account = await db.account.upsert({
    where: { id: 'default-account' },
    update: {},
    create: { id: 'default-account', name: 'Тестовая семья' },
  })
```

- [ ] **Step 5: Обновить README**

Замени раздел про установку и деплой так, чтобы он отражал реальность:

```markdown
## Установка и запуск

```bash
npm install
cp .env.example .env
docker compose -f docker-compose.test.yml up -d   # Postgres для разработки
npm run db:migrate
npm run db:seed
npm run dev
```

`npm run db:seed` заводит тестовую семью для разработки. На сервере аккаунты
создаются иначе:

```bash
npm run account:create -- --name "Семья Петровых" --email mail@example.com --password секрет
```

## Как ребёнок попадает в приложение

Детское устройство привязывается к семье кодом. Родитель открывает
**«Устройства»** в админке, жмёт «Создать код» и набирает шестизначный код на
планшете ребёнка. Пароль на детское устройство вводить не нужно — устройство
получает собственный токен, который видно и можно отозвать в той же админке.

Если планшет в доме единственный, на экране привязки есть вторая дверь:
«Я родитель, войти по паролю» — и устройство привязывается сразу.
```

- [ ] **Step 6: Полная проверка**

Run: `npx tsc --noEmit && npm test && npm run build`
Expected: чисто, тесты зелёные, сборка проходит.

- [ ] **Step 7: Коммит**

```bash
git add -A
git commit -m "feat(deploy): run on Postgres and create accounts explicitly"
```

---

## Порядок переезда на сервере

Не часть кода, но без этого списка деплой сломает работающую установку.

1. Снять копию текущей базы: `docker compose cp app:/data/dev.db ./dev.db.backup`
2. Остановить приложение: `docker compose down`
3. Обновить `.env`: добавить `POSTGRES_PASSWORD`, убрать `SEED_PARENT_*`
4. Забрать новый образ и поднять только базу: `docker compose pull && docker compose up -d postgres`
5. Применить миграции и перенести данные (с машины разработчика, пробросив порт,
   либо во временном контейнере рядом с базой):
   `node scripts/migrate-sqlite-to-postgres.mjs --sqlite ./dev.db.backup --name "Моя семья"`
6. Поднять приложение: `docker compose up -d`
7. Войти в `/admin`, открыть «Устройства», создать код и заново привязать планшет ребёнка

## Проверка плана по спеку

| Требование спека | Задача |
|---|---|
| Страж: запрет запросов к данным семьи без `accountId` | 3 |
| Четыре таблицы под правилом, остальные выведены | 3 |
| Три места в коде, которые страж уронит | 3 |
| Две сессии с разными правами | 2, 5, 6 |
| Токены хранятся хешами (сессия и устройство) | 2, 5 |
| Код: алфавит без похожих знаков, 10 минут, одноразовый | 4, 5 |
| Ограничение попыток по IP | 7 |
| Резолвер аккаунта из куки | 6 |
| Middleware на детские маршруты, `/pair` исключён | 6 |
| Экран привязки: код и вход родителя | 7 |
| Раздел «Устройства» в админке | 8 |
| Родительская калитка ведёт на вход | 9 |
| Postgres, адаптер, миграции вместо `db push` | 1, 13 |
| База для тестов, CI с сервисом postgres | 1 |
| Сид уходит из старта контейнера | 13 |
| Переезд данных | 13 |
| Поиск без учёта регистра в SQL | 12 |
| Скрипт заведения аккаунта | 10 |
| Тест изоляции двух семей | 11 |
| Тесты привязки | 5 |
