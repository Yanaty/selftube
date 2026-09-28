/**
 * Контраст по WCAG 2.1. Нужен, чтобы палитра проверялась расчётом, а не на глаз:
 * «вроде читается» — это не проверка, особенно для мелкого вторичного текста.
 */

export function toChannels(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) throw new Error(`Ожидался цвет вида #RRGGBB, получено: ${hex}`)
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Относительная яркость: та самая формула из спецификации, с гамма-коррекцией. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = toChannels(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Отношение контраста: от 1 (цвет сам с собой) до 21 (чёрное с белым). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const [hi, lo] = la > lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}
