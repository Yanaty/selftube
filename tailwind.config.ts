import type { Config } from 'tailwindcss'

/**
 * Цвета объявлены через extend, а не заменой палитры: встроенные gray/white
 * остаются доступны, пока экраны переезжают на токены по одному.
 *
 * darkMode не задан намеренно — значение по умолчанию у Tailwind 3 это 'media',
 * то есть ровно нужное поведение (тема от системы).
 */
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'rgb(var(--bg) / <alpha-value>)',
        'bg-header': 'rgb(var(--bg-header) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        'surface-muted': 'rgb(var(--surface-muted) / <alpha-value>)',
        border: 'rgb(var(--border) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        'ink-muted': 'rgb(var(--ink-muted) / <alpha-value>)',
        accent: 'rgb(var(--accent) / <alpha-value>)',
        'accent-ink': 'rgb(var(--accent-ink) / <alpha-value>)',
        'accent-soft': 'rgb(var(--accent-soft) / <alpha-value>)',
        positive: 'rgb(var(--positive) / <alpha-value>)',
        danger: 'rgb(var(--danger) / <alpha-value>)',
        pattern: 'rgb(var(--pattern) / <alpha-value>)',
      },
    },
  },
  plugins: [],
}
export default config
