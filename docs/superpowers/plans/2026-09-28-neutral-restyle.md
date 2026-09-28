# Нейтральный рестайлинг — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Перевести приложение с оформления «под одного ребёнка» (монстр-трак, янтарно-оранжевая палитра, эмодзи вместо иконок) на нейтральное: палитра «тёплый песок» на семантических токенах, медвежонок-маскот, иконки lucide и автоматическая тёмная тема.

**Architecture:** Палитра живёт в одном месте как данные (`src/lib/palette.ts`) и оттуда расходится тремя путями: в CSS-переменные `app/globals.css`, в семантические цвета `tailwind.config.ts` и в тесты. Тёмная тема — вторая группа значений тех же переменных внутри `@media (prefers-color-scheme: dark)`, поэтому компоненты правятся один раз. Расхождение между данными и CSS ловится тестом, а не глазами.

**Tech Stack:** Next.js 14 (App Router), TypeScript, Tailwind CSS 3, Vitest + Testing Library, lucide-react.

**Spec:** `docs/superpowers/specs/2026-09-28-neutral-restyle-design.md`

---

## Порядок и почему он такой

Сначала данные и чистые функции (задачи 1–3), потом айдентика (4–8), потом
интерфейс (9–11). Каждая задача оставляет приложение в рабочем состоянии: тесты
зелёные, сборка проходит. Перекраска экранов идёт последней, потому что к тому
моменту токены уже существуют и подставлять нужно готовые имена.

**Ветка:** работа идёт в `restyle-neutral` — она уже создана, в ней лежит
коммит со спеком.

## Структура файлов

**Создаются:**

| Файл | Ответственность |
|---|---|
| `src/lib/contrast.ts` | чистый расчёт яркости и контраста по WCAG 2.1 |
| `src/lib/contrast.test.ts` | тесты расчёта |
| `src/lib/palette.ts` | палитра как данные: единственный источник значений |
| `src/lib/palette.test.ts` | требования к контрасту пар + сверка с `globals.css` |
| `src/lib/brand.ts` | `APP_NAME`, `APP_DESCRIPTION` |
| `src/lib/brand.test.ts` | имя доехало до манифеста и до `sw.js` |
| `app/manifest.ts` | манифест PWA из кода |
| `src/components/kids/BearMark.tsx` | векторный маскот |
| `src/components/kids/BearMark.test.tsx` | знак рисуется и подписан |

**Переписываются:** `app/globals.css`, `tailwind.config.ts`,
`scripts/generate-icon.js`, `public/sw.js`,
`src/components/SafePlayer/SafePlayer.tsx`.

**Правятся по палитре:** детские экраны и компоненты, все экраны админки.

**Удаляются:** `src/components/kids/TruckMark.tsx`,
`public/manifest.webmanifest`.

---

## Task 1: Чистый расчёт контраста

Отдельный модуль без зависимостей: его единственная работа — считать отношение
контраста двух цветов. Всё остальное в задачах ниже опирается на него.

**Files:**
- Create: `src/lib/contrast.ts`
- Test: `src/lib/contrast.test.ts`

- [ ] **Step 1: Написать падающий тест**

Создай `src/lib/contrast.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { toChannels, relativeLuminance, contrastRatio } from './contrast'

describe('toChannels', () => {
  it('разбирает шестизначный hex', () => {
    expect(toChannels('#FAF6F0')).toEqual([250, 246, 240])
  })

  it('не различает регистр и терпит пробелы', () => {
    expect(toChannels('  #b14e38  ')).toEqual([177, 78, 56])
  })

  it('отвергает всё, что не шестизначный hex', () => {
    expect(() => toChannels('#fff')).toThrow()
    expect(() => toChannels('rgb(0,0,0)')).toThrow()
  })
})

describe('relativeLuminance', () => {
  it('у белого 1, у чёрного 0', () => {
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 5)
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 5)
  })
})

describe('contrastRatio', () => {
  it('предельное отношение чёрного и белого — 21', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 2)
  })

  it('цвет сам с собой даёт 1', () => {
    expect(contrastRatio('#B14E38', '#B14E38')).toBeCloseTo(1, 5)
  })

  it('порядок аргументов не важен', () => {
    const a = contrastRatio('#FAF6F0', '#3D3A36')
    const b = contrastRatio('#3D3A36', '#FAF6F0')
    expect(a).toBeCloseTo(b, 10)
  })
})
```

- [ ] **Step 2: Запустить тест и убедиться, что он падает**

Run: `npx vitest run src/lib/contrast.test.ts`
Expected: FAIL — `Failed to resolve import "./contrast"`.

- [ ] **Step 3: Написать реализацию**

Создай `src/lib/contrast.ts`:

```ts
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
```

- [ ] **Step 4: Запустить тест и убедиться, что он проходит**

Run: `npx vitest run src/lib/contrast.test.ts`
Expected: PASS, 7 тестов.

- [ ] **Step 5: Коммит**

```bash
git add src/lib/contrast.ts src/lib/contrast.test.ts
git commit -m "feat(design): add WCAG contrast calculation"
```

---

## Task 2: Палитра как данные

Палитра описывается один раз в TypeScript. Отсюда её берут тесты, манифест и
генератор иконок; CSS получает те же значения в задаче 3 и сверяется с этим
файлом тестом.

**Files:**
- Create: `src/lib/palette.ts`
- Test: `src/lib/palette.test.ts`

- [ ] **Step 1: Написать падающий тест**

