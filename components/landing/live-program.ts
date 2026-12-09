import { explorerPath, formatAmount, programURL, realms, SHOWCASES, transactionLink, type PolicyLane } from '@/lib/budget'

/**
 * The live release 6 showcase, Fund #3, as the landing page and the docs show it. The figures are a snapshot: they
 * matched GetProgram(3) and the fund's gnoweb ledger on Onyx at `snapshotHeight`.
 */
export const LIVE_PROGRAM = {
  id: SHOWCASES.live.program,
  release: SHOWCASES.live.release,
  title: 'Gno Ecosystem Q1 Earmarked Grant',
  teams: 5,
  balance: {
    funded: '1350000',
    available: '510000',
    reserved: '800000',
    paid: '40000',
  },
  /** Free money held for one team only: Reimbursements 250,000 and the AI agent 60,000. */
  earmarkedFree: '310000',
  /** Free money in the general fund, which any team may reserve down to the floor. */
  generalFree: '200000',
  reserveFloor: '100000',
  snapshotHeight: '1693463',
  /** Per-team caps, usage and free earmarks at `snapshotHeight`. */
  lanes: {
    maintenance: {
      kind: 'maintenance',
      itemCap: '600000',
      periodCap: '800000',
      used: '300000',
      earmarkFree: '0',
      canBreachFloor: false,
    },
    reimbursements: {
      kind: 'reimbursements',
      itemCap: '400000',
      periodCap: '600000',
      used: '150000',
      earmarkFree: '250000',
      canBreachFloor: false,
    },
    operations: {
      kind: 'escalation',
      itemCap: '300000',
      periodCap: '600000',
      used: '120000',
      earmarkFree: '0',
      canBreachFloor: false,
    },
    emergency: {
      kind: 'optimistic',
      itemCap: '250000',
      periodCap: '400000',
      used: '180000',
      earmarkFree: '0',
      canBreachFloor: true,
    },
    agent: {
      kind: 'optimistic',
      itemCap: '50000',
      periodCap: '150000',
      used: '90000',
      earmarkFree: '60000',
      canBreachFloor: false,
    },
  },
  /** Maintenance milestone #1: the evidence commitment every reviewer vote must repeat. */
  milestone: { id: '1', commitment: 'ad85b3de5210930b8e9817a0a582101142d7756518cc9173d122622e35a986bb' },
  /** The AI agent's first proposal: no guardian vetoed it, a keeper settled it and the payee collected it. */
  agentPayout: {
    id: '1',
    amount: '40000',
    proposedHeight: '1693178',
    settledHeight: '1693211',
    paidHeight: '1693212',
    withdrawTx: '0074195e1c4852a4e8bfa1d76fde149cef26716ef3e6eb983c5cfaa467ce5999',
  },
  /** Named on-chain proof transaction hashes referenced across the landing page. */
  proofs: {
    maintenanceVoteTx: '7471feef09e38d4654f6d6f3cbd66094b1200d693c621623f1550a2dd1c99767',
    partialApprovalTx: 'a33389bb9a9668f75b97214fe80ccbd3d8dce99a4897c2d0da9ab468e4aff7eb',
    agentVetoTx: '816411388a0785409a9aec1ee19c0881d8afa86312999e5fdc6a28229d5eee2f',
    settledRedeemTx: '67ed1716fe5f1d3c0072fe81eed34e5d75d22ab0d45eb49e476d357aa4e7f936',
  },
} as const

/** General money a routine team can still reserve: what is free above the protected floor. */
export const LIVE_FREE_BALANCE = (BigInt(LIVE_PROGRAM.generalFree) - BigInt(LIVE_PROGRAM.reserveFloor)).toString()

export const LIVE_SNAPSHOT_LABEL = `Snapshot · block ${formatAmount(LIVE_PROGRAM.snapshotHeight)}`

export const LIVE_PROGRAM_URL = programURL(LIVE_PROGRAM.release, LIVE_PROGRAM.id)

/** Release 6 Fund #7, created from the Hackathon prize pool template in one signature. */
export const FUND_7_URL = programURL('6', '7')

export function liveSpendingCheckURL(amount: string, lane: PolicyLane) {
  const params = new URLSearchParams({ program: LIVE_PROGRAM.id, release: LIVE_PROGRAM.release, amount, checkLane: lane })
  return `/treasury/check?${params}`
}

export const LIVE_SPENDING_CHECK_URL = liveSpendingCheckURL('200000', 'reimbursements')

/** Onyx gnoweb link that evaluates CheckSpend for a team and amount on the live fund. */
export function liveCheckURL(lane: string, amount: string) {
  return explorerPath(realms(LIVE_PROGRAM.release).treasury, `${LIVE_PROGRAM.id}/check/${lane}/${amount}`)
}

/** Onyx refusing a 150,000 ugnot Maintenance request because it would dig into the reserve floor. */
export const RESERVE_FLOOR_PROOF_URL = liveCheckURL('maintenance', '150000')

/** Onyx refusing a 300,000 ugnot Maintenance request because the free money is earmarked for other teams. */
export const EARMARK_PROOF_URL = liveCheckURL('maintenance', '300000')

/** Onyx page for Maintenance milestone #1 (program/lane/item). */
export const MILESTONE_PROOF_URL = explorerPath(
  realms(LIVE_PROGRAM.release).maintenance,
  `${LIVE_PROGRAM.id}/maintenance/${LIVE_PROGRAM.milestone.id}`,
)

/** Where the AI agent's payout was collected. */
export const AGENT_PAYOUT_TX_URL = transactionLink(LIVE_PROGRAM.agentPayout.withdrawTx)

/** First reviewer vote on Maintenance milestone #1. */
export const MAINTENANCE_VOTE_TX_URL = transactionLink(LIVE_PROGRAM.proofs.maintenanceVoteTx)

/** Partial approval by the finance approver on Reimbursements. */
export const PARTIAL_APPROVAL_TX_URL = transactionLink(LIVE_PROGRAM.proofs.partialApprovalTx)

/** Guardian veto of an AI agent proposal during the challenge window. */
export const AGENT_VETO_TX_URL = transactionLink(LIVE_PROGRAM.proofs.agentVetoTx)

/** Donor pro-rata Redeem receipt on the settled showcase fund. */
export const SETTLED_REDEEM_TX_URL = transactionLink(LIVE_PROGRAM.proofs.settledRedeemTx)
