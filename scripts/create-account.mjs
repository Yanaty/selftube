// Заведение семьи. Самостоятельная регистрация — это следующий кусок SaaS (B2),
// а первым семьям аккаунт заводится руками: быстрее и без почтового провайдера.
//
//   npm run account:create -- --name "Семья Петровых" --email mail@example.com --password секрет
import 'dotenv/config'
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