Создай `src/lib/palette.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { contrastRatio } from './contrast'
import { LIGHT, DARK, cssVar, toRgbTriple, type Theme, type Token } from './palette'

const THEMES: Record<string, Theme> = { светлая: LIGHT, тёмная: DARK }

// Пары «текст на фоне», которые обязаны читаться. Порог 4.5:1 — требование
// WCAG 2.1 AA для основного текста; крупному хватило бы 3:1, но мелкого текста
// в этих парах достаточно, чтобы держать общий порог.
const PAIRS: Array<[Token, Token]> = [
  ['ink', 'bg'],
  ['ink', 'surface'],
  ['ink', 'bgHeader'],
  ['inkMuted', 'bg'],
  ['inkMuted', 'surface'],
  ['accent', 'bg'],
  ['accent', 'surface'],
  ['accentInk', 'accent'],
  ['accentInk', 'positive'],
  ['danger', 'bg'],
  ['danger', 'surface'],
]

describe('палитра проходит по контрасту', () => {
  for (const [themeName, theme] of Object.entries(THEMES)) {
    for (const [fg, bg] of PAIRS) {
      it(`${themeName}: ${fg} на ${bg} — не меньше 4.5:1`, () => {
        expect(contrastRatio(theme[fg], theme[bg])).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
})

describe('обе темы описаны целиком', () => {
  it('набор токенов совпадает', () => {
    expect(Object.keys(DARK).sort()).toEqual(Object.keys(LIGHT).sort())
  })

  it('все значения — шестизначные hex', () => {
    for (const theme of Object.values(THEMES)) {
      for (const [token, value] of Object.entries(theme)) {
        expect(value, token).toMatch(/^#[0-9A-F]{6}$/)
      }
    }
  })

  it('тёмная тема действительно темнее светлой', () => {
    expect(contrastRatio(LIGHT.bg, '#000000')).toBeGreaterThan(contrastRatio(DARK.bg, '#000000'))
  })
})

describe('перевод в CSS', () => {
  it('имя переменной собирается из имени токена', () => {
    expect(cssVar('bg')).toBe('--bg')
    expect(cssVar('bgHeader')).toBe('--bg-header')
    expect(cssVar('surfaceMuted')).toBe('--surface-muted')
    expect(cssVar('accentInk')).toBe('--accent-ink')
  })

  it('цвет переводится в тройку каналов для rgb()', () => {
    expect(toRgbTriple('#FAF6F0')).toBe('250 246 240')
    expect(toRgbTriple('#1A1714')).toBe('26 23 20')
  })
})
```

- [ ] **Step 2: Запустить тест и убедиться, что он падает**

Run: `npx vitest run src/lib/palette.test.ts`
Expected: FAIL — `Failed to resolve import "./palette"`.

- [ ] **Step 3: Написать реализацию**

Создай `src/lib/palette.ts`:

```ts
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
```

- [ ] **Step 4: Запустить тест и убедиться, что он проходит**

Run: `npx vitest run src/lib/palette.test.ts`
Expected: PASS, 27 тестов (22 пары контраста + 5 остальных).

Если какая-то пара не добрала 4.5:1 — **не понижай порог**. Углуби или осветли
сам токен в `palette.ts` и прогони снова: тест здесь главнее палитры.

- [ ] **Step 5: Коммит**

```bash
git add src/lib/palette.ts src/lib/palette.test.ts
git commit -m "feat(design): add the warm-sand palette as data"
```

---

## Task 3: Токены в CSS и Tailwind

Значения из `palette.ts` переезжают в CSS-переменные и становятся семантическими
цветами Tailwind. Тест сверяет CSS с данными, чтобы файлы не разошлись.

**Files:**
- Modify: `app/globals.css` (переписывается целиком)
- Modify: `tailwind.config.ts`
- Modify: `src/lib/palette.test.ts` (дописывается блок сверки)

- [ ] **Step 1: Дописать падающий тест**

Сначала расширь импорт палитры вверху `src/lib/palette.test.ts` — добавь
`PATTERN_ALPHA`:

```ts
import { LIGHT, DARK, PATTERN_ALPHA, cssVar, toRgbTriple, type Theme, type Token } from './palette'
```

Затем добавь в конец файла:

```ts
import { readFileSync } from 'node:fs'

describe('globals.css не разошёлся с palette.ts', () => {
  const css = readFileSync('app/globals.css', 'utf8')

  // Светлая тема — в :root до медиазапроса, тёмная — внутри него.
  const darkAt = css.indexOf('@media (prefers-color-scheme: dark)')
  const lightPart = css.slice(0, darkAt)
  const darkPart = css.slice(darkAt)

  it('медиазапрос тёмной темы на месте', () => {
    expect(darkAt).toBeGreaterThan(0)
  })

  for (const [token, hex] of Object.entries(LIGHT)) {
    it(`светлая: ${token}`, () => {
      expect(lightPart).toContain(`${cssVar(token as Token)}: ${toRgbTriple(hex)};`)
    })
  }

  for (const [token, hex] of Object.entries(DARK)) {
    it(`тёмная: ${token}`, () => {
      expect(darkPart).toContain(`${cssVar(token as Token)}: ${toRgbTriple(hex)};`)
    })
  }

  it('плотность узора совпадает в обеих темах', () => {
    expect(lightPart).toContain(`--pattern-alpha: ${PATTERN_ALPHA.light};`)
    expect(darkPart).toContain(`--pattern-alpha: ${PATTERN_ALPHA.dark};`)
  })
})

describe('tailwind.config.ts ссылается на переменные', () => {
  const config = readFileSync('tailwind.config.ts', 'utf8')

  for (const token of Object.keys(LIGHT) as Token[]) {
    it(`токен ${token} объявлен цветом`, () => {
      expect(config).toContain(`rgb(var(${cssVar(token)}) / <alpha-value>)`)
    })
  }
})
```

- [ ] **Step 2: Запустить тест и убедиться, что он падает**

Run: `npx vitest run src/lib/palette.test.ts`
Expected: FAIL — медиазапрос не найден, переменные не найдены.

- [ ] **Step 3: Переписать `app/globals.css`**

Замени содержимое файла целиком:

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

/*
 * Палитра «тёплый песок». Значения продублированы из src/lib/palette.ts —
 * импортировать TypeScript в CSS нельзя, поэтому от расхождения защищает тест
 * в src/lib/palette.test.ts: он читает этот файл и сверяет каждую переменную.
 *
 * Цвета лежат тройками каналов, без rgb(): так у Tailwind работают модификаторы
 * прозрачности (bg-accent/20).
 */
:root {
  --bg: 250 246 240;
  --bg-header: 241 231 218;
  --surface: 255 255 255;
  --surface-muted: 237 228 216;
  --border: 228 217 202;
  --ink: 61 58 54;
  --ink-muted: 111 103 95;
  --accent: 177 78 56;
  --accent-ink: 255 255 255;
  --accent-soft: 224 122 95;
  --positive: 78 115 89;
  --danger: 163 63 44;
  --pattern: 224 122 95;
  --pattern-alpha: 0.13;
}

/* Тёмная тема включается системой: ни кнопки, ни хранимого состояния. */
@media (prefers-color-scheme: dark) {
  :root {
    --bg: 26 23 20;
    --bg-header: 36 31 27;
    --surface: 42 36 32;
    --surface-muted: 51 44 39;
    --border: 59 51 44;
    --ink: 242 235 227;
    --ink-muted: 167 156 145;
    --accent: 232 137 111;
    --accent-ink: 26 23 20;
    --accent-soft: 194 85 60;
    --positive: 143 184 154;
    --danger: 224 112 90;
    --pattern: 232 137 111;
    --pattern-alpha: 0.07;
  }
}

