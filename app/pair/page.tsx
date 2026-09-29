import { BearMark } from '@/components/kids/BearMark'
import { APP_NAME } from '@/lib/brand'
import { PairForm } from './PairForm'
import { pairByCode, pairByParentLogin } from './actions'

export const dynamic = 'force-dynamic'

export default function PairPage() {
  return (
    <div className="pattern-kids flex min-h-screen flex-col items-center justify-center gap-4 p-6">
      <BearMark size={96} className="rounded-3xl shadow-lg" />
      <h1 className="text-xl font-extrabold text-ink">{APP_NAME}</h1>
      <p className="max-w-xs text-center text-sm text-ink-muted">
        Чтобы начать смотреть, попросите родителя открыть настройки и создать код для этого устройства.
      </p>
      <div className="w-full max-w-xs">
        <PairForm pairByCode={pairByCode} pairByParentLogin={pairByParentLogin} />
      </div>
    </div>
  )
}
