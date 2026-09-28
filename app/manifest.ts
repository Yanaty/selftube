import type { MetadataRoute } from 'next'
import { APP_NAME, APP_DESCRIPTION } from '@/lib/brand'
import { LIGHT } from '@/lib/palette'

/**
 * Манифест PWA из кода, а не статическим файлом: так имя и цвета берутся из
 * константы и палитры. Next публикует его по адресу /manifest.webmanifest —
 * тому же, что был у статического файла, поэтому уже установленные приложения
 * ничего не заметят.
 */
export default function manifest(): MetadataRoute.Manifest {
  const icons = [192, 512].flatMap((size) =>
    (['any', 'maskable'] as const).map((purpose) => ({
      src: `/icon-${size}.png`,
      sizes: `${size}x${size}`,
      type: 'image/png',
      purpose,
    })),
  )

  return {
    id: '/',
    name: APP_NAME,
    short_name: APP_NAME,
    description: APP_DESCRIPTION,
    lang: 'ru',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: LIGHT.bg,
    theme_color: LIGHT.accent,
    icons,
  }
}
