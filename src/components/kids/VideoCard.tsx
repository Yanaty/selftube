import Link from 'next/link'

export function VideoCard({ id, title, thumbnailUrl }: { id: string; title: string; thumbnailUrl: string }) {
  return (
    // content-visibility: браузер сам пропускает вёрстку и отрисовку карточек за
    // пределами экрана — это нативная виртуализация без библиотеки и без окна.
    <Link
      href={`/watch/${id}`}
      className="block rounded-2xl bg-surface p-1.5 shadow transition hover:shadow-lg sm:p-2 [contain-intrinsic-size:auto_240px] [content-visibility:auto]"
    >
      {/* Пропорция 16:9 вместо фиксированной высоты: превью растёт вместе с шириной
          карточки, поэтому на больших экранах оно крупное и ничего не обрезается. */}
      <img
        src={thumbnailUrl}
        alt=""
        loading="lazy"
        decoding="async"
        className="aspect-video w-full rounded-xl bg-surface-muted object-cover"
      />
      <div className="mt-1 line-clamp-2 px-1 text-sm font-bold text-ink sm:mt-2 sm:text-base lg:text-lg">{title}</div>
    </Link>
  )
}
