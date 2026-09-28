// Минимальный service worker: нужен только для того, чтобы приложение можно было
// установить на телефон (Chrome требует SW, который отвечает даже без сети).
// Ничего не кешируем — весь контент всегда идёт из сети, поэтому у ребёнка не может
// оказаться устаревший каталог, а у родителя — залипший старый экран админки.

const OFFLINE_HTML = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Мультики</title>
<style>
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
         background:#FAF6F0; font-family:system-ui,-apple-system,sans-serif; text-align:center; }
  div { padding:24px; }
  h1 { color:#3D3A36; }
  p { color:#6F675F; }
</style></head>
<body><div>
  <svg width="112" height="112" viewBox="0 0 512 512" role="img" aria-label="Мультики">
    <rect width="512" height="512" rx="104" fill="#F3E6D5"/>
    <rect x="118" y="168" width="276" height="248" rx="124" fill="#E07A5F"/>
    <circle cx="152" cy="170" r="70" fill="#F3E6D5"/><circle cx="360" cy="170" r="70" fill="#F3E6D5"/>
    <circle cx="152" cy="170" r="58" fill="#E07A5F"/><circle cx="360" cy="170" r="58" fill="#E07A5F"/>
    <circle cx="152" cy="170" r="26" fill="#C2553C"/><circle cx="360" cy="170" r="26" fill="#C2553C"/>
    <ellipse cx="256" cy="338" rx="86" ry="64" fill="#FBF4EA"/>
    <circle cx="204" cy="272" r="20" fill="#3D3A36"/><circle cx="308" cy="272" r="20" fill="#3D3A36"/>
    <ellipse cx="256" cy="318" rx="28" ry="20" fill="#3D3A36"/>
    <path d="M256 338 v20 M256 358 c-16 0 -25 -8 -27 -17 M256 358 c16 0 25 -8 27 -17"
          stroke="#3D3A36" stroke-width="9" stroke-linecap="round" fill="none"/>
  </svg>
  <h1>Нет интернета</h1>
  <p>Видео появятся, когда связь вернётся.</p>
</div></body></html>`

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  // Вмешиваемся только в переходы по страницам: запросы данных, картинок и
  // серверных действий идут мимо нас, как будто SW нет вовсе.
  if (event.request.mode !== 'navigate') return
  event.respondWith(
    fetch(event.request).catch(
      () => new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
    ),
  )
})
