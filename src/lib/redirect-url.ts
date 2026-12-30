// За прокси Next.js может подставить в requestUrl внутренний адрес сервера.
// Без APP_URL сохраняем адрес и порт текущего запроса для локальной разработки.
export function redirectUrl(path: '/pair' | '/admin/login', requestUrl: string) {
  return new URL(path, process.env.APP_URL?.trim() || requestUrl)
}
