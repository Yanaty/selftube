// Обычный JS, а не TypeScript: этот конфиг читает и prisma CLI внутри
// рантайм-образа, где dev-зависимостей (включая typescript) нет.
import 'dotenv/config'
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  // prisma generate работает без базы. Для миграций нужен адрес PostgreSQL.
  datasource: process.env.DATABASE_URL ? { url: process.env.DATABASE_URL } : undefined,
})
