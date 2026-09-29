'use server'
import { revalidatePath } from 'next/cache'
import { requireParent } from '@/lib/session'
import { createPairingCode, revokeDevice } from '@/domain/devices/device-service'

export async function createCodeAction() {
  const parent = await requireParent()
  await createPairingCode(parent.accountId)
  revalidatePath('/admin/devices')
}

export async function revokeDeviceAction(formData: FormData) {
  const parent = await requireParent()
  await revokeDevice(parent.accountId, String(formData.get('deviceId')))
  revalidatePath('/admin/devices')
}
