import { explorerPath, programURL, realms } from '@/lib/budget'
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
} as const

export const LIVE_FREE_BALANCE = (BigInt(LIVE_PROGRAM.balance.available) - EMERGENCY_RESERVE).toString()
export const LIVE_PROGRAM_URL = programURL(LIVE_PROGRAM.release, LIVE_PROGRAM.id)
export const LIVE_SPENDING_CHECK_URL = `${LIVE_PROGRAM_URL}#live-spending-check`
export const RESERVE_FLOOR_PROOF_URL = explorerPath(
  realms(LIVE_PROGRAM.release).treasury,
  `${LIVE_PROGRAM.id}/check/reimbursements/150000`,
)
