import type { Action, Field } from './actions'
import { formatDecimalAmount } from './assets'
import { formatGnot, hasEarmarks } from './budget'
import { gasForCall, type Call } from './wallet'

const PROBE_ADDRESSES = [
  'g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5',
  'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6',
  'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p',
  'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt',
  'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8',
  'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7',
  'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct',
  'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6',
] as const

function probeFieldValue(
  field: Field,
  addrOffset: number,
  altAsset: boolean,
  commitment?: string,
): { value: string; nextAddrOffset: number } {
  let nextAddrOffset = addrOffset
  const nextAddress = () => {
    const address = PROBE_ADDRESSES[nextAddrOffset % PROBE_ADDRESSES.length]
    nextAddrOffset++
    return address
  }

  switch (field.kind) {
    case 'select':
      return { value: field.defaultValue ?? field.options?.[0]?.value ?? '', nextAddrOffset }
    case 'address':
      return { value: nextAddress(), nextAddrOffset }
    case 'addresses': {
      const list = [nextAddress(), nextAddress(), nextAddress()].join(',')
      return { value: list, nextAddrOffset }
    }
    case 'id':
      return { value: field.defaultValue ?? field.example ?? field.min ?? (field.allowZero ? '0' : '1'), nextAddrOffset }
    case 'amount':
      return {
        value: field.defaultValue ?? field.example ?? field.min ?? field.max ?? '100000',
        nextAddrOffset,
      }
    case 'blocks':
      return {
        value: field.defaultValue ?? field.example ?? field.min ?? field.max ?? '100',
        nextAddrOffset,
      }
    case 'digest':
      return { value: commitment ?? 'a'.repeat(64), nextAddrOffset }
    case 'boolean':
      return { value: field.defaultValue ?? 'false', nextAddrOffset }
    case 'lane':
      return { value: field.defaultValue ?? field.example ?? 'preview-team', nextAddrOffset }
    case 'realm':
    case 'policyRealm':
      return { value: field.defaultValue ?? field.example ?? 'gno.land/r/example/preview/v6', nextAddrOffset }
    case 'asset':
      return { value: altAsset ? 'uother' : (field.defaultValue ?? field.example ?? 'ugnot'), nextAddrOffset }
    case 'text':
      return { value: field.defaultValue ?? field.example ?? 'gno.land/r/gnoland/wugnot.wugnot', nextAddrOffset }
  }
}

function parseMaxDepositGnot(maxDeposit: string): string | null {
  const match = /^([0-9]+)ugnot$/.exec(maxDeposit.trim())
  if (!match) return null
  return formatDecimalAmount(match[1], 'ugnot')
}

/**
 * Returns the short confirm-step cost line for a release 5, release 6 or mainnet write call: its gas fee and the most
 * storage deposit it may lock. Null for older releases.
 */
export function storageDepositHintForCall(call: Pick<Call, 'release' | 'method'> | null | undefined): string | null {
  if (!call || !hasEarmarks(call.release)) return null
  const { gasFee, maxDeposit } = gasForCall(call)
  const gnot = parseMaxDepositGnot(maxDeposit)
  if (!gnot) return null
  return `Gas fee ${formatGnot(String(gasFee))}. It may also lock up to ${gnot} GNOT of storage deposit for the data it writes.`
}

/** Safely probes an Action's prepare function to inspect its release and method without mutating state. */
export function probeActionCall(
  action: Pick<Action, 'fields' | 'prepare' | 'fundContext' | 'tokenFunding' | 'evidence'>,
): Pick<Call, 'release' | 'method'> | null {
  const fields = action.fields ?? []
  const attempts: { addrOffset: number; altAsset: boolean }[] = [
    { addrOffset: 0, altAsset: false },
    { addrOffset: 3, altAsset: true },
    { addrOffset: 6, altAsset: false },
  ]
  for (const attempt of attempts) {
    let offset = attempt.addrOffset
    const values = fields.map((field) => {
      const res = probeFieldValue(field, offset, attempt.altAsset, action.evidence?.commitment)
      offset = res.nextAddrOffset
      return res.value
    })
    try {
      const call = action.prepare(values)
      if (call?.release && call?.method) {
        return { release: call.release, method: call.method }
      }
    } catch {
      /* Try next placeholder combination. */
    }
  }
  const fallbackRelease = action.fundContext?.program.release ?? action.tokenFunding?.release
  if (fallbackRelease && hasEarmarks(fallbackRelease)) {
    return { release: fallbackRelease, method: 'Fund' }
  }
  return null
}

/**
 * Computes the confirm-step storage deposit hint for an ActionDialog.
 * Returns null when the action already has a legacy v4 storageDepositEstimate or targets releases 1–4.
 */
export function actionStorageDepositHint(
  action: Pick<Action, 'fields' | 'prepare' | 'fundContext' | 'tokenFunding' | 'evidence' | 'storageDepositEstimate'>,
): string | null {
  if (action.storageDepositEstimate) return null
  return storageDepositHintForCall(probeActionCall(action))
}
