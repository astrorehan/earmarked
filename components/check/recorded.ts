import { DEMO, isLane, isPositiveInt64, type Lane } from '@/lib/budget'
import { EMERGENCY_RESERVE, evaluateSpend } from '@/lib/spending'

/** A spending check against v2 Program 1 as it stood on Onyx at the recorded block. */
export type RecordedCheck = { amount: string; lane: Lane; protect: boolean }

type Query = Record<string, string | string[] | undefined>

export const RECORDED_LANES = {
  maintenance: {
    item: DEMO.maintenanceItemCap,
    period: DEMO.maintenancePeriodCap,
    used: DEMO.maintenance,
    submitter: 'Coordinator',
    request: 'milestone',
  },
  reimbursements: {
    item: DEMO.reimbursementItemCap,
    period: DEMO.reimbursementPeriodCap,
    used: DEMO.reimbursements,
    submitter: 'Expense clerk',
    request: 'reimbursement',
  },
} as const

/** The keys a recorded check reads from a URL. */
export const RECORDED_CHECK_KEYS = ['amount', 'lane', 'reserve', 'program', 'release', 'block'] as const

/** Reads a shared check link. Anything malformed, or pinned to another program or block, is `null`. */
export function parseRecordedCheck(query: Query): RecordedCheck | null {
  const amount = query.amount ?? '200000'
  const lane = query.lane ?? 'reimbursements'
  const reserve = query.reserve ?? '0'
  const recordedBlock = (['program', 'release', 'block'] as const).every(
    (key) => query[key] === undefined || query[key] === DEMO[key],
  )
  if (!recordedBlock || !isPositiveInt64(amount) || !isLane(lane) || (reserve !== '0' && reserve !== '1')) return null
  return { amount, lane, protect: reserve === '1' }
}

/** Runs the treasury's limits for one lane against the recorded balance. */
export function evaluateRecorded(amount: bigint, lane: Lane, protect: boolean) {
  const caps = RECORDED_LANES[lane]
  return evaluateSpend({
    amount,
    itemCap: BigInt(caps.item),
    periodCap: BigInt(caps.period),
    used: BigInt(caps.used),
    available: BigInt(DEMO.balance.available),
    reserveFloor: protect ? EMERGENCY_RESERVE : 0n,
  })
}