body {
  background-color: rgb(var(--bg));
  color: rgb(var(--ink));
}
```

Узор `.pattern-kids` временно пропал — он вернётся в задаче 8, когда будет
нарисован новый тайл. Экран просмотра до тех пор просто без узора; ничего не
ломается.

- [ ] **Step 4: Переписать `tailwind.config.ts`**

```ts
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
```

- [ ] **Step 5: Запустить тесты и сборку**

Run: `npx vitest run src/lib/palette.test.ts`
Expected: PASS, 68 тестов (27 из задачи 2 + 28 сверки с CSS + 13 сверки с конфигом).

Run: `npm run build`
Expected: сборка проходит.

- [ ] **Step 6: Коммит**

```bash
git add app/globals.css tailwind.config.ts src/lib/palette.test.ts
git commit -m "feat(design): wire the palette into CSS variables and Tailwind"
```

---

## Task 4: Имя бренда и манифест из кода

Название сейчас зашито в шести местах. Пять из них накрывает константа; шестое —
`public/sw.js`, туда константа дотянуться не может (статический файл вне сборки),
и там от расхождения защитит тест в задаче 7.

**Files:**
- Create: `src/lib/brand.ts`
- Create: `app/manifest.ts`
- Modify: `app/layout.tsx`
- Delete: `public/manifest.webmanifest`
- Test: `src/lib/brand.test.ts`

- [ ] **Step 1: Написать падающий тест**

Создай `src/lib/brand.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { APP_NAME, APP_DESCRIPTION } from './brand'
import { LIGHT } from './palette'
import manifest from '../../app/manifest'

describe('манифест собирается из константы', () => {
  const m = manifest()

  it('имя и короткое имя — это APP_NAME', () => {
    expect(m.name).toBe(APP_NAME)
    expect(m.short_name).toBe(APP_NAME)
  })

  it('описание — это APP_DESCRIPTION', () => {
    expect(m.description).toBe(APP_DESCRIPTION)
  })

  it('цвета берутся из палитры, а не вписаны руками', () => {
    expect(m.background_color).toBe(LIGHT.bg)
    expect(m.theme_color).toBe(LIGHT.accent)
  })

  it('приложение остаётся устанавливаемым', () => {
    expect(m.display).toBe('standalone')
    expect(m.start_url).toBe('/')
    expect(m.scope).toBe('/')
  })

  it('оба размера иконки объявлены и для any, и для maskable', () => {
    // Типы Next не принимают "any maskable" одной строкой, поэтому каждый файл
    // объявляется дважды.
    const icons = m.icons ?? []
    for (const size of ['192x192', '512x512']) {
      const forSize = icons.filter((i) => i.sizes === size)
      expect(forSize.map((i) => i.purpose).sort()).toEqual(['any', 'maskable'])
    }
  })
})
```

- [ ] **Step 2: Запустить тест и убедиться, что он падает**

Run: `npx vitest run src/lib/brand.test.ts`
Expected: FAIL — `Failed to resolve import "./brand"`.

- [ ] **Step 3: Создать `src/lib/brand.ts`**

```ts
/**
 * Имя продукта в одном месте.
 *
 * «Мультики» — обычное слово: его не зарегистрировать как товарный знак и не
 * найти в поиске. Переименование — вопрос SaaS-этапа, но чтобы оно тогда стоило
 * одной правки, имя собрано здесь уже сейчас.
 *
 * Единственное место, куда эта константа не дотягивается, — офлайн-страница в
 * public/sw.js: статический файл вне сборки, он ничего не импортирует. Там имя
 * остаётся литералом, а от расхождения защищает тест в src/lib/brand.test.ts.
 */
export const APP_NAME = 'Мультики'
export const APP_DESCRIPTION = 'Мультики для детей — только то, что одобрил родитель'
```

- [ ] **Step 4: Создать `app/manifest.ts`**

```ts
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
```

- [ ] **Step 5: Обновить `app/layout.tsx`**

Замени блок `metadata` и `viewport`. Поле `manifest` убирается: при наличии
`app/manifest.ts` Next подставляет ссылку сам, и явное указание дало бы второй
тег `<link rel="manifest">`.

```tsx
import './globals.css'
import type { ReactNode } from 'react'
import { RegisterServiceWorker } from '@/components/pwa/RegisterServiceWorker'
import { APP_NAME, APP_DESCRIPTION } from '@/lib/brand'
import { LIGHT } from '@/lib/palette'

// Автосинхронизация намеренно выключена: каталог обновляется кнопкой
// «Синхронизировать» в админке. Код планировщика сохранён в src/lib/scheduler.ts —
// чтобы включить обратно, достаточно раскомментировать эти две строки.
// import { startScheduler } from '@/lib/scheduler'
// if (typeof window === 'undefined') startScheduler()

export const metadata = {
  title: APP_NAME,
  applicationName: APP_NAME,
  description: APP_DESCRIPTION,
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' },
  // iOS не умеет prompt на установку, но с этими тегами «На экран Домой» открывает
  // приложение без адресной строки — как отдельную аппку.
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: 'default' as const },
}

export const viewport = {
  themeColor: LIGHT.accent,
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  )
}
```

- [ ] **Step 6: Удалить статический манифест**

```bash
git rm public/manifest.webmanifest
```

- [ ] **Step 7: Запустить тесты и проверить манифест в сборке**

Run: `npx vitest run src/lib/brand.test.ts`
Expected: PASS, 5 тестов.

Манифест отдаёт сервер, поэтому нужен собранный запуск. Одной командой, чтобы
сервер гарантированно погас:

```bash
npm run build && (npx next start -p 3100 & SRV=$!; sleep 4; \
  echo "--- манифест ---"; curl -s localhost:3100/manifest.webmanifest; \
  echo "--- тегов rel=manifest: ---"; curl -s localhost:3100/ | grep -o 'rel="manifest"' | wc -l; \
  kill $SRV)
```

Expected:
- в манифесте `"name":"Мультики"` и **восемь** записей в `icons` (два размера × две цели);
- тегов `rel="manifest"` ровно **1** — если два, значит поле `manifest` осталось
  в `metadata` и его надо убрать.

- [ ] **Step 8: Коммит**

```bash
git add src/lib/brand.ts src/lib/brand.test.ts app/manifest.ts app/layout.tsx
git commit -m "feat(brand): single-source the app name and build the manifest from code"
```

---

## Task 5: Маскот

Медвежонок вместо монстр-трака. Ключевая деталь — просвет между ушами и головой:
без него в 36 px круглые уши сливаются с головой, и силуэт перестаёт читаться.
Просвет делается так: сначала голова, поверх неё диск цвета плашки (он же
выедает вырез), поверх — ухо.

**Files:**
- Create: `src/components/kids/BearMark.tsx`
- Test: `src/components/kids/BearMark.test.tsx`
- Delete: `src/components/kids/TruckMark.tsx`

- [ ] **Step 1: Написать падающий тест**

Создай `src/components/kids/BearMark.test.tsx`:

```tsx
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { BearMark } from './BearMark'
import { APP_NAME } from '@/lib/brand'

