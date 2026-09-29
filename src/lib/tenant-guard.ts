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
