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
