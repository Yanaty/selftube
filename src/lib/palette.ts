import { toChannels } from './contrast'

/**
 * Палитра «тёплый песок» — единственный источник цветов приложения.
 *
 * Имена семантические, а не цветовые: `surface`, а не `sand-50`. В тёмной теме
 * «sand-50» стал бы тёмным, и имя начало бы врать.
 */

export type Token =
  | 'bg'
  | 'bgHeader'
  | 'surface'
  | 'surfaceMuted'
  | 'border'
  | 'ink'
  | 'inkMuted'
  | 'accent'
  | 'accentInk'
  | 'accentSoft'
  | 'positive'
  | 'danger'
  | 'pattern'

export type Theme = Record<Token, string>

export const LIGHT: Theme = {
  bg: '#FAF6F0',
  bgHeader: '#F1E7DA',
  surface: '#FFFFFF',
  surfaceMuted: '#EDE4D8',
  border: '#E4D9CA',
  ink: '#3D3A36',
  inkMuted: '#6F675F',
  accent: '#B14E38',
  accentInk: '#FFFFFF',
  accentSoft: '#E07A5F',
  positive: '#4E7359',
  danger: '#A33F2C',
  pattern: '#E07A5F',
}

export const DARK: Theme = {
  bg: '#1A1714',
  bgHeader: '#241F1B',
  surface: '#2A2420',
  surfaceMuted: '#332C27',
  border: '#3B332C',
  ink: '#F2EBE3',
  inkMuted: '#A79C91',
  accent: '#E8896F',
  accentInk: '#1A1714',
  accentSoft: '#C2553C',
  positive: '#8FB89A',
  danger: '#E0705A',
  pattern: '#E8896F',
}

// Узор фона прозрачен, и в тёмной теме ему нужна меньшая плотность: на тёмном
// фоне тот же процент читается заметно грубее.
export const PATTERN_ALPHA = { light: 0.13, dark: 0.07 } as const

/** bgHeader → --bg-header */
export function cssVar(token: Token): string {
  return `--${token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`
}

/**
 * «#FAF6F0» → «250 246 240». Цвета кладутся в переменные тройками каналов, без
 * обёртки rgb(): только так у Tailwind продолжают работать модификаторы
 * прозрачности вроде bg-accent/20.
 */
export function toRgbTriple(hex: string): string {
  return toChannels(hex).join(' ')
}
