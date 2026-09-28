/**
 * Маскот приложения — медвежонок. Тот же рисунок, что на иконке приложения.
 *
 * Цвета зашиты, а не взяты из токенов, намеренно: логотип должен оставаться
 * собой в обеих темах. Плашка — часть знака, а не фон страницы.
 *
 * Порядок фигур важен. Уши рисуются ПОСЛЕ головы, и под каждым лежит диск цвета
 * плашки: он выедает в голове вырез, и ухо отделяется просветом. Без этого в
 * мелком размере (36 px в шапке) уши сливаются с головой в общий круг.
 */
const TILE = '#F3E6D5'
const FUR = '#E07A5F'
const FUR_DARK = '#C2553C'
const CREAM = '#FBF4EA'
const INK = '#3D3A36'

export function BearMark({ size = 140, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      className={className}
      role="img"
      aria-label="Мультики"
    >
      <rect data-part="tile" width="512" height="512" rx="104" fill={TILE} />
      <rect x="118" y="168" width="276" height="248" rx="124" fill={FUR} />

      <circle data-part="ear-halo" cx="152" cy="170" r="70" fill={TILE} />
      <circle data-part="ear-halo" cx="360" cy="170" r="70" fill={TILE} />
      <circle cx="152" cy="170" r="58" fill={FUR} />
      <circle cx="360" cy="170" r="58" fill={FUR} />
      <circle cx="152" cy="170" r="26" fill={FUR_DARK} />
      <circle cx="360" cy="170" r="26" fill={FUR_DARK} />

      <ellipse cx="256" cy="338" rx="86" ry="64" fill={CREAM} />
      <circle cx="204" cy="272" r="20" fill={INK} />
      <circle cx="308" cy="272" r="20" fill={INK} />
      <ellipse cx="256" cy="318" rx="28" ry="20" fill={INK} />
      <path
        d="M256 338 v20 M256 358 c-16 0 -25 -8 -27 -17 M256 358 c16 0 25 -8 27 -17"
        stroke={INK}
        strokeWidth="9"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  )
}