afterEach(() => cleanup())

describe('BearMark', () => {
  it('подписан именем приложения', () => {
    render(<BearMark />)
    expect(screen.getByRole('img', { name: APP_NAME })).toBeTruthy()
  })

  it('размер задаётся снаружи', () => {
    render(<BearMark size={64} />)
    const svg = screen.getByRole('img', { name: APP_NAME })
    expect(svg.getAttribute('width')).toBe('64')
    expect(svg.getAttribute('height')).toBe('64')
  })

  it('уши отделены от головы вырезом цвета плашки', () => {
    const { container } = render(<BearMark />)
    const halos = container.querySelectorAll('[data-part="ear-halo"]')
    expect(halos.length).toBe(2)
    // Вырез обязан совпадать с плашкой, иначе вместо просвета получится ободок.
    const tile = container.querySelector('[data-part="tile"]')!.getAttribute('fill')
    for (const halo of halos) expect(halo.getAttribute('fill')).toBe(tile)
  })
})
```

- [ ] **Step 2: Запустить тест и убедиться, что он падает**

Run: `npx vitest run src/components/kids/BearMark.test.tsx`
Expected: FAIL — `Failed to resolve import "./BearMark"`.

- [ ] **Step 3: Написать компонент**

Создай `src/components/kids/BearMark.tsx`:

```tsx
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
```

Имя в `aria-label` — литерал, а не `APP_NAME`: компонент серверный по умолчанию,
и лишний импорт ради одного слова здесь не нужен. Тест сверяет их между собой,
так что расхождение поймается.

- [ ] **Step 4: Запустить тест и убедиться, что он проходит**

Run: `npx vitest run src/components/kids/BearMark.test.tsx`
Expected: PASS, 3 теста.

- [ ] **Step 5: Переставить 404 на нового маскота**

`TruckMark` используется в `app/not-found.tsx` — удалить его, не заменив,
означало бы сломать сборку. Замени в этом файле импорт и вызов:

```tsx
import { BearMark } from '@/components/kids/BearMark'
```

```tsx
      <div className="-rotate-6">
        <BearMark size={132} className="rounded-3xl shadow-lg" />
      </div>
```

Цвета этой страницы перекрашиваются позже, в задаче 10 — сейчас меняется только
маскот.

- [ ] **Step 6: Убедиться, что ссылок на трак не осталось, и удалить его**

```bash
grep -rn "TruckMark" app src || echo "ссылок нет"
```

Expected: `ссылок нет`.

```bash
git rm src/components/kids/TruckMark.tsx
```

- [ ] **Step 7: Прогнать тесты и сборку**

Run: `npm test && npm run build`
Expected: всё зелёное. Сборка здесь важнее тестов: она поймала бы оборванный
импорт, если бы `TruckMark` остался где-то ещё.

- [ ] **Step 8: Коммит**

```bash
git add src/components/kids/BearMark.tsx src/components/kids/BearMark.test.tsx app/not-found.tsx
git commit -m "feat(brand): replace the monster truck mascot with a bear"
```

---

## Task 6: Генератор иконок

В `scripts/generate-icon.js` меняются только палитра и сцена. Примитивы
(`roundRect`, `circle`, `ellipse`, `polygon`, `gradientBg`), уменьшение с
усреднением и PNG-энкодер остаются как есть — они к маскоту не относятся.

Добавляется примитив `line`: у медвежонка есть рот, а отрисовать линию нечем.

**Files:**
- Modify: `scripts/generate-icon.js`
- Modify: `public/icon-192.png`, `public/icon-512.png` (перегенерируются)

- [ ] **Step 1: Добавить примитив линии**

Вставь после определения `const circle = ...`:

```js
/** Линия с круглыми торцами: полоса-полигон плюс кружок на каждом конце. */
function line(x0, y0, x1, y1, w, c) {
  const dx = x1 - x0
  const dy = y1 - y0
  const len = Math.hypot(dx, dy) || 1
  const nx = (-dy / len) * (w / 2)
  const ny = (dx / len) * (w / 2)
  polygon([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]], c)
  circle(x0, y0, w / 2, c)
  circle(x1, y1, w / 2, c)
}
```

- [ ] **Step 2: Заменить палитру**

Удали блок `// --- палитра ---` целиком (от `const BLUE_TOP` до `const CHASSIS`)
и поставь на его место:

```js
// --- палитра ---
// Те же цвета, что в src/components/kids/BearMark.tsx: знак один и тот же.
const SAND_TOP = [247, 235, 219]
const SAND_BOT = [233, 214, 190]
const FUR = [224, 122, 95]
const FUR_DARK = [194, 85, 60]
const CREAM = [251, 244, 234]
const INK = [61, 58, 54]
```

- [ ] **Step 3: Заменить сцену**

Удали блок `// --- сцена ---` целиком (от `gradientBg(BLUE_TOP, BLUE_BOT)` до
закрывающей скобки цикла по колёсам, включая функцию `flame`) и поставь:

```js
// --- сцена ---
// Вся геометрия маскота лежит внутри безопасной зоны maskable-иконки — круга
// радиусом 205 (80% от половины стороны) с центром в 256,256. Android обрезает
// иконку по форме своей темы, и всё, что выходит за круг, может быть срезано.
gradientBg(SAND_TOP, SAND_BOT)

// голова
roundRect(118, 168, 394, 416, 124, FUR)

// уши: диск цвета фона выедает вырез в голове, поверх него — само ухо
for (const cx of [152, 360]) {
  circle(cx, 170, 70, SAND_TOP)
  circle(cx, 170, 58, FUR)
  circle(cx, 170, 26, FUR_DARK)
}

// морда
ellipse(256, 338, 86, 64, CREAM)
circle(204, 272, 20, INK)
circle(308, 272, 20, INK)
ellipse(256, 318, 28, 20, INK)
line(256, 338, 256, 358, 9, INK)
line(256, 358, 232, 349, 9, INK)
line(256, 358, 280, 349, 9, INK)
```

Вырез рисуется цветом `SAND_TOP`, а фон — градиент: на высоте ушей (y≈170)
градиент ещё почти не разошёлся, поэтому стык не виден. Если при проверке он
всё же заметен — сделай фон плоским (`gradientBg(SAND_TOP, SAND_TOP)`).

