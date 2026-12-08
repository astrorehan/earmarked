import { formatReadableAmount, formatReadableNumber } from './assets'
import type { Bucket } from './budget'

export type LeftoverPreview = {
  live: bigint
  backing: bigint
  backingPercent: number
  backingLabel: string
  deposit?: bigint
  immediateRefund?: bigint
}

/**
 * Computes the contribution-weighted leftover preview for a deposit into a bucket.
 * Backing B = Available + Reserved.
 * Returns null when live == 0, B == 0 (fresh epoch at 100%), or B >= live (fully backed).
 * When a positive deposit d is provided, computes immediateRefund = floor(d * (B + d) / (live + d)).
 */
export function previewPooledLeftovers(
  bucket: Pick<Bucket, 'contributed' | 'balance'>,
  depositAmount?: bigint | string | null,
): LeftoverPreview | null {
  const live = BigInt(bucket.contributed)
  const backing = BigInt(bucket.balance.available) + BigInt(bucket.balance.reserved)
  if (live <= 0n || backing <= 0n || backing >= live) return null

  const backingPercent = Number((backing * 100n) / live)
  const backingLabel = backingPercent < 1 ? '<1%' : `${backingPercent}%`

  let deposit: bigint | undefined
  if (typeof depositAmount === 'bigint' && depositAmount > 0n) {
    deposit = depositAmount
  } else if (typeof depositAmount === 'string' && /^[1-9][0-9]*$/.test(depositAmount.trim())) {
    deposit = BigInt(depositAmount.trim())
  }

  const immediateRefund =
    deposit !== undefined ? (deposit * (backing + deposit)) / (live + deposit) : undefined

  return {
    live,
    backing,
    backingPercent,
    backingLabel,
    deposit,
    immediateRefund,
  }
}

export function formatLeftoverPreviewNote(
  preview: LeftoverPreview,
  unit: string,
  earmark = '',
): string {
  const subject = earmark ? "This team's earmark" : 'The general fund'
  const backingFraction = `${formatReadableNumber(preview.backing.toString(), unit)} of ${formatReadableAmount(preview.live.toString(), unit)}`
  const first = `${subject} is backed at ${preview.backingLabel} (${backingFraction} contributed is still unspent).`
  if (preview.immediateRefund !== undefined) {
    return `${first} Leftovers are shared by contribution, so if it were refunded right after your deposit you would get back about ${formatReadableAmount(preview.immediateRefund.toString(), unit)}.`
  }
  return `${first} Leftovers are shared by contribution, so a new deposit joins the pool with earlier spent contributions.`
}

export function formatDepositLeftoverWarning(
  preview: LeftoverPreview,
  earmark = '',
): string {
  const subject = earmark ? 'This earmark' : 'The general fund'
  return `${subject} has already spent part of what donors gave. If it closes now, every donor, including you, gets the same share of what is left: about ${preview.backingLabel} of what they gave.`
}
