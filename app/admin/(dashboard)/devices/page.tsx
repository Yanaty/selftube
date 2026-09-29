import { Plus, X } from 'lucide-react'
import { requireParent } from '@/lib/session'
import { db } from '@/lib/db'
import { listDevices } from '@/domain/devices/device-service'
import { createCodeAction, revokeDeviceAction } from './actions'

export const dynamic = 'force-dynamic'

export default async function DevicesPage() {
  const parent = await requireParent()
  const [devices, codes] = await Promise.all([
    listDevices(parent.accountId),
    db.pairingCode.findMany({
      where: { accountId: parent.accountId, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return (
    <div className="max-w-xl space-y-5">
      <h1 className="text-xl font-bold text-ink">Устройства</h1>
      <p className="text-sm text-ink-muted">
        Чтобы ребёнок смотрел мультики на планшете, создайте код и наберите его на этом планшете.
        Пароль на детское устройство вводить не нужно.
      </p>

      <form action={createCodeAction}>
        <button className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-accent px-4 py-2 font-bold text-accent-ink">
          <Plus className="h-4 w-4" strokeWidth={2} /> Создать код
        </button>
      </form>

      {codes.length > 0 ? (
        <div className="space-y-2">
          {codes.map((c) => (
            <div key={c.code} className="rounded-xl border border-border bg-surface p-3 text-center">
              <div className="text-3xl font-extrabold tracking-[0.3em] text-ink">{c.code}</div>
              <div className="mt-1 text-xs text-ink-muted">
                действует до {c.expiresAt.toLocaleTimeString('ru')}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="divide-y divide-border rounded-xl border border-border bg-surface">
        {devices.length === 0 ? (
          <p className="p-3 text-sm text-ink-muted">Пока ни одного устройства</p>
        ) : (
          devices.map((d) => (
            <div key={d.id} className="flex items-center gap-3 p-3">
              <div className="flex-1">
                <div className="text-sm font-bold text-ink">{d.name}</div>
                <div className="text-xs text-ink-muted">
                  привязано {d.createdAt.toLocaleDateString('ru')}
                  {d.lastSeenAt ? ` · заходило ${d.lastSeenAt.toLocaleDateString('ru')}` : ' · ещё не заходило'}
                </div>
              </div>
              <form action={revokeDeviceAction}>
                <input type="hidden" name="deviceId" value={d.id} />
                <button className="flex items-center gap-1 text-xs text-danger">
                  <X className="h-3.5 w-3.5" strokeWidth={2} /> Отвязать
                </button>
              </form>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