- [ ] **Step 4: Обновить комментарий в шапке файла**

Замени первую строку:

```js
// Генератор иконки: рисуем медвежонка на песочном фоне и кодируем PNG вручную.
```

- [ ] **Step 5: Перегенерировать иконки и посмотреть на них**

Run: `node scripts/generate-icon.js public`
Expected: две строки вида `public/icon-512.png 512x512 ... байт`.

Открой `public/icon-192.png` и проверь глазами: уши отделены от головы
просветом, морда на месте, ничего не обрезано.

- [ ] **Step 6: Коммит**

```bash
git add scripts/generate-icon.js public/icon-192.png public/icon-512.png
git commit -m "feat(brand): draw the bear icon inside the maskable safe zone"
```

---

## Task 7: Офлайн-страница

В `public/sw.js` лежит третья копия монстр-трака — целиком вшитый SVG вместе с
фоном `#fffbeb` и названием. Заменяется на медвежонка в новой палитре.

Тёмной темы у этой страницы не будет: она статическая, без Tailwind, и тащить
туда медиазапрос ради экрана «нет интернета» не стоит.

**Files:**
- Modify: `public/sw.js`
- Modify: `src/lib/brand.test.ts` (дописывается блок)

- [ ] **Step 1: Дописать падающий тест**

Добавь в конец `src/lib/brand.test.ts`:

```ts
import { readFileSync } from 'node:fs'

describe('офлайн-страница в sw.js не разошлась с константой', () => {
  const sw = readFileSync('public/sw.js', 'utf8')

  it('название в <title> совпадает с APP_NAME', () => {
    const titles = [...sw.matchAll(/<title>([^<]+)<\/title>/g)].map((m) => m[1])
    expect(titles.length).toBeGreaterThan(0)
    for (const t of titles) expect(t).toBe(APP_NAME)
  })

  it('подпись знака совпадает с APP_NAME', () => {
    const labels = [...sw.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1])
    expect(labels.length).toBeGreaterThan(0)
    for (const l of labels) expect(l).toBe(APP_NAME)
  })

  it('от монстр-трака не осталось следов', () => {
    expect(sw).not.toContain('#2a8ef0')
    expect(sw).not.toContain('#fffbeb')
  })

  it('офлайн-страница покрашена палитрой', () => {
    expect(sw).toContain(LIGHT.bg)
    expect(sw).toContain(LIGHT.ink)
  })
})
```

- [ ] **Step 2: Запустить тест и убедиться, что он падает**

Run: `npx vitest run src/lib/brand.test.ts`
Expected: FAIL — найдены `#2a8ef0` и `#fffbeb`.

- [ ] **Step 3: Заменить офлайн-страницу**

В `public/sw.js` замени константу `OFFLINE_HTML` целиком:

```js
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
```

- [ ] **Step 4: Запустить тест и убедиться, что он проходит**

Run: `npx vitest run src/lib/brand.test.ts`
Expected: PASS, 9 тестов.

- [ ] **Step 5: Коммит**

```bash
git add public/sw.js src/lib/brand.test.ts
git commit -m "feat(brand): restyle the offline page and guard the name from drift"
```

---

## Task 8: Фоновый узор

Узор возвращается в `globals.css` — теперь из мордочек и следов лап, и цветом из
токена, а не из зашитого в data-URI `#f59e0b`.

Тайл кладётся маской на псевдоэлемент, а цвет берётся из `var(--pattern)`: так
один тайл обслуживает обе темы. Иначе длинную строку data-URI пришлось бы
дублировать внутри медиазапроса и поддерживать две копии.

**Files:**
- Modify: `app/globals.css`

- [ ] **Step 1: Добавить тайл и правило**

Допиши в конец `app/globals.css`:

```css
/*
 * Мультяшный фон детских экранов: мордочки и следы лап. Тайл 140×140, все фигуры
 * целиком внутри тайла, поэтому стыков не видно.
 *
 * Тайл — это МАСКА, а не картинка: цвет приходит из --pattern, поэтому одна и та
 * же строка обслуживает светлую и тёмную тему. Если бы цвет был вшит в data-URI,
 * пришлось бы держать две копии тайла.
 */
:root {
  --pattern-tile: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140' viewBox='0 0 140 140'%3E%3Cg fill='%23000'%3E%3Ccircle cx='24' cy='30' r='8'/%3E%3Ccircle cx='52' cy='30' r='8'/%3E%3Crect x='20' y='28' width='36' height='32' rx='16'/%3E%3Ccircle cx='104' cy='18' r='5'/%3E%3Ccircle cx='116' cy='26' r='5'/%3E%3Ccircle cx='96' cy='28' r='5'/%3E%3Crect x='98' y='34' width='20' height='16' rx='8'/%3E%3Ccircle cx='94' cy='100' r='8'/%3E%3Ccircle cx='122' cy='100' r='8'/%3E%3Crect x='90' y='98' width='36' height='32' rx='16'/%3E%3Ccircle cx='30' cy='92' r='5'/%3E%3Ccircle cx='42' cy='100' r='5'/%3E%3Ccircle cx='22' cy='102' r='5'/%3E%3Crect x='24' y='108' width='20' height='16' rx='8'/%3E%3C/g%3E%3C/svg%3E");
}

/*
 * z-index: 0 на контейнере создаёт контекст наложения, а -1 на псевдоэлементе
 * кладёт узор МЕЖДУ фоном контейнера и его содержимым. Без этого абсолютный
 * псевдоэлемент накрыл бы собой текст и плеер.
 */
.pattern-kids {
  position: relative;
  z-index: 0;
  background-color: rgb(var(--bg));
}

.pattern-kids::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background-color: rgb(var(--pattern) / var(--pattern-alpha));
  -webkit-mask-image: var(--pattern-tile);
  mask-image: var(--pattern-tile);
  -webkit-mask-size: 140px 140px;
  mask-size: 140px 140px;
  -webkit-mask-repeat: repeat;
  mask-repeat: repeat;
}
```

Заливка в самом SVG — `%23000` (чёрный): для маски важна только непрозрачность,
цвет из тайла не используется вообще.

- [ ] **Step 2: Проверить в браузере**

Run: `npm run dev`

Открой `http://localhost:3000/watch/<любой-id-из-каталога>` и проверь:
узор виден, он **под** плеером и текстом, а не поверх; кнопки нажимаются.
Переключи тему системы на тёмную — узор должен остаться видимым и стать глуше.

Если узора не видно вовсе — проверь, что у `.pattern-kids` есть высота (класс
`min-h-screen` на месте).

- [ ] **Step 3: Прогнать тесты и сборку**

