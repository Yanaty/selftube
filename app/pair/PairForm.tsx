'use client'
import { useState } from 'react'
import { useFormState } from 'react-dom'

// Форма состояния — как в app/admin/AddForm.tsx: начальное значение { error: '' },
// поэтому проверять на существование объекта не нужно.
type Action = (prev: unknown, formData: FormData) => Promise<{ error: string }>

export function PairForm({ pairByCode, pairByParentLogin }: { pairByCode: Action; pairByParentLogin: Action }) {
  const [mode, setMode] = useState<'code' | 'parent'>('code')
  const [codeState, codeAction] = useFormState(pairByCode, { error: '' })
  const [loginState, loginAction] = useFormState(pairByParentLogin, { error: '' })

  if (mode === 'parent') {
    return (
      <form action={loginAction} className="space-y-3">
        <input name="email" type="email" placeholder="Почта родителя" required
          className="w-full rounded-xl border border-border bg-surface p-3 text-ink" />
        <input name="password" type="password" placeholder="Пароль" required
          className="w-full rounded-xl border border-border bg-surface p-3 text-ink" />
        {loginState.error ? <p className="text-sm text-danger">{loginState.error}</p> : null}
        <button className="min-h-[44px] w-full rounded-xl bg-accent px-4 font-bold text-accent-ink">
          Привязать это устройство
        </button>
        <button type="button" onClick={() => setMode('code')} className="w-full text-sm text-ink-muted underline">
          У меня есть код
        </button>
      </form>
    )
  }

  return (
    <form action={codeAction} className="space-y-3">
      <input name="code" placeholder="Код из админки" required autoComplete="off"
        inputMode="text" autoCapitalize="characters"
        className="w-full rounded-xl border border-border bg-surface p-3 text-center text-2xl tracking-[0.3em] text-ink" />
      <input name="name" placeholder="Чьё это устройство? Например, «Планшет Миши»"
        className="w-full rounded-xl border border-border bg-surface p-3 text-ink" />
      {codeState.error ? <p className="text-sm text-danger">{codeState.error}</p> : null}
      <button className="min-h-[44px] w-full rounded-xl bg-accent px-4 font-bold text-accent-ink">
        Привязать
      </button>
      <button type="button" onClick={() => setMode('parent')} className="w-full text-sm text-ink-muted underline">
        Я родитель, войти по паролю
      </button>
    </form>
  )
}
