'use client'

import { Status } from '@/components/ui'
import { isSettleReady, type Reservation } from '@/lib/budget'

/** Where a request's money is, in the words the plan uses too. */
const ITEM_LABELS = {
  reserved: 'Waiting for approval',
  approved: 'Ready to collect',
  rejected: 'Not approved',
  expired: 'Ran out of time',
  canceled: 'Canceled',
} as const

export function ItemStatus({ item, height = '0', frozen = false }: { item: Reservation; height?: string; frozen?: boolean }) {
  if (item.paid) return <Status tone="green">Paid</Status>
  if (item.canExpire) return <Status tone="amber">Out of time</Status>
  // A frozen team cannot finalize anything, so a settle-ready proposal waits for the unfreeze.
  if (isSettleReady(item, height)) return frozen ? <Status tone="muted">Team frozen</Status> : <Status tone="amber">Ready to finalize</Status>
  // Only optimistic items carry a review window end: they pay out unless a guardian vetoes, so nobody approves them.
  if (item.status === 'reserved' && item.challengeEnd) return <Status tone="violet">In review window</Status>
  const tone = { reserved: 'violet', approved: 'amber', rejected: 'red', expired: 'amber', canceled: 'muted' } as const
  return <Status tone={tone[item.status]}>{ITEM_LABELS[item.status]}</Status>
}