Run: `npm test && npm run build`
Expected: тесты зелёные, сборка проходит.

- [ ] **Step 4: Коммит**

```bash
git add app/globals.css
git commit -m "feat(design): repaint the background pattern with a themeable mask"
```

---

## Task 9: Иконки плеера

Эмодзи заменяются на lucide. Попутно чинятся две вещи, которые видно только на
реальном устройстве: тонкая белая линия теряется на светлом кадре, а область
попадания у кнопок — около 24 px вместо положенных 44.

**Files:**
- Modify: `package.json` (зависимость)
- Modify: `src/components/SafePlayer/SafePlayer.tsx`
- Modify: `src/components/SafePlayer/SafePlayer.test.tsx` (дописывается блок)

- [ ] **Step 1: Установить библиотеку**

Run: `npm install lucide-react`
Expected: в `package.json` появляется `"lucide-react": "^1.48.0"`.

Все нужные глифы в этой версии проверены и существуют: `Play`, `Pause`,
`RotateCcw`, `RotateCw`, `Volume2`, `VolumeX`, `Maximize`, `Minimize`.

- [ ] **Step 2: Написать падающий тест**

Добавь в конец `src/components/SafePlayer/SafePlayer.test.tsx`:

```tsx
describe('кнопки плеера пригодны для детского пальца', () => {
  // jsdom не считает вёрстку, измерить реальный размер нечем. Поэтому проверяем
  // договор: на каждой кнопке стоят классы минимального размера 44×44 —
  // рекомендованная цель нажатия.
  const LABELS = [
    /назад 10/i,
    /пауза\/играть/i,
    /вперёд 10/i,
    /звук/i,
    /полный экран/i,
  ]

  it('каждая кнопка не меньше 44×44', () => {
    renderPlayer()
    for (const label of LABELS) {
      const button = screen.getByLabelText(label)
      expect(button.className, String(label)).toContain('min-h-[44px]')
      expect(button.className, String(label)).toContain('min-w-[44px]')
    }
  })

  it('иконки отбиты тенью, иначе теряются на светлом кадре', () => {
    const { container } = renderPlayer()
    const icons = container.querySelectorAll('[data-testid="player-controls"] svg')
    expect(icons.length).toBeGreaterThanOrEqual(5)
    for (const icon of icons) expect(icon.getAttribute('class') ?? '').toContain('drop-shadow')
  })
})
```

Новых хелперов не добавляй: `renderPlayer()` уже есть вверху файла — он
рендерит плеер и сразу отправляет `player:ready`, то есть проводит рукопожатие.
Без него панель управления не дождалась бы готовности и тест бы не нашёл кнопок.

- [ ] **Step 3: Запустить тест и убедиться, что он падает**

Run: `npx vitest run src/components/SafePlayer/SafePlayer.test.tsx`
Expected: FAIL — `min-h-[44px]` в классах не найден.

- [ ] **Step 4: Заменить панель управления**

В `src/components/SafePlayer/SafePlayer.tsx` добавь импорт вверху файла:

```tsx
import { Play, Pause, RotateCcw, RotateCw, Volume2, VolumeX, Maximize, Minimize } from 'lucide-react'
```

Добавь рядом с константой `CONTROLS_HIDE_MS`:

```tsx
// Тонкая белая линия теряется на светлом кадре — на снегу или небе иконки
// пришлось бы искать глазами. Тень возвращает читаемость, не утолщая линию.
const ICON = 'h-6 w-6 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]'
// 44 px — рекомендованный минимум цели нажатия. Видимый размер иконки при этом
// не меняется: место добирается паддингом.
const BTN = 'flex min-h-[44px] min-w-[44px] items-center justify-center'
```

Замени блок с кнопками (`<div className="mt-1 flex items-center gap-4 text-2xl">`
целиком) на:

```tsx
          <div className="mt-1 flex items-center gap-1">
            <button onClick={rewind10} aria-label="Назад 10 секунд" className={BTN}>
              <RotateCcw className={ICON} strokeWidth={2} />
            </button>
            <button onClick={togglePlay} aria-label="Пауза/играть" className={BTN}>
              {playing ? <Pause className={ICON} strokeWidth={2} /> : <Play className={ICON} strokeWidth={2} />}
            </button>
            <button onClick={forward10} aria-label="Вперёд 10 секунд" className={BTN}>
              <RotateCw className={ICON} strokeWidth={2} />
            </button>
            <button
              onClick={toggleMute}
              className={`${BTN} ml-auto`}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            >
              {muted ? <VolumeX className={ICON} strokeWidth={2} /> : <Volume2 className={ICON} strokeWidth={2} />}
            </button>
            <button
              onClick={toggleFullscreen}
              aria-label={cssFullscreen ? 'Выйти из полного экрана' : 'Полный экран'}
              className={BTN}
            >
              {cssFullscreen ? <Minimize className={ICON} strokeWidth={2} /> : <Maximize className={ICON} strokeWidth={2} />}
            </button>
          </div>
```

- [ ] **Step 5: Уплотнить нижний градиент**

В том же файле, в панели управления, замени `from-black/80` на `from-black/90`:

