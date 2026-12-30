import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { guardArgs } from './tenant-guard'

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

type Client = ReturnType<typeof createClient>
const globalForPrisma = globalThis as typeof globalThis & { prisma?: Client }

// next build импортирует обработчики маршрутов без настроек рабочей базы.
// Создаём один клиент при первом обращении к модели или методу Prisma.
export const db = new Proxy({} as Client, {
  get(_target, key) {
    const client = (globalForPrisma.prisma ??= createClient())
    const value = Reflect.get(client, key)
    return typeof value === 'function' ? value.bind(client) : value
  },
})
