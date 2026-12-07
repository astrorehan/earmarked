import { explorerPath, formatAmount, programURL, realms, SHOWCASES, transactionLink, type Lane } from '@/lib/budget'

/**
 * The live release 5 showcase, Fund #2, as the landing page and the docs show it. The figures are a snapshot: they
 * matched GetProgram(2) and the fund's gnoweb ledger on Onyx at `snapshotHeight`.
 */
export const LIVE_PROGRAM = {
  id: SHOWCASES.live.program,
  release: SHOWCASES.live.release,
  title: 'Gno Ecosystem Q1 Earmarked Grant',
  teams: 5,
  balance: {
    funded: '1350000',
    available: '530000',
    reserved: '780000',
    paid: '40000',
  },
  /** Free money held for one team only: Reimbursements 250,000 and the AI agent 80,000. */
  earmarkedFree: '330000',
  /** Free money in the general fund, which any team may reserve down to the floor. */
  generalFree: '200000',
  reserveFloor: '100000',
  snapshotHeight: '1683904',
  /** Maintenance milestone #1: the evidence commitment every reviewer vote must repeat. */
  milestone: { id: '1', commitment: '0fc4d901cb60e13270c8f2b54e901eb3d9e44503154c6be8838d28bb6af4360f' },
  /** The AI agent's first proposal: no guardian vetoed it, a keeper settled it and the payee collected it. */
  agentPayout: {
    id: '1',
    amount: '40000',
    proposedHeight: '1670687',
    settledHeight: '1670719',
    paidHeight: '1670720',
    withdrawTx: '592588aad8e983ab3a8bdca70955aa659d5861a082ba0213a7337e02284de8cd',
  },
} as const

/** General money a routine team can still reserve: what is free above the protected floor. */
export const LIVE_FREE_BALANCE = (BigInt(LIVE_PROGRAM.generalFree) - BigInt(LIVE_PROGRAM.reserveFloor)).toString()

export const LIVE_SNAPSHOT_LABEL = `Snapshot · block ${formatAmount(LIVE_PROGRAM.snapshotHeight)}`

export const LIVE_PROGRAM_URL = programURL(LIVE_PROGRAM.release, LIVE_PROGRAM.id)

export function liveSpendingCheckURL(amount: string, lane: Lane) {
  const params = new URLSearchParams({ program: LIVE_PROGRAM.id, release: LIVE_PROGRAM.release, amount, checkLane: lane })
  return `/treasury/check?${params}`
}

export const LIVE_SPENDING_CHECK_URL = liveSpendingCheckURL('200000', 'reimbursements')

const liveCheck = (lane: string, amount: string) =>
  explorerPath(realms(LIVE_PROGRAM.release).treasury, `${LIVE_PROGRAM.id}/check/${lane}/${amount}`)

/** Onyx refusing a 150,000 ugnot Maintenance request because it would dig into the reserve floor. */
export const RESERVE_FLOOR_PROOF_URL = liveCheck('maintenance', '150000')

/** Onyx refusing a 300,000 ugnot Maintenance request because the free money is earmarked for other teams. */
export const EARMARK_PROOF_URL = liveCheck('maintenance', '300000')

/** Where the AI agent's payout was collected. */
export const AGENT_PAYOUT_TX_URL = transactionLink(LIVE_PROGRAM.agentPayout.withdrawTx)