```tsx
          className={`absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 to-transparent p-3 text-white transition-opacity duration-300 ${
```

- [ ] **Step 6: Перекрасить экран «видео недоступно»**

Замени блок `if (handshake.state() === 'failed')`:

```tsx
  if (handshake.state() === 'failed') {
    return (
      <div className="flex h-full min-h-[240px] items-center justify-center rounded-2xl bg-surface-muted font-bold text-ink">
        Видео временно недоступно
      </div>
    )
  }
```

- [ ] **Step 7: Запустить тесты**

Run: `npx vitest run src/components/SafePlayer/SafePlayer.test.tsx`
Expected: PASS — и новые два теста, и все прежние.

Прежние тесты ищут кнопки по `aria-label`, а подписи не менялись, поэтому они
обязаны пройти без правок. Если какой-то упал — это настоящая регрессия,
разбирайся с ней, а не подгоняй тест.

- [ ] **Step 8: Коммит**

```bash
git add package.json package-lock.json src/components/SafePlayer/SafePlayer.tsx src/components/SafePlayer/SafePlayer.test.tsx
git commit -m "feat(player): replace emoji controls with lucide icons and 44px targets"
```

---

## Task 10: Перекраска детской части

Механическая замена палитровых классов Tailwind на токены. Поведение не меняется
нигде.

**Общая таблица замен** (действует и в задаче 11):

| Было | Стало |
|---|---|
| `bg-amber-50` | `bg-bg` |
| `bg-amber-100` (шапка) | `bg-bg-header` |
| `bg-amber-100` (подложка превью, плашки) | `bg-surface-muted` |
| `bg-white` | `bg-surface` |
| `bg-gray-50` | `bg-bg` |
| `bg-gray-100` (подложка превью) | `bg-surface-muted` |
| `bg-gray-700`, `bg-gray-900` | `bg-accent` |
| `bg-orange-500` | `bg-accent` |
| `text-white` на акцентной заливке | `text-accent-ink` |
| `text-gray-800`, `text-gray-700` | `text-ink` |
| `text-gray-600`, `text-gray-500`, `text-gray-400` | `text-ink-muted` |
| `text-blue-600` | `text-accent` |
| `text-red-600`, `text-red-700` | `text-danger` |
| `bg-green-500` | `bg-positive` |
| `border`, `border-gray-300` | `border border-border` |
| `divide-y` | `divide-y divide-border` |
| `bg-red-50`, `border-red-300` | `bg-danger/10`, `border-danger/40` |
| `text-amber-900` на `bg-amber-100` | `text-ink` на `bg-surface-muted` |

**Files:**
- Modify: `app/(kids)/layout.tsx`
- Modify: `app/(kids)/page.tsx`, `app/(kids)/search/page.tsx`
- Modify: `app/(kids)/watch/[videoId]/WatchClient.tsx`
- Modify: `src/components/kids/KidsHeader.tsx`, `KidsGrid.tsx`, `VideoCard.tsx`, `ParentGate.tsx`, `KidsLogo.tsx`
- Modify: `app/not-found.tsx`

- [ ] **Step 1: Пройти файлы по таблице**

Пройди каждый файл из списка и примени таблицу замен. Три места требуют внимания
сверх таблицы:

1. **`src/components/kids/KidsHeader.tsx`** — чип остатка времени. Замени
   `bg-green-500 ... text-white` на `bg-positive ... text-accent-ink` и добавь
   иконку вместо эмодзи ⏱:

   ```tsx
   import { Clock } from 'lucide-react'
   ```

   ```tsx
           {remainingMinutes !== null ? (
             <span className="flex items-center gap-1 rounded-xl bg-positive px-3 py-1.5 text-xs font-bold text-accent-ink">
               <Clock className="h-3.5 w-3.5" strokeWidth={2} /> {remainingMinutes} мин
             </span>
           ) : null}
   ```

   Поле поиска: замени `bg-white` на `bg-surface text-ink placeholder:text-ink-muted`
   и убери эмодзи 🔍 из `placeholder`, поставив иконку слева от поля:

   ```tsx
   <form action="/search" className="relative flex-1">
     <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" strokeWidth={2} />
     <input
       name="q"
       placeholder="Что посмотрим?"
       className="w-full rounded-xl bg-surface py-2 pl-9 pr-4 text-sm text-ink placeholder:text-ink-muted"
     />
   </form>
   ```

   Импорт: `import { Clock, Search } from 'lucide-react'`.

2. **`app/(kids)/watch/[videoId]/WatchClient.tsx`** — кнопка «‹ Назад» получает
   иконку:

   ```tsx
   import { ChevronLeft, RotateCcw } from 'lucide-react'
   ```

   ```tsx
         <button
           onClick={() => router.push('/')}
           className="mb-3 flex min-h-[44px] items-center gap-1 rounded-full bg-surface px-4 py-1.5 text-sm font-bold text-ink shadow"
         >
           <ChevronLeft className="h-4 w-4" strokeWidth={2} /> Назад
         </button>
   ```

   Кнопка «↺ Смотреть снова»:

   ```tsx
             <button
               onClick={() => setEnded(false)}
               className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-5 py-2 text-sm font-bold text-accent-ink"
             >
               <RotateCcw className="h-4 w-4" strokeWidth={2} /> Смотреть снова
             </button>
   ```

   Эмодзи 🎉 и ⏰ в текстах **остаются**: это содержание, а не управление.

3. **`src/components/kids/KidsLogo.tsx`** — иконка логотипа сейчас берётся из
   `/icon-192.png`. Оставь как есть: PNG уже перерисован в задаче 6, и в шапке
   растровая иконка выглядит так же, как ярлык приложения. Поменяй только
   подложку на время загрузки: `className="h-9 w-9 rounded-xl"` →
   `className="h-9 w-9 rounded-xl bg-surface-muted"`.

- [ ] **Step 2: Убедиться, что палитровых классов не осталось**

Run:

```bash
grep -rnE "amber-|orange-|gray-[0-9]|green-500|blue-600|red-[0-9]" app/\(kids\) src/components/kids app/not-found.tsx
```

Expected: пусто. Если что-то нашлось — либо дополни замену, либо оставь
осознанно и объясни в комментарии.

- [ ] **Step 3: Прогнать тесты и сборку**

Run: `npm test && npm run build`
Expected: всё зелёное. Тесты детских компонентов ищут элементы по ролям и
подписям, классы им безразличны.

- [ ] **Step 4: Посмотреть глазами**

Run: `npm run dev`

Проверь `/`, `/search?q=что-нибудь`, `/watch/<id>` в светлой и тёмной теме
системы. Убедись, что жест «пять нажатий по логотипу» по-прежнему открывает
пример на умножение.

- [ ] **Step 5: Коммит**

```bash
git add "app/(kids)" src/components/kids app/not-found.tsx
git commit -m "feat(kids): repaint the child-facing screens with palette tokens"
```

---

## Task 11: Перекраска админки

Та же таблица замен из задачи 10. Боковое меню перестаёт быть тёмно-серой
чужеродной панелью и становится частью того же оформления.

**Files:**
- Modify: `app/admin/(dashboard)/layout.tsx`
- Modify: `app/admin/(dashboard)/page.tsx`
- Modify: `app/admin/(dashboard)/source/[sourceId]/page.tsx`
- Modify: `app/admin/(dashboard)/settings/page.tsx`
- Modify: `app/admin/(dashboard)/settings/ChangePasswordForm.tsx`
- Modify: `app/admin/login/page.tsx`
- Modify: `app/admin/AddForm.tsx`
- Modify: `app/admin/not-found.tsx`

- [ ] **Step 1: Перекрасить боковое меню**

В `app/admin/(dashboard)/layout.tsx` замени `aside` и навигацию, заменив эмодзи
на иконки:

```tsx
import { MonitorPlay, Settings, ArrowLeft, LogOut } from 'lucide-react'
import { APP_NAME } from '@/lib/brand'
```

```tsx
      <aside className="w-44 border-r border-border bg-bg-header p-4 text-ink">
        <div className="mb-4 font-extrabold">{APP_NAME} <span className="text-xs text-ink-muted">админка</span></div>
        <nav className="space-y-1 text-sm">
          <Link href="/admin" className="flex items-center gap-2 rounded px-2 py-1 hover:bg-surface">
            <MonitorPlay className="h-4 w-4" strokeWidth={2} /> Каталог
          </Link>
          <Link href="/admin/settings" className="flex items-center gap-2 rounded px-2 py-1 hover:bg-surface">
            <Settings className="h-4 w-4" strokeWidth={2} /> Настройки
          </Link>
          <Link href="/" className="mt-4 flex items-center gap-2 rounded px-2 py-1 hover:bg-surface">
            <ArrowLeft className="h-4 w-4" strokeWidth={2} /> К мультикам
          </Link>
          <form action="/admin/logout" method="post">
            <button className="flex items-center gap-2 px-2 py-1 text-left">
              <LogOut className="h-4 w-4" strokeWidth={2} /> Выйти
            </button>
          </form>
        </nav>
      </aside>
      <main className="flex-1 bg-bg p-6">{children}</main>
```

- [ ] **Step 2: Перекрасить остальные экраны по таблице**

Пройди оставшиеся файлы, применяя общую таблицу замен. Иконки вместо эмодзи и
текстовых значков:

| Место | Файл | Иконка |
|---|---|---|
| «↻ Синхронизировать» | `(dashboard)/page.tsx` | `RefreshCw` |
| «Удалить» (канал, видео) | `(dashboard)/page.tsx` | `Trash2` |
| «Скрыть» / «Показать» | `(dashboard)/page.tsx`, `source/[sourceId]/page.tsx` | `EyeOff` / `Eye` |
| «Найти» | `source/[sourceId]/page.tsx` | `Search` |
| «← Каталог», «← Назад», «Вперёд →» | `source/[sourceId]/page.tsx` | `ArrowLeft`, `ArrowRight` |
| Предупреждение о пароле | `settings/page.tsx` | `TriangleAlert` |

Пример для кнопки синхронизации:

```tsx
        <form action={syncNow}>
          <button className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-accent-ink">
            <RefreshCw className="h-4 w-4" strokeWidth={2} /> Синхронизировать
          </button>
        </form>
```

Пример для предупреждения о стандартном пароле:

```tsx
      {usesDefaultPassword ? (
        <p className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
          Пароль всё ещё стандартный из установки. Смените его — иначе в админку войдёт кто угодно.
        </p>
      ) : null}
```

- [ ] **Step 3: Убедиться, что палитровых классов не осталось**

Run:

```bash
grep -rnE "amber-|orange-|gray-[0-9]|purple-[0-9]|blue-600|red-[0-9]" app/admin
```

Expected: пусто, **кроме** плашек «Канал»/«Плейлист» — они различают два вида
источника цветом, и это осмысленное исключение. Замени их на токены с
прозрачностью, чтобы они жили в обеих темах:

```tsx
<span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
  c.kind === 'PLAYLIST' ? 'bg-ink/10 text-ink' : 'bg-accent/15 text-accent'
}`}>
```

