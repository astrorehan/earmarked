import { isPositiveInt64, isRelease, normalizeHash, type Release } from './budget'
import type { Receipt } from './wallet'

export type TransactionLookup = {
  status: Receipt['status']
  id: string | null
  release?: Release
  error?: string
}

export function needsConfirmation(receipt: Receipt) {
  return Boolean(
    receipt.hash &&
    (receipt.status === 'submitted' ||
      (receipt.method === 'CreateProgram' &&
        receipt.status === 'confirmed' &&
        !receipt.program &&
        !receipt.checked)),
  )
}

export function reconcileReceipt(receipt: Receipt, result: TransactionLookup): Receipt {
  if (result.status === 'submitted') return receipt
  const program =
    receipt.method === 'CreateProgram' &&
    result.release === receipt.release &&
    isPositiveInt64(result.id)
      ? result.id
      : receipt.program
  return { ...receipt, program, status: result.status, error: result.error, checked: true }
}

export function restoreReceipts(serialized: string | null): Receipt[] {
  try {
    const list = JSON.parse(serialized ?? '[]')
    if (!Array.isArray(list)) return []
    return list
      .filter(
        (item): item is Receipt =>
          item &&
          isRelease(item.release) &&
          normalizeHash(item.hash) === item.hash &&
          typeof item.hash === 'string' &&
          typeof item.method === 'string' &&
          (item.program === undefined || isPositiveInt64(item.program)) &&
          ['submitted', 'confirmed', 'rejected'].includes(item.status),
      )
      .slice(0, 12)
  } catch {
    return []
  }
}
