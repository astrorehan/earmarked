import {
  explorerPath,
  formatAmount,
  networkOf,
  programURL,
  realms,
  releaseLabel,
  releasePlace,
  SHOWCASES,
  transactionLink,
  type PolicyLane,
} from '@/lib/budget'

/**
 * The live showcase, mainnet Fund #1 (release 6 contracts on Gno.land mainnet), as the landing page and the docs show
 * it. The figures are a snapshot: they matched GetProgram(1) and the fund's gnoweb ledger on mainnet at `snapshotHeight`.
 * The same script built testnet Fund #3 on Onyx with the same figures; docs/evidence/mainnet.json records every step.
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
  snapshotHeight: '2339074',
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
  milestone: { id: '1', commitment: '79956775772146bc7a19d3a9488ae46d8d8e98be5a81dfbadec94bda501c96c2' },
  /** The AI agent's first proposal: no guardian vetoed it, a keeper settled it and the payee collected it. */
  agentPayout: {
    id: '1',
    amount: '40000',
    proposedHeight: '2338810',
    settledHeight: '2338843',
    paidHeight: '2338845',
    withdrawTx: 'b2b08a0a9f86efce12cab8bed83a4c895a7e6db7d6d17289d781856f94c7d1d7',
  },
  /** Named on-chain proof transaction hashes referenced across the landing page. */
  proofs: {
    maintenanceVoteTx: '99002c95fd6d7095953b5728e207ed3889d33ff55e7566e0d2194c26d5d074be',
    /** In the settled showcase (mainnet Fund #4), like settledRedeemTx. */
    partialApprovalTx: '1a0d9be542221f0015bd10533b38f6620e06b322609d4fa1436cad8b6bfc502f',
    agentVetoTx: 'f8b960d395289abc6732e023c934f38de42add926bf275bcf545d4109f43a022',
    settledRedeemTx: 'f6e12df775d2a80cfebf8382e0794e220137966afe47d7c9dd10c88ae0666813',
  },
} as const

/** General money a routine team can still reserve: what is free above the protected floor. */
export const LIVE_FREE_BALANCE = (BigInt(LIVE_PROGRAM.generalFree) - BigInt(LIVE_PROGRAM.reserveFloor)).toString()

/** The live showcase's chain for short copy ("Gno.land"), its place for sentences ("Gno.land mainnet") and its label ("Mainnet"). */
export const LIVE_CHAIN = networkOf(SHOWCASES.live.release).short
export const LIVE_PLACE = releasePlace(SHOWCASES.live.release)
export const LIVE_LABEL = releaseLabel(SHOWCASES.live.release)

export const LIVE_SNAPSHOT_LABEL = `Snapshot · block ${formatAmount(LIVE_PROGRAM.snapshotHeight)}`

export const LIVE_PROGRAM_URL = programURL(LIVE_PROGRAM.release, LIVE_PROGRAM.id)

/** Release 6 Fund #7, created from the Hackathon prize pool template in one signature. */
export const FUND_7_URL = programURL('6', '7')

export function liveSpendingCheckURL(amount: string, lane: PolicyLane) {
  const params = new URLSearchParams({ program: LIVE_PROGRAM.id, release: LIVE_PROGRAM.release, amount, checkLane: lane })
  return `/treasury/check?${params}`
}

export const LIVE_SPENDING_CHECK_URL = liveSpendingCheckURL('200000', 'reimbursements')

/** gnoweb link that evaluates CheckSpend for a team and amount on the live fund. */
export function liveCheckURL(lane: string, amount: string) {
  return explorerPath(LIVE_PROGRAM.release, realms(LIVE_PROGRAM.release).treasury, `${LIVE_PROGRAM.id}/check/${lane}/${amount}`)
}

/** The chain refusing a 150,000 ugnot Maintenance request because it would dig into the reserve floor. */
export const RESERVE_FLOOR_PROOF_URL = liveCheckURL('maintenance', '150000')

/** The chain refusing a 300,000 ugnot Maintenance request because the free money is earmarked for other teams. */
export const EARMARK_PROOF_URL = liveCheckURL('maintenance', '300000')

/** gnoweb page for Maintenance milestone #1 (program/lane/item). */
export const MILESTONE_PROOF_URL = explorerPath(
  LIVE_PROGRAM.release,
  realms(LIVE_PROGRAM.release).maintenance,
  `${LIVE_PROGRAM.id}/maintenance/${LIVE_PROGRAM.milestone.id}`,
)

/** Where the AI agent's payout was collected. */
export const AGENT_PAYOUT_TX_URL = transactionLink(LIVE_PROGRAM.agentPayout.withdrawTx, LIVE_PROGRAM.release)

/** First reviewer vote on Maintenance milestone #1. */
export const MAINTENANCE_VOTE_TX_URL = transactionLink(LIVE_PROGRAM.proofs.maintenanceVoteTx, LIVE_PROGRAM.release)

/** Partial approval by the finance approver on Reimbursements. */
export const PARTIAL_APPROVAL_TX_URL = transactionLink(LIVE_PROGRAM.proofs.partialApprovalTx, LIVE_PROGRAM.release)

/** Guardian veto of an AI agent proposal during the challenge window. */
export const AGENT_VETO_TX_URL = transactionLink(LIVE_PROGRAM.proofs.agentVetoTx, LIVE_PROGRAM.release)

/** Donor pro-rata Redeem receipt on the settled showcase fund. */
export const SETTLED_REDEEM_TX_URL = transactionLink(LIVE_PROGRAM.proofs.settledRedeemTx, LIVE_PROGRAM.release)