Применить в обоих местах: `(dashboard)/page.tsx` и `source/[sourceId]/page.tsx`.

- [ ] **Step 4: Прогнать тесты и сборку**

Run: `npm test && npm run build`
Expected: всё зелёное.

- [ ] **Step 5: Посмотреть глазами**

Run: `npm run dev`

Зайди в `/admin`, пройди по каталогу, странице источника и настройкам в обеих
темах. Проверь, что предупреждение о стандартном пароле по-прежнему заметно.

- [ ] **Step 6: Коммит**

```bash
git add app/admin
git commit -m "feat(admin): repaint the parent dashboard with palette tokens"
```

---

## Task 12: Финальная проверка

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Обновить README**

В README упоминается монстр-трак: «Иконку можно перерисовать скриптом». Замени
абзац про иконку:

```markdown
На телефоне приложение устанавливается как PWA и называется **«Мультики»**;
`SelfTube` — имя проекта в репозитории. Маскот — медвежонок; иконку можно
перерисовать скриптом `node scripts/generate-icon.js public`.

Оформление живёт в одном месте: палитра описана в `src/lib/palette.ts`, оттуда
она расходится в CSS-переменные `app/globals.css` и в цвета Tailwind. Тёмная
тема включается системной настройкой. Контраст пар проверяется тестом, а не на
глаз, поэтому менять цвета следует в `palette.ts` и прогонять `npm test`.
```

- [ ] **Step 2: Полная проверка**

Run: `npx tsc --noEmit`
Expected: пусто.

Run: `npm test`
Expected: все тесты зелёные. Было 128 до начала работы; должно стать заметно
больше за счёт новых.

Run: `npm run build`
Expected: сборка проходит.

- [ ] **Step 3: Ручной чек-лист на телефоне**

Нужно настоящее устройство, эмулятор не покажет главного.

- [ ] Иконка на экране «Домой»: медвежонок целиком, ничего не срезано формой темы
- [ ] Светлая и тёмная тема на `/`, `/search`, `/watch/<id>`, `/admin`
- [ ] Иконки плеера видны поверх светлого кадра (найди видео со снегом или небом)
- [ ] В кнопки плеера удаётся попасть пальцем с первого раза
- [ ] Пять нажатий по логотипу открывают пример на умножение
- [ ] Офлайн-страница: выключи сеть и перезагрузи — медвежонок и «Нет интернета»

- [ ] **Step 4: Коммит**

```bash
git add README.md
git commit -m "docs: describe the palette and the bear mascot"
```

---

## Проверка плана по спеку

| Требование спека | Задача |
|---|---|
| Палитра «тёплый песок», светлая и тёмная | 2, 3 |
| Семантические имена токенов | 2 |
| Контраст расчётом, порог 4.5:1 | 1, 2 |
| `accent-ink` и углублённый `positive` | 2 |
| Переменные тройками каналов, `<alpha-value>` | 2, 3 |
| Тёмная тема по `prefers-color-scheme` | 3 |
| `BearMark` с просветом между ушами | 5 |
| Генератор иконок, безопасная зона maskable | 6 |
| Узор через маску, один тайл на обе темы | 8 |
| `APP_NAME` в одном месте, шесть мест-потребителей | 4, 7 |
| `app/manifest.ts` вместо статического файла | 4 |
| Офлайн-страница в `sw.js` | 7 |
| lucide, обводка 2, тень, цели 44 px | 9 |
| Эмодзи остаются в детских текстах | 10 |
| Охват: детская часть и админка | 10, 11 |
| Существующие тесты остаются зелёными | 5, 9, 10, 11, 12 |
