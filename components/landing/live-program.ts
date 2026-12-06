import { explorerPath, formatAmount, programURL, realms, type Lane } from '@/lib/budget'
import { EMERGENCY_RESERVE } from '@/lib/spending'

export const LIVE_PROGRAM = {
  id: '1',
  release: '3',
  title: 'Gno Core Q4 Shared Grant',
  balance: {
    funded: '1000000',
    available: '200000',
    reserved: '500000',
    paid: '300000',
  },
  reserveFloor: EMERGENCY_RESERVE.toString(),
  // These figures are a snapshot. They matched GetProgram(1) and Reimbursements expense #1 on Onyx at this block.
  snapshotHeight: '1597517',
  expense: { lane: 'reimbursements', id: '1', requested: '300000', paid: '300000' },
} as const

export const LIVE_SNAPSHOT_LABEL = `Snapshot · block ${formatAmount(LIVE_PROGRAM.snapshotHeight)}`

export const LIVE_FREE_BALANCE = (BigInt(LIVE_PROGRAM.balance.available) - EMERGENCY_RESERVE).toString()
export const LIVE_PROGRAM_URL = programURL(LIVE_PROGRAM.release, LIVE_PROGRAM.id)

export function liveSpendingCheckURL(amount: string, lane: Lane) {
  const params = new URLSearchParams({ program: LIVE_PROGRAM.id, release: LIVE_PROGRAM.release, amount, checkLane: lane })
  return `/treasury/check?${params}`
}

export const LIVE_SPENDING_CHECK_URL = liveSpendingCheckURL('200000', 'reimbursements')
export const RESERVE_FLOOR_PROOF_URL = explorerPath(
  realms(LIVE_PROGRAM.release).treasury,
  `${LIVE_PROGRAM.id}/check/reimbursements/150000`,
)
