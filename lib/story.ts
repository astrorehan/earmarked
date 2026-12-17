import { formatGnot, type Ledger, type SpendConstraint } from './budget'
import {
  addOptimisticLane,
  advanceBlocks,
  aggregateLedger,
  approvePartial,
  assertEarmarkConserved,
  checkLaneSpend,
  closeIssuance,
  createEarmarkFund,
  executeUnfreezeLane,
  finalizeClose,
  freezeLane,
  fundBucket,
  getDonorReceipt,
  proposeOptimistic,
  queueUnfreezeLane,
  redeem,
  reserveItem,
  reviewEscalation,
  settleOptimistic,
  submitEscalation,
  vetoOptimistic,
  withdrawClaim,
  type EarmarkDonorReceipt,
  type EarmarkFundState,
  type EarmarkLaneId,
  type EarmarkLedger,
  type EarmarkSpendCheck,
  type EscalationTier,
} from './earmark-model'
import { evidenceCommitment } from './evidence'
import {
  assertSandboxConserved,
  attemptSandbox,
  checkSandboxSpend,
  createSandbox,
  sandboxLedger,
  SANDBOX_CHALLENGE_BLOCKS,
  stepSandbox,
  type SandboxLane,
  type SandboxRole,
  type SandboxState,
} from './sandbox'
import { sampleSandboxDigest, SANDBOX_PROGRAM_ID } from './sandbox-scenarios'
import type { SpendCheck } from './spending'

export type PayeeId = 'cloudhost' | 'sophie' | 'netops'

export type CastMember = {
  role: SandboxRole
  name: string
  title: string
  shortRole: string
  team: 'fund' | SandboxLane | 'payee'
}

export const STORY_CAST: Record<SandboxRole, CastMember> = {
  sponsor: { role: 'sponsor', name: 'Claire', title: 'Treasurer', shortRole: 'Treasurer', team: 'fund' },
  coordinator: { role: 'coordinator', name: 'Marcus', title: 'Maintenance lead', shortRole: 'Requester', team: 'maintenance' },
  reviewer1: { role: 'reviewer1', name: 'Elena', title: 'Approver', shortRole: 'Approver', team: 'maintenance' },
  reviewer2: { role: 'reviewer2', name: 'Lukas', title: 'Approver', shortRole: 'Approver', team: 'maintenance' },
  reviewer3: { role: 'reviewer3', name: 'Sophie', title: 'Approver', shortRole: 'Approver', team: 'maintenance' },
  clerk: { role: 'clerk', name: 'Hannah', title: 'Files expenses', shortRole: 'Requester', team: 'reimbursements' },
  finance: { role: 'finance', name: 'Oliver', title: 'Finance approver', shortRole: 'Finance', team: 'reimbursements' },
  proposer: { role: 'proposer', name: 'Emma', title: 'Emergency requester', shortRole: 'Requester', team: 'optimistic' },
  guardian: { role: 'guardian', name: 'Henrik', title: 'Guardian', shortRole: 'Guardian', team: 'optimistic' },
  guardian2: { role: 'guardian2', name: 'Darma', title: 'Second guardian', shortRole: 'Guardian 2', team: 'optimistic' },
  observer: { role: 'observer', name: 'Maya', title: 'Viewer', shortRole: 'Viewer', team: 'fund' },
  recipient: { role: 'recipient', name: 'CloudHost', title: 'Payee', shortRole: 'Payee', team: 'payee' },
}

export const STORY_PAYEES: Record<PayeeId, { id: PayeeId; name: string; role: string; team: SandboxLane }> = {
  cloudhost: { id: 'cloudhost', name: 'CloudHost', role: 'Hosting vendor', team: 'reimbursements' },
  sophie: { id: 'sophie', name: 'Sophie', role: 'Audit milestone', team: 'maintenance' },
  netops: { id: 'netops', name: 'NetOps', role: 'Outage recovery', team: 'optimistic' },
}

export const SPEND_LIMIT_LABELS: Record<SpendConstraint, string> = {
  item_cap: 'Limit per request',
  period_cap: 'Budget per period',
  shared_balance: 'Shared fund left',
  reserve_floor: 'After emergency reserve',
  earmarked_elsewhere: 'Available for this team',
  lane_frozen: 'Team status',
  lane_retired: 'Team status',
  exit_window: 'Team status',
}

export type StorySceneMeta = {
  index: number
  title: string
  shortTitle: string
  startStep: number
  startMs: number
}

export type StoryStepKind =
  | 'open'
  | 'reserve'
  | 'approve'
  | 'collect'
  | 'refused'
  | 'veto'
  | 'window'
  | 'settle'
  | 'summary'

export type StoryMotion =
  | { type: 'fund-open' }
  | { type: 'coin'; from: 'fund' | SandboxLane; to: SandboxLane | 'fund' | PayeeId; tone: 'emerald' | 'amber' | 'violet' | 'teal'; amount: bigint }
  | { type: 'approve'; role: SandboxRole; lane: SandboxLane; progress: string }
  | { type: 'shake'; target: SandboxLane | 'reserve'; role: SandboxRole; reason: string }
  | { type: 'countdown'; lane: 'optimistic' }
  | { type: 'summary' }

export type StoryStep = {
  index: number
  sceneIndex: number
  sceneTitle: string
  durationMs: number
  startMs: number
  kind: StoryStepKind
  actor: SandboxRole
  actorName: string
  lane?: SandboxLane
  payeeId?: PayeeId
  amount?: bigint
  caption: string
  logTitle: string
  logDetail: string
  ruleBadge: string
  ruleNote: string
  refused?: boolean
  refusalReason?: string
  spendCheck?: SpendCheck
  motion: StoryMotion
  state: SandboxState
  ledger: Ledger
  paidByPayee: Record<PayeeId, bigint>
  blockedCount: number
  vetoCount: number
}

export type StorySummaryRule = {
  id: string
  outcome: string
  rule: string
  tone: 'emerald' | 'violet' | 'amber' | 'teal'
}

export type StoryData = {
  steps: StoryStep[]
  scenes: StorySceneMeta[]
  totalDurationMs: number
  finalLedger: Ledger
  finalState: SandboxState
  blockedCount: number
  vetoCount: number
  summaryRules: StorySummaryRule[]
}

const SCENE_TITLES = [
  { title: 'Fund opens', shortTitle: 'Fund opens' },
  { title: 'Hosting bill', shortTitle: 'Hosting bill' },
  { title: 'Audit milestone', shortTitle: 'Audit milestone' },
  { title: 'Reserve shield', shortTitle: 'Reserve shield' },
  { title: 'Outage response', shortTitle: 'Outage response' },
  { title: 'Final tally', shortTitle: 'Wrap-up' },
] as const

export const STORY_SUMMARY_RULES: StorySummaryRule[] = [
  {
    id: 'expense',
    outcome: '0.30 GNOT hosting bill paid',
    rule: 'Single finance approver + verified receipt fingerprint',
    tone: 'amber',
  },
  {
    id: 'milestone',
    outcome: '0.50 GNOT audit milestone paid',
    rule: '2 of 3 approvals + payee self-approval blocked',
    tone: 'violet',
  },
  {
    id: 'reserve',
    outcome: '0.20 GNOT extra bill stopped',
    rule: 'Emergency reserve locked for ordinary teams',
    tone: 'amber',
  },
  {
    id: 'emergency',
    outcome: '0.125 GNOT outage fix paid',
    rule: 'Emergency team drew reserve after guardian block & review window',
    tone: 'teal',
  },
]

const FALLBACK_DIGEST = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

async function commitmentFor(lane: SandboxLane, id: number, digest: string) {
  if (globalThis.crypto?.subtle) {
    return evidenceCommitment(SANDBOX_PROGRAM_ID, lane, String(id), digest)
  }
  const tag = `${lane}${id}`.padEnd(64, 'a').replace(/[^a-f0-9]/g, 'b')
  return tag.slice(0, 64)
}

/** Creates the opening frame synchronously so the stage renders immediately without flicker. */
export function initialStoryStep(): StoryStep {
  const state = createSandbox()
  return {
    index: 0,
    sceneIndex: 0,
    sceneTitle: SCENE_TITLES[0].title,
    durationMs: 4200,
    startMs: 0,
    kind: 'open',
    actor: 'sponsor',
    actorName: STORY_CAST.sponsor.name,
    amount: 1_000_000n,
    caption: 'Claire opens the shared fund with 1.00 GNOT, locking 0.10 GNOT as the emergency reserve while three team budgets light up.',
    logTitle: 'Claire opened the shared fund',
    logDetail: '1.00 GNOT deposited · 0.10 GNOT locked as the emergency reserve.',
    ruleBadge: 'Shared fund & limits',
    ruleNote: 'All three teams draw from one 1.00 GNOT pot. Ordinary teams cannot touch the 0.10 GNOT emergency reserve.',
    motion: { type: 'fund-open' },
    state,
    ledger: sandboxLedger(state),
    paidByPayee: { cloudhost: 0n, sophie: 0n, netops: 0n },
    blockedCount: 0,
    vetoCount: 0,
  }
}

/**
 * Runs every scene of "Watch a treasury run" through the real in-browser engine
 * (`lib/sandbox.ts`) so every balance, limit check, refusal, and receipt fingerprint is genuine.
 */
export async function buildStory(): Promise<StoryData> {
  const digest = globalThis.crypto?.subtle ? await sampleSandboxDigest() : FALLBACK_DIGEST
  const steps: StoryStep[] = []
  let state = createSandbox()
  const paidByPayee: Record<PayeeId, bigint> = { cloudhost: 0n, sophie: 0n, netops: 0n }
  let blockedCount = 0
  let vetoCount = 0
  let cursorMs = 0

  function pushStep(
    input: Omit<StoryStep, 'index' | 'sceneTitle' | 'startMs' | 'state' | 'ledger' | 'paidByPayee' | 'blockedCount' | 'vetoCount'>,
  ) {
    assertSandboxConserved(state)
    steps.push({
      ...input,
      index: steps.length,
      sceneTitle: SCENE_TITLES[input.sceneIndex].title,
      startMs: cursorMs,
      state,
      ledger: sandboxLedger(state),
      paidByPayee: { ...paidByPayee },
      blockedCount,
      vetoCount,
    })
    cursorMs += input.durationMs
  }

  // Scene 1: Claire opens the fund
  pushStep({
    sceneIndex: 0,
    durationMs: 4200,
    kind: 'open',
    actor: 'sponsor',
    actorName: STORY_CAST.sponsor.name,
    amount: 1_000_000n,
    caption: 'Claire opens the shared fund with 1.00 GNOT, locking 0.10 GNOT as the emergency reserve while three team budgets light up.',
    logTitle: 'Claire opened the shared fund',
    logDetail: '1.00 GNOT deposited · 0.10 GNOT locked as the emergency reserve.',
    ruleBadge: 'Shared fund & limits',
    ruleNote: 'Maintenance (0.80/period), Reimbursements (0.50/period), and Emergency (0.40/period) share one pot, with per-request limits of 0.60, 0.30, and 0.25 GNOT.',
    motion: { type: 'fund-open' },
  })

  // Scene 2: Hannah files 0.30 GNOT hosting bill → Oliver approves → CloudHost collects
  const expense1Id = state.nextId.reimbursements
  const expense1Commitment = await commitmentFor('reimbursements', expense1Id, digest)
  state = stepSandbox(state, 'clerk', {
    type: 'reserve',
    lane: 'reimbursements',
    recipient: 'recipient',
    amount: 300_000n,
    hold: 20,
    commitment: expense1Commitment,
    memo: 'CloudHost monthly hosting bill',
  })
  pushStep({
    sceneIndex: 1,
    durationMs: 2600,
    kind: 'reserve',
    actor: 'clerk',
    actorName: STORY_CAST.clerk.name,
    lane: 'reimbursements',
    payeeId: 'cloudhost',
    amount: 300_000n,
    caption: 'Hannah files a 0.30 GNOT hosting bill for CloudHost, setting the money aside while it waits for finance approval.',
    logTitle: 'Hannah filed a hosting bill for CloudHost',
    logDetail: '0.30 GNOT set aside from Reimbursements with a receipt fingerprint.',
    ruleBadge: 'Set aside on request',
    ruleNote: 'Money locks the moment a request is filed, so no other team can accidentally spend the same funds.',
    motion: { type: 'coin', from: 'fund', to: 'reimbursements', tone: 'amber', amount: 300_000n },
  })

  state = stepSandbox(state, 'finance', {
    type: 'vote',
    lane: 'reimbursements',
    id: expense1Id,
    approve: true,
    commitment: expense1Commitment,
  })
  pushStep({
    sceneIndex: 1,
    durationMs: 2200,
    kind: 'approve',
    actor: 'finance',
    actorName: STORY_CAST.finance.name,
    lane: 'reimbursements',
    payeeId: 'cloudhost',
    amount: 300_000n,
    caption: 'Oliver checks the receipt fingerprint and approves the expense, moving 0.30 GNOT to ready to collect.',
    logTitle: 'Oliver approved the hosting bill',
    logDetail: 'Receipt fingerprint matched · 0.30 GNOT is now ready to collect.',
    ruleBadge: 'Finance approval',
    ruleNote: 'Expenses need one finance approver (who can never be the payee) and a matching receipt fingerprint.',
    motion: { type: 'approve', role: 'finance', lane: 'reimbursements', progress: 'Approved by Finance' },
  })

  state = stepSandbox(state, 'recipient', {
    type: 'withdraw',
    lane: 'reimbursements',
    id: expense1Id,
  })
  paidByPayee.cloudhost += 300_000n
  pushStep({
    sceneIndex: 1,
    durationMs: 2400,
    kind: 'collect',
    actor: 'recipient',
    actorName: STORY_PAYEES.cloudhost.name,
    lane: 'reimbursements',
    payeeId: 'cloudhost',
    amount: 300_000n,
    caption: 'CloudHost collects 0.30 GNOT directly from the fund, leaving 0.60 GNOT free plus the 0.10 GNOT emergency reserve.',
    logTitle: 'CloudHost collected 0.30 GNOT',
    logDetail: 'Hosting bill paid in full · 0.60 GNOT remains free.',
    ruleBadge: 'Payee collects',
    ruleNote: 'Only the named payee can withdraw approved funds, keeping every payout traceable.',
    motion: { type: 'coin', from: 'reimbursements', to: 'cloudhost', tone: 'emerald', amount: 300_000n },
  })

  // Scene 3: Marcus asks 0.50 GNOT for Sophie → Sophie self-vote refused → Elena & Lukas approve (2 of 3) → Sophie collects
  const milestone1Id = state.nextId.maintenance
  const milestone1Commitment = await commitmentFor('maintenance', milestone1Id, digest)
  state = stepSandbox(state, 'coordinator', {
    type: 'reserve',
    lane: 'maintenance',
    recipient: 'reviewer3',
    amount: 500_000n,
    hold: 20,
    commitment: milestone1Commitment,
    memo: 'Q4 security audit milestone for Sophie',
  })
  pushStep({
    sceneIndex: 2,
    durationMs: 2400,
    kind: 'reserve',
    actor: 'coordinator',
    actorName: STORY_CAST.coordinator.name,
    lane: 'maintenance',
    payeeId: 'sophie',
    amount: 500_000n,
    caption: 'Marcus requests 0.50 GNOT for Sophie’s audit milestone, setting aside half the fund while Maintenance approvers review it.',
    logTitle: 'Marcus requested an audit milestone for Sophie',
    logDetail: '0.50 GNOT set aside · waiting for 2 of 3 approvals.',
    ruleBadge: '2 of 3 approvals',
    ruleNote: 'Maintenance milestones require two matching approver votes before funds unlock.',
    motion: { type: 'coin', from: 'fund', to: 'maintenance', tone: 'violet', amount: 500_000n },
  })

  const selfVoteAttempt = attemptSandbox(state, 'reviewer3', {
    type: 'vote',
    lane: 'maintenance',
    id: milestone1Id,
    approve: true,
    commitment: milestone1Commitment,
  })
  state = selfVoteAttempt.state
  blockedCount += 1
  pushStep({
    sceneIndex: 2,
    durationMs: 3200,
    kind: 'refused',
    actor: 'reviewer3',
    actorName: STORY_CAST.reviewer3.name,
    lane: 'maintenance',
    payeeId: 'sophie',
    amount: 500_000n,
    caption: 'Sophie tries to approve her own milestone, and the rule blocks it immediately — no payee can approve their own payment.',
    logTitle: 'Sophie’s self-approval was blocked',
    logDetail: selfVoteAttempt.error ?? 'A payee cannot approve their own milestone.',
    ruleBadge: 'Self-approval blocked',
    ruleNote: 'Conflict-of-interest check: because Sophie is the payee, her approver seat is locked on this request.',
    refused: true,
    refusalReason: selfVoteAttempt.error ?? 'A payee cannot approve their own milestone.',
    motion: { type: 'shake', target: 'maintenance', role: 'reviewer3', reason: 'Payees cannot approve their own payment' },
  })

  state = stepSandbox(state, 'reviewer1', {
    type: 'vote',
    lane: 'maintenance',
    id: milestone1Id,
    approve: true,
    commitment: milestone1Commitment,
  })
  pushStep({
    sceneIndex: 2,
    durationMs: 1900,
    kind: 'approve',
    actor: 'reviewer1',
    actorName: STORY_CAST.reviewer1.name,
    lane: 'maintenance',
    payeeId: 'sophie',
    amount: 500_000n,
    caption: 'Elena verifies the audit report and records the first approval (1 of 2 needed).',
    logTitle: 'Elena approved the audit milestone (1 of 2)',
    logDetail: 'One more independent approval needed to release 0.50 GNOT.',
    ruleBadge: '1 of 2 approvals',
    ruleNote: 'Elena is an eligible approver. One more vote from Lukas will complete the 2-of-3 requirement.',
    motion: { type: 'approve', role: 'reviewer1', lane: 'maintenance', progress: '1 of 2 approvals' },
  })

  state = stepSandbox(state, 'reviewer2', {
    type: 'vote',
    lane: 'maintenance',
    id: milestone1Id,
    approve: true,
    commitment: milestone1Commitment,
  })
  pushStep({
    sceneIndex: 2,
    durationMs: 2000,
    kind: 'approve',
    actor: 'reviewer2',
    actorName: STORY_CAST.reviewer2.name,
    lane: 'maintenance',
    payeeId: 'sophie',
    amount: 500_000n,
    caption: 'Lukas adds the second approval, reaching 2 of 3 approvals and unlocking 0.50 GNOT for Sophie.',
    logTitle: 'Lukas completed 2 of 3 approvals',
    logDetail: '0.50 GNOT moved from waiting for approval to ready to collect.',
    ruleBadge: '2 of 3 met',
    ruleNote: 'Two independent approvers agreed on the same receipt fingerprint, unlocking the payout.',
    motion: { type: 'approve', role: 'reviewer2', lane: 'maintenance', progress: '2 of 3 approvals' },
  })

  state = stepSandbox(state, 'reviewer3', {
    type: 'withdraw',
    lane: 'maintenance',
    id: milestone1Id,
  })
  paidByPayee.sophie += 500_000n
  pushStep({
    sceneIndex: 2,
    durationMs: 2200,
    kind: 'collect',
    actor: 'reviewer3',
    actorName: STORY_PAYEES.sophie.name,
    lane: 'maintenance',
    payeeId: 'sophie',
    amount: 500_000n,
    caption: 'Sophie collects 0.50 GNOT. Only 0.10 GNOT is free now, sitting right above the 0.10 GNOT emergency reserve.',
    logTitle: 'Sophie collected 0.50 GNOT',
    logDetail: '0.80 GNOT paid so far · 0.10 GNOT free + 0.10 GNOT emergency reserve left.',
    ruleBadge: 'Payee collects',
    ruleNote: 'Total paid is now 0.80 GNOT. The remaining 0.20 GNOT is split evenly between free funds and the protected reserve.',
    motion: { type: 'coin', from: 'maintenance', to: 'sophie', tone: 'emerald', amount: 500_000n },
  })

  // Scene 4: Hannah tries a 0.20 GNOT expense → blocked by emergency reserve
  const expense2Id = state.nextId.reimbursements
  const expense2Commitment = await commitmentFor('reimbursements', expense2Id, digest)
  const reserveSpendCheck = checkSandboxSpend(state, 'reimbursements', 200_000n)
  const reserveAttempt = attemptSandbox(state, 'clerk', {
    type: 'reserve',
    lane: 'reimbursements',
    recipient: 'recipient',
    amount: 200_000n,
    hold: 20,
    commitment: expense2Commitment,
    memo: 'Extra cloud storage invoice',
  })
  state = reserveAttempt.state
  blockedCount += 1
  pushStep({
    sceneIndex: 3,
    durationMs: 4800,
    kind: 'refused',
    actor: 'clerk',
    actorName: STORY_CAST.clerk.name,
    lane: 'reimbursements',
    amount: 200_000n,
    caption: 'Hannah tries a 0.20 GNOT expense, but the emergency reserve shield stops it — only 0.10 GNOT is free for ordinary teams.',
    logTitle: 'Hannah’s 0.20 GNOT expense was blocked',
    logDetail: 'Emergency reserve protected · only 0.10 GNOT is free above the 0.10 GNOT cushion.',
    ruleBadge: 'Emergency reserve held',
    ruleNote: 'Reimbursements still had 0.20 GNOT in its period budget, but the emergency reserve rule capped ordinary spending at 0.10 GNOT.',
    refused: true,
    refusalReason: reserveAttempt.error ?? 'Emergency reserve is protected for ordinary teams.',
    spendCheck: reserveSpendCheck,
    motion: { type: 'shake', target: 'reserve', role: 'clerk', reason: 'Emergency reserve protected (only 0.10 GNOT free)' },
  })

  // Scene 5: Outage — Emma asks 0.125 GNOT → Henrik blocks duplicate → Emma refiles → review window passes → finalized → NetOps collects
  const emergency1Id = state.nextId.optimistic
  const emergency1Commitment = await commitmentFor('optimistic', emergency1Id, digest)
  state = stepSandbox(state, 'proposer', {
    type: 'reserve',
    lane: 'optimistic',
    recipient: 'recipient',
    amount: 125_000n,
    hold: 20,
    commitment: emergency1Commitment,
    memo: 'Urgent outage recovery',
  })
  pushStep({
    sceneIndex: 4,
    durationMs: 2100,
    kind: 'reserve',
    actor: 'proposer',
    actorName: STORY_CAST.proposer.name,
    lane: 'optimistic',
    payeeId: 'netops',
    amount: 125_000n,
    caption: 'Outage hits! Emma files a 0.125 GNOT emergency request — the Emergency team is allowed to draw on the protected reserve.',
    logTitle: 'Emma filed an emergency request using the reserve',
    logDetail: '0.125 GNOT set aside (0.025 GNOT drawn from emergency reserve) · review window opened.',
    ruleBadge: 'Reserve unlocked',
    ruleNote: 'Unlike ordinary teams, Emergency can draw into the 0.10 GNOT cushion when urgent incidents happen.',
    motion: { type: 'coin', from: 'fund', to: 'optimistic', tone: 'teal', amount: 125_000n },
  })

  state = stepSandbox(state, 'guardian', {
    type: 'veto',
    lane: 'optimistic',
    id: emergency1Id,
    reason: 'Duplicate outage request',
  })
  vetoCount += 1
  pushStep({
    sceneIndex: 4,
    durationMs: 2600,
    kind: 'veto',
    actor: 'guardian',
    actorName: STORY_CAST.guardian.name,
    lane: 'optimistic',
    amount: 125_000n,
    caption: 'Henrik spots a duplicate invoice during the review window and blocks it, returning all 0.125 GNOT straight back to the fund.',
    logTitle: 'Henrik blocked the duplicate emergency request',
    logDetail: 'Guardian block during review window · 0.125 GNOT returned to the fund.',
    ruleBadge: 'Guardian block',
    ruleNote: 'During the short review window, any guardian can stop a bad or duplicate emergency request and restore the full balance.',
    motion: { type: 'coin', from: 'optimistic', to: 'fund', tone: 'amber', amount: 125_000n },
  })

  const emergency2Id = state.nextId.optimistic
  const emergency2Commitment = await commitmentFor('optimistic', emergency2Id, digest)
  state = stepSandbox(state, 'proposer', {
    type: 'reserve',
    lane: 'optimistic',
    recipient: 'recipient',
    amount: 125_000n,
    hold: 20,
    commitment: emergency2Commitment,
    memo: 'Verified outage failover patch',
  })
  pushStep({
    sceneIndex: 4,
    durationMs: 1900,
    kind: 'reserve',
    actor: 'proposer',
    actorName: STORY_CAST.proposer.name,
    lane: 'optimistic',
    payeeId: 'netops',
    amount: 125_000n,
    caption: 'Emma files the clean 0.125 GNOT recovery request, starting a fresh review window for guardians to inspect.',
    logTitle: 'Emma filed the verified outage recovery request',
    logDetail: '0.125 GNOT set aside from the emergency reserve · review window started.',
    ruleBadge: 'Fresh review window',
    ruleNote: 'Because Henrik’s block returned the full amount and period room, the clean request fits immediately.',
    motion: { type: 'coin', from: 'fund', to: 'optimistic', tone: 'teal', amount: 125_000n },
  })

  state = stepSandbox(state, 'observer', {
    type: 'advance',
    blocks: SANDBOX_CHALLENGE_BLOCKS,
  })
  pushStep({
    sceneIndex: 4,
    durationMs: 3000,
    kind: 'window',
    actor: 'observer',
    actorName: STORY_CAST.observer.name,
    lane: 'optimistic',
    payeeId: 'netops',
    amount: 125_000n,
    caption: 'The review window finishes without any guardian block, clearing the request for finalization.',
    logTitle: 'Review window finished with no blocks',
    logDetail: 'Guardians stood down · anyone can now finalize approval.',
    ruleBadge: 'Review window passed',
    ruleNote: 'Emergency requests move fast without waiting for 2 of 3 approvals when no guardian raises a flag.',
    motion: { type: 'countdown', lane: 'optimistic' },
  })

  state = stepSandbox(state, 'observer', {
    type: 'settle',
    lane: 'optimistic',
    id: emergency2Id,
  })
  pushStep({
    sceneIndex: 4,
    durationMs: 1700,
    kind: 'settle',
    actor: 'observer',
    actorName: STORY_CAST.observer.name,
    lane: 'optimistic',
    payeeId: 'netops',
    amount: 125_000n,
    caption: 'Maya finalizes the cleared request, moving 0.125 GNOT into ready to collect for NetOps.',
    logTitle: 'Emergency request finalized',
    logDetail: '0.125 GNOT unlocked for NetOps to collect.',
    ruleBadge: 'Finalized',
    ruleNote: 'Finalizing converts an unblocked emergency hold into a payout the payee can withdraw.',
    motion: { type: 'approve', role: 'observer', lane: 'optimistic', progress: 'Finalized' },
  })

  state = stepSandbox(state, 'recipient', {
    type: 'withdraw',
    lane: 'optimistic',
    id: emergency2Id,
  })
  paidByPayee.netops += 125_000n
  pushStep({
    sceneIndex: 4,
    durationMs: 2000,
    kind: 'collect',
    actor: 'recipient',
    actorName: STORY_PAYEES.netops.name,
    lane: 'optimistic',
    payeeId: 'netops',
    amount: 125_000n,
    caption: 'NetOps collects 0.125 GNOT to finish the outage recovery, leaving 0.075 GNOT safely in the fund.',
    logTitle: 'NetOps collected 0.125 GNOT',
    logDetail: 'Outage recovery paid · 0.075 GNOT remains in the fund.',
    ruleBadge: 'Payee collects',
    ruleNote: 'Every cent is accounted for: 0.925 GNOT paid out across three teams and 0.075 GNOT still in the shared pot.',
    motion: { type: 'coin', from: 'optimistic', to: 'netops', tone: 'emerald', amount: 125_000n },
  })

  // Scene 6: Wrap-up
  pushStep({
    sceneIndex: 5,
    durationMs: 0,
    kind: 'summary',
    actor: 'sponsor',
    actorName: STORY_CAST.sponsor.name,
    caption: 'Run complete: 0.925 GNOT paid, 2 bad spends stopped, 1 duplicate blocked, and 0.075 GNOT left — every number verified by the fund rules.',
    logTitle: 'Treasury run complete',
    logDetail: '0.925 GNOT paid · 2 bad spends stopped · 0.075 GNOT left in the fund.',
    ruleBadge: 'Every rule verified',
    ruleNote: 'All balances conserve to 1.00 GNOT. Try any rule yourself in Free play or inspect a real fund on Gno.land mainnet.',
    motion: { type: 'summary' },
  })

  const scenes: StorySceneMeta[] = SCENE_TITLES.map((meta, index) => {
    const first = steps.find((step) => step.sceneIndex === index)!
    return {
      index,
      title: meta.title,
      shortTitle: meta.shortTitle,
      startStep: first.index,
      startMs: first.startMs,
    }
  })

  return {
    steps,
    scenes,
    totalDurationMs: cursorMs,
    finalLedger: sandboxLedger(state),
    finalState: state,
    blockedCount,
    vetoCount,
    summaryRules: STORY_SUMMARY_RULES,
  }
}

export function formatStoryClock(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export type StoryEdition = 'core' | 'release5'

export type Release5StepKind =
  | 'open'
  | 'earmark'
  | 'refused'
  | 'reserve'
  | 'partial'
  | 'approve'
  | 'veto'
  | 'settle'
  | 'collect'
  | 'escalate'
  | 'freeze'
  | 'timelock'
  | 'close'
  | 'redeem'
  | 'summary'

export type Release5SplitInfo = {
  fromEarmark: bigint
  fromGeneral: bigint
  requested?: bigint
  approved?: bigint
  released?: bigint
  note?: string
}

export type Release5EscalationInfo = {
  itemId: number
  recipient: string
  tier: EscalationTier
  exposure: bigint
  prior: bigint
  pettyLimit: bigint
  standardLimit: bigint
  financeApproved: boolean
  reviewerApprovals: number
  quorum: number
}

export type Release5AgentInfo = {
  evidenceHash?: string
  evidenceShort?: string
  evidenceLabel?: string
  payee?: string
  challengeBlocks?: number
  windowDone?: boolean
  chapterComplete?: boolean
}

export type Release5VetoInfo = {
  guardian: string
  reason: string
  payee: string
  returnedAmount: bigint
}

export type Release5StoryStep = {
  index: number
  sceneIndex: number
  sceneTitle: string
  durationMs: number
  startMs: number
  kind: Release5StepKind
  actorName: string
  actorRole: string
  lane?: EarmarkLaneId
  amount?: bigint
  caption: string
  logTitle: string
  logDetail: string
  ruleBadge: string
  ruleNote: string
  refused?: boolean
  refusalReason?: string
  spendCheck?: EarmarkSpendCheck
  split?: Release5SplitInfo
  escalation?: Release5EscalationInfo
  agent?: Release5AgentInfo
  veto?: Release5VetoInfo
  freeze?: {
    lane: EarmarkLaneId
    frozen: boolean
    timelockWaiting?: boolean
    timelockDone?: boolean
  }
  state: EarmarkFundState
  aggregate: EarmarkLedger
  donorReceipts: {
    nora: EarmarkDonorReceipt
    claire: EarmarkDonorReceipt
  }
  paidByPayee: {
    cloudhost: bigint
    david: bigint
  }
  redeemedByDonor: {
    nora: bigint
    claire: bigint
  }
  blockedCount: number
  vetoCount: number
}

export type Release5StoryData = {
  steps: Release5StoryStep[]
  scenes: StorySceneMeta[]
  totalDurationMs: number
  finalState: EarmarkFundState
  finalAggregate: EarmarkLedger
  blockedCount: number
  vetoCount: number
  noraReceipt: EarmarkDonorReceipt
  claireReceipt: EarmarkDonorReceipt
  summaryRules: StorySummaryRule[]
}

export const AGENT_SAMPLE_DECISION_RECORD =
  'earmarked/decision/v1\nteam: agent\npayee: CloudHost\namount: 40000\ninvoice: CH-2026-04\nreason: Monthly hosting invoice verified\n'

export const AGENT_SAMPLE_DECISION_HASH =
  'a04d5a4def308af1fea4876205ad7b9d53d1cbd4ba967563f5d00f4bfd0f03de'

export const AGENT_VETO_REASON = 'No invoice yet. Resubmit with the invoice.'

function shortDigest(hash: string): string {
  return `${hash.slice(0, 8)}...${hash.slice(-4)}`
}

export const RELEASE5_CAST = {
  sponsor: { name: 'Claire', role: 'Treasurer' },
  donor: { name: 'Nora', role: 'Earmark donor' },
  coordinator: { name: 'Marcus', role: 'Maintenance lead' },
  clerk: { name: 'Hannah', role: 'Expense requester' },
  finance: { name: 'Oliver', role: 'Finance approver' },
  requester: { name: 'Emma', role: 'Escalation requester' },
  petty: { name: 'Daniel', role: 'Petty approver' },
  reviewer1: { name: 'Elena', role: 'Approver' },
  reviewer2: { name: 'Lukas', role: 'Approver' },
  reviewer3: { name: 'Sophie', role: 'Approver' },
  agent: { name: 'Agent', role: 'AI agent', note: 'Your own AI, its own key' },
  guardian: { name: 'Henrik', role: 'Guardian' },
  guardian2: { name: 'Darma', role: 'Second guardian' },
  keeper: { name: 'Maya', role: 'Keeper' },
  cloudhost: { name: 'CloudHost', role: 'Hosting vendor' },
  netops: { name: 'NetOps', role: 'Ops vendor' },
  david: { name: 'David', role: 'Contractor' },
} as const

export const RELEASE5_SCENE_TITLES = [
  { title: 'Earmarked funding', shortTitle: 'Earmark' },
  { title: 'Earmark boundary', shortTitle: 'Boundary' },
  { title: 'Partial approval', shortTitle: 'Partial' },
  { title: 'Approval matrix', shortTitle: 'Matrix' },
  { title: 'Freeze & timelock', shortTitle: 'Freeze' },
  { title: 'AI agent', shortTitle: 'Agent' },
  { title: 'Close & redeem', shortTitle: 'Redeem' },
  { title: 'Donor receipt', shortTitle: 'Receipt' },
] as const

export const RELEASE5_SUMMARY_RULES: StorySummaryRule[] = [
  {
    id: 'earmark-boundary',
    outcome: '0.70 GNOT Maintenance ask refused',
    rule: '0.30 GNOT is earmarked for Reimbursements; only 0.50 GNOT general room is free',
    tone: 'amber',
  },
  {
    id: 'partial-approval',
    outcome: '0.20 of 0.25 GNOT approved with note',
    rule: 'Earmark money spent first; 0.05 GNOT flowed back to Reimbursements immediately',
    tone: 'emerald',
  },
  {
    id: 'anti-splitting',
    outcome: 'Two 0.08 GNOT requests escalated to Tier 3',
    rule: '0.16 GNOT cumulative exposure crossed the 0.10 GNOT standard limit (Finance + 2 of 3)',
    tone: 'teal',
  },
  {
    id: 'ai-agent',
    outcome: 'AI agent capped at 0.05 GNOT & guardian vetoed 0.045 GNOT',
    rule: 'Chain blocked 0.08 GNOT at the item cap, Henrik vetoed an uninvoiced ask, and 0.04 GNOT settled after review',
    tone: 'teal',
  },
  {
    id: 'freeze-redeem',
    outcome: 'Instant freeze, safe claims & pro-rata redeem',
    rule: 'Frozen teams stop requests but still pay approved claims; Nora redeemed 0.21 GNOT across two earmarks and Claire 0.44 GNOT',
    tone: 'violet',
  },
]

/**
 * Runs every releases 5–6 earmark beat through the pure `lib/earmark-model.ts` engine so
 * every bucket balance, earmark-first split, anti-splitting tier, freeze check,
 * and pro-rata donor receipt matches the v5/v6 contract rules exactly.
 */
export function buildRelease5Story(): Release5StoryData {
  const steps: Release5StoryStep[] = []
  let state = createEarmarkFund({
    sponsor: RELEASE5_CAST.sponsor.name,
    openingAmount: 600_000n,
    reserveFloor: 100_000n,
    govDelay: 12,
  })
  const paidByPayee = { cloudhost: 0n, david: 0n }
  const redeemedByDonor = { nora: 0n, claire: 0n }
  let blockedCount = 0
  let vetoCount = 0
  let cursorMs = 0

  function pushStep(
    input: Omit<
      Release5StoryStep,
      | 'index'
      | 'sceneTitle'
      | 'startMs'
      | 'state'
      | 'aggregate'
      | 'donorReceipts'
      | 'paidByPayee'
      | 'redeemedByDonor'
      | 'blockedCount'
      | 'vetoCount'
    >,
  ) {
    assertEarmarkConserved(state)
    steps.push({
      ...input,
      index: steps.length,
      sceneTitle: RELEASE5_SCENE_TITLES[input.sceneIndex].title,
      startMs: cursorMs,
      state,
      aggregate: aggregateLedger(state),
      donorReceipts: {
        nora: getDonorReceipt(state, RELEASE5_CAST.donor.name),
        claire: getDonorReceipt(state, RELEASE5_CAST.sponsor.name),
      },
      paidByPayee: { ...paidByPayee },
      redeemedByDonor: { ...redeemedByDonor },
      blockedCount,
      vetoCount,
    })
    cursorMs += input.durationMs
  }

  // Beat 1: Treasurer opens fund with 0.60 GNOT (reserve floor 0.10 GNOT); Nora earmarks 0.30 GNOT for Reimbursements.
  pushStep({
    sceneIndex: 0,
    durationMs: 4600,
    kind: 'open',
    actorName: RELEASE5_CAST.sponsor.name,
    actorRole: RELEASE5_CAST.sponsor.role,
    amount: 600_000n,
    caption: 'Claire opens the fund with 0.60 GNOT in general money and locks 0.10 GNOT as the emergency reserve.',
    logTitle: 'Claire opened the fund with 0.60 GNOT',
    logDetail: 'General bucket funded · 0.10 GNOT emergency reserve protects general money only.',
    ruleBadge: 'General bucket & reserve',
    ruleNote: 'Since release 5, the fund splits into a general bucket plus one earmark bucket per team. The 0.10 GNOT reserve floor applies only to general money.',
  })

  state = fundBucket(state, RELEASE5_CAST.donor.name, 'reimbursements', 300_000n)
  pushStep({
    sceneIndex: 0,
    durationMs: 4800,
    kind: 'earmark',
    actorName: RELEASE5_CAST.donor.name,
    actorRole: RELEASE5_CAST.donor.role,
    lane: 'reimbursements',
    amount: 300_000n,
    caption: 'Nora gives 0.30 GNOT earmarked for Reimbursements. Only Reimbursements can spend it, and leftovers go back to Nora.',
    logTitle: 'Nora earmarked 0.30 GNOT for Reimbursements',
    logDetail: 'Total fund is now 0.90 GNOT: 0.60 GNOT general + 0.30 GNOT locked to Reimbursements.',
    ruleBadge: 'Donor earmark',
    ruleNote: 'Earmarked money stays in its team bucket. Other teams cannot spend it, and the emergency reserve never locks donor earmarks.',
  })

  // Beat 2: Maintenance asks for 0.70 GNOT -> refused with earmarked_elsewhere.
  const maintenanceCheck = checkLaneSpend(state, 'maintenance', 700_000n)
  let maintenanceRefusal = 'The fund holds the money, but it is earmarked for another team.'
  try {
    reserveItem(state, 'maintenance', RELEASE5_CAST.reviewer3.name, 700_000n, {
      memo: 'Large infrastructure upgrade',
    })
  } catch (err) {
    maintenanceRefusal = err instanceof Error ? err.message : maintenanceRefusal
  }
  blockedCount += 1
  pushStep({
    sceneIndex: 1,
    durationMs: 5600,
    kind: 'refused',
    actorName: RELEASE5_CAST.coordinator.name,
    actorRole: RELEASE5_CAST.coordinator.role,
    lane: 'maintenance',
    amount: 700_000n,
    caption: 'Marcus asks Maintenance for 0.70 GNOT. Refused: the fund holds 0.90 GNOT, but 0.30 GNOT is promised to Reimbursements.',
    logTitle: 'Maintenance 0.70 GNOT request refused (earmarked elsewhere)',
    logDetail: 'Maintenance has 0.00 GNOT earmarked and 0.50 GNOT general room after the 0.10 GNOT reserve.',
    ruleBadge: 'Earmarked elsewhere',
    ruleNote: 'The shared balance looks large enough, but 0.30 GNOT belongs to Reimbursements. Maintenance sees 0.50 GNOT general room + 0.00 GNOT earmark room.',
    refused: true,
    refusalReason: maintenanceRefusal,
    spendCheck: maintenanceCheck,
  })

  // Beat 3: Reimbursements files 0.25 GNOT; Oliver approves 0.20 GNOT partial with note; 0.05 GNOT returns to earmark; CloudHost collects.
  const expense = reserveItem(state, 'reimbursements', RELEASE5_CAST.cloudhost.name, 250_000n, {
    memo: 'CloudHost quarterly hosting invoice',
  })
  state = expense.state
  pushStep({
    sceneIndex: 2,
    durationMs: 4200,
    kind: 'reserve',
    actorName: RELEASE5_CAST.clerk.name,
    actorRole: RELEASE5_CAST.clerk.role,
    lane: 'reimbursements',
    amount: 250_000n,
    caption: 'Hannah files a 0.25 GNOT expense for CloudHost. Earmarked money is spent first — all 0.25 GNOT comes from Nora’s earmark.',
    logTitle: 'Hannah filed a 0.25 GNOT expense (earmark-first)',
    logDetail: 'Split: 0.25 GNOT from Reimbursements earmark · 0.00 GNOT from general funds.',
    ruleBadge: 'Earmark spent first',
    ruleNote: 'A team always draws from its own earmark bucket before touching general money. General funds stay completely untouched at 0.60 GNOT.',
    split: {
      fromEarmark: expense.item.fromEarmark,
      fromGeneral: expense.item.fromGeneral,
      requested: 250_000n,
    },
  })

  const partialNote = 'Receipt shows 0.20 GNOT'
  state = approvePartial(state, 'reimbursements', expense.item.id, 200_000n, partialNote)
  pushStep({
    sceneIndex: 2,
    durationMs: 5000,
    kind: 'partial',
    actorName: RELEASE5_CAST.finance.name,
    actorRole: RELEASE5_CAST.finance.role,
    lane: 'reimbursements',
    amount: 200_000n,
    caption: 'Oliver approves 0.20 GNOT with the note “Receipt shows 0.20 GNOT”. The unused 0.05 GNOT flows straight back into Nora’s earmark.',
    logTitle: 'Oliver approved 0.20 GNOT of 0.25 GNOT (partial)',
    logDetail: 'Note: “Receipt shows 0.20 GNOT” · 0.05 GNOT returned to the Reimbursements earmark.',
    ruleBadge: 'Partial approval',
    ruleNote: 'Finance can trim an over-requested expense in one step with a required note. The 0.05 GNOT remainder releases back to the earmark and drops period usage to 0.20 GNOT.',
    split: {
      fromEarmark: 200_000n,
      fromGeneral: 0n,
      requested: 250_000n,
      approved: 200_000n,
      released: 50_000n,
      note: partialNote,
    },
  })

  state = withdrawClaim(state, RELEASE5_CAST.cloudhost.name, 'reimbursements', expense.item.id)
  paidByPayee.cloudhost += 200_000n
  pushStep({
    sceneIndex: 2,
    durationMs: 3600,
    kind: 'collect',
    actorName: RELEASE5_CAST.cloudhost.name,
    actorRole: RELEASE5_CAST.cloudhost.role,
    lane: 'reimbursements',
    amount: 200_000n,
    caption: 'CloudHost collects 0.20 GNOT. Nora’s Reimbursements earmark now has 0.10 GNOT left.',
    logTitle: 'CloudHost collected 0.20 GNOT',
    logDetail: 'Paid from Reimbursements earmark · 0.10 GNOT remains in Nora’s earmark.',
    ruleBadge: 'Payee collects',
    ruleNote: 'Every payout tracks which bucket funded it, so Nora’s donor receipt later shows 0.20 GNOT spent from her 0.30 GNOT earmark.',
  })

  // Beat 4: Approval matrix — Emma files 0.08 GNOT twice for David in one period.
  const esc1 = submitEscalation(state, RELEASE5_CAST.david.name, 80_000n, {
    memo: 'Contractor sprint — phase 1',
  })
  state = esc1.state
  pushStep({
    sceneIndex: 3,
    durationMs: 4200,
    kind: 'reserve',
    actorName: RELEASE5_CAST.requester.name,
    actorRole: RELEASE5_CAST.requester.role,
    lane: 'escalation',
    amount: 80_000n,
    caption: 'On Escalation, Emma files 0.08 GNOT for David. Exposure is 0.08 GNOT — under the 0.10 GNOT standard limit, so Tier 2 applies.',
    logTitle: 'Emma filed 0.08 GNOT for David (Tier 2 · Standard)',
    logDetail: 'Exposure: 0.08 GNOT ≤ 0.10 GNOT standard limit · finance approver decides.',
    ruleBadge: 'Tier 2 · Standard',
    ruleNote: 'Escalation picks a tier by cumulative period exposure per payee: ≤ 0.04 GNOT Petty, ≤ 0.10 GNOT Standard, > 0.10 GNOT Major.',
    escalation: {
      itemId: esc1.item.id,
      recipient: RELEASE5_CAST.david.name,
      tier: 2,
      exposure: 80_000n,
      prior: 0n,
      pettyLimit: 40_000n,
      standardLimit: 100_000n,
      financeApproved: false,
      reviewerApprovals: 0,
      quorum: 2,
    },
  })

  state = reviewEscalation(state, RELEASE5_CAST.finance.name, esc1.item.id, true)
  pushStep({
    sceneIndex: 3,
    durationMs: 3200,
    kind: 'approve',
    actorName: RELEASE5_CAST.finance.name,
    actorRole: RELEASE5_CAST.finance.role,
    lane: 'escalation',
    amount: 80_000n,
    caption: 'Oliver approves the Tier 2 request on his own, unlocking 0.08 GNOT for David.',
    logTitle: 'Oliver approved Escalation #1 (Tier 2)',
    logDetail: 'Single finance approval met · 0.08 GNOT ready for David.',
    ruleBadge: 'Tier 2 met',
    ruleNote: 'Because exposure stayed within the 0.10 GNOT standard limit, one finance approval was enough.',
    escalation: {
      itemId: esc1.item.id,
      recipient: RELEASE5_CAST.david.name,
      tier: 2,
      exposure: 80_000n,
      prior: 0n,
      pettyLimit: 40_000n,
      standardLimit: 100_000n,
      financeApproved: true,
      reviewerApprovals: 0,
      quorum: 2,
    },
  })

  state = withdrawClaim(state, RELEASE5_CAST.david.name, 'escalation', esc1.item.id)
  paidByPayee.david += 80_000n
  pushStep({
    sceneIndex: 3,
    durationMs: 3000,
    kind: 'collect',
    actorName: RELEASE5_CAST.david.name,
    actorRole: RELEASE5_CAST.david.role,
    lane: 'escalation',
    amount: 80_000n,
    caption: 'David collects 0.08 GNOT from general funds.',
    logTitle: 'David collected 0.08 GNOT (Escalation #1)',
    logDetail: 'The general bucket now holds 0.52 GNOT (0.42 GNOT free + 0.10 GNOT reserve).',
    ruleBadge: 'Payee collects',
    ruleNote: 'Escalation had no earmark of its own, so the payout came from the general bucket.',
  })

  const esc2 = submitEscalation(state, RELEASE5_CAST.david.name, 80_000n, {
    memo: 'Contractor sprint — phase 2',
  })
  state = esc2.state
  pushStep({
    sceneIndex: 3,
    durationMs: 5400,
    kind: 'escalate',
    actorName: RELEASE5_CAST.requester.name,
    actorRole: RELEASE5_CAST.requester.role,
    lane: 'escalation',
    amount: 80_000n,
    caption: 'Emma files a second 0.08 GNOT for David in the same period. Exposure hits 0.16 GNOT over the 0.10 GNOT limit — escalated to Tier 3.',
    logTitle: 'Second 0.08 GNOT for David escalated to Tier 3 (Major)',
    logDetail: 'Anti-splitting rule: 0.08 + 0.08 = 0.16 GNOT exposure > 0.10 GNOT standard limit.',
    ruleBadge: 'Anti-splitting · Tier 3',
    ruleNote: 'Splitting a big payment into smaller requests for the same person cannot dodge review. Tier 3 demands Finance plus 2 of 3 reviewers.',
    escalation: {
      itemId: esc2.item.id,
      recipient: RELEASE5_CAST.david.name,
      tier: 3,
      exposure: 160_000n,
      prior: 80_000n,
      pettyLimit: 40_000n,
      standardLimit: 100_000n,
      financeApproved: false,
      reviewerApprovals: 0,
      quorum: 2,
    },
  })

  state = reviewEscalation(state, RELEASE5_CAST.finance.name, esc2.item.id, true)
  state = reviewEscalation(state, RELEASE5_CAST.reviewer1.name, esc2.item.id, true)
  state = reviewEscalation(state, RELEASE5_CAST.reviewer2.name, esc2.item.id, true)
  pushStep({
    sceneIndex: 3,
    durationMs: 4400,
    kind: 'approve',
    actorName: RELEASE5_CAST.reviewer2.name,
    actorRole: RELEASE5_CAST.reviewer2.role,
    lane: 'escalation',
    amount: 80_000n,
    caption: 'Oliver, Elena, and Lukas complete Tier 3 approval (Finance + 2 of 3 reviewers), moving 0.08 GNOT to ready to collect.',
    logTitle: 'Tier 3 approved by Oliver, Elena & Lukas',
    logDetail: 'Finance + 2 of 3 reviewers agreed · 0.08 GNOT is now ready for David.',
    ruleBadge: 'Tier 3 met',
    ruleNote: 'Both checks passed: finance approval plus two independent reviewer votes unlocked the payout.',
    escalation: {
      itemId: esc2.item.id,
      recipient: RELEASE5_CAST.david.name,
      tier: 3,
      exposure: 160_000n,
      prior: 80_000n,
      pettyLimit: 40_000n,
      standardLimit: 100_000n,
      financeApproved: true,
      reviewerApprovals: 2,
      quorum: 2,
    },
  })

  // Beat 5: Treasurer freezes Escalation instantly; new requests stop; approved claim still withdraws; unfreezing waits for timelock.
  state = freezeLane(state, RELEASE5_CAST.sponsor.name, 'escalation')
  pushStep({
    sceneIndex: 4,
    durationMs: 4000,
    kind: 'freeze',
    actorName: RELEASE5_CAST.sponsor.name,
    actorRole: RELEASE5_CAST.sponsor.role,
    lane: 'escalation',
    caption: 'Claire freezes the Escalation team instantly. New requests and approvals halt on the spot.',
    logTitle: 'Claire froze the Escalation team',
    logDetail: 'Circuit breaker active immediately · new requests and approvals are blocked.',
    ruleBadge: 'Team frozen',
    ruleNote: 'The treasurer can freeze any team with zero delay to stop live risk, without locking anyone out of already-approved pay.',
    freeze: { lane: 'escalation', frozen: true },
  })

  const frozenCheck = checkLaneSpend(state, 'escalation', 40_000n)
  let frozenRefusal = 'This team is frozen and cannot take new requests right now.'
  try {
    submitEscalation(state, RELEASE5_CAST.david.name, 40_000n, { memo: 'Follow-up task' })
  } catch (err) {
    frozenRefusal = err instanceof Error ? err.message : frozenRefusal
  }
  blockedCount += 1
  pushStep({
    sceneIndex: 4,
    durationMs: 4200,
    kind: 'refused',
    actorName: RELEASE5_CAST.requester.name,
    actorRole: RELEASE5_CAST.requester.role,
    lane: 'escalation',
    amount: 40_000n,
    caption: 'Emma tries to file a 0.04 GNOT request on Escalation, and the freeze stops it immediately.',
    logTitle: 'Emma’s 0.04 GNOT request was blocked (team frozen)',
    logDetail: frozenRefusal,
    ruleBadge: 'Blocked by freeze',
    ruleNote: 'While frozen, the team takes no new requests and no approvals.',
    refused: true,
    refusalReason: frozenRefusal,
    spendCheck: frozenCheck,
    freeze: { lane: 'escalation', frozen: true },
  })

  state = withdrawClaim(state, RELEASE5_CAST.david.name, 'escalation', esc2.item.id)
  paidByPayee.david += 80_000n
  pushStep({
    sceneIndex: 4,
    durationMs: 4400,
    kind: 'collect',
    actorName: RELEASE5_CAST.david.name,
    actorRole: RELEASE5_CAST.david.role,
    lane: 'escalation',
    amount: 80_000n,
    caption: 'Even while Escalation is frozen, David still collects his approved 0.08 GNOT claim — earned payouts can never be trapped.',
    logTitle: 'David withdrew 0.08 GNOT while team was frozen',
    logDetail: 'Approved claims stay withdrawable during a freeze · the general bucket holds 0.44 GNOT (0.34 GNOT free + 0.10 GNOT reserve).',
    ruleBadge: 'Claims stay safe',
    ruleNote: 'Guarantee: freezing stops new spending, never approved claims. Reject, cancel, expire, withdraw, and redeem keep working.',
    freeze: { lane: 'escalation', frozen: true },
  })

  state = queueUnfreezeLane(state, RELEASE5_CAST.sponsor.name, 'escalation').state
  pushStep({
    sceneIndex: 4,
    durationMs: 3800,
    kind: 'timelock',
    actorName: RELEASE5_CAST.sponsor.name,
    actorRole: RELEASE5_CAST.sponsor.role,
    lane: 'escalation',
    caption: 'Claire queues an unfreeze for Escalation. Reopening cannot be rushed — it waits for the governance timelock.',
    logTitle: 'Claire queued unfreeze (waiting for timelock)',
    logDetail: 'Freeze is instant, unfreeze is timelocked so observers and donors have notice.',
    ruleBadge: 'Unfreeze timelock',
    ruleNote: 'Asymmetric safety: halting risk happens immediately, while turning spending back on waits out the timelock.',
    freeze: { lane: 'escalation', frozen: true, timelockWaiting: true },
  })

  state = advanceBlocks(state, state.govDelay)
  state = executeUnfreezeLane(state, 'escalation')
  pushStep({
    sceneIndex: 4,
    durationMs: 3600,
    kind: 'timelock',
    actorName: RELEASE5_CAST.sponsor.name,
    actorRole: RELEASE5_CAST.sponsor.role,
    lane: 'escalation',
    caption: 'The timelock finishes and Escalation reopens cleanly.',
    logTitle: 'Timelock finished — Escalation unfrozen',
    logDetail: 'Anyone can execute unfreeze once the delay ends.',
    ruleBadge: 'Team unfrozen',
    ruleNote: 'Once the governance delay passes, anyone can finalize the unfreeze.',
    freeze: { lane: 'escalation', frozen: false, timelockDone: true },
  })

  // Beat 6: AI agent (bounded on-chain actor on an optimistic team with its own earmark).
  state = addOptimisticLane(state, RELEASE5_CAST.sponsor.name, {
    lane: 'agent',
    title: 'AI agent',
    itemLabel: 'Proposal',
    periodCap: 150_000n,
    itemCap: 50_000n,
    challengeBlocks: 30,
    proposer: RELEASE5_CAST.agent.name,
    guardians: [RELEASE5_CAST.guardian.name, RELEASE5_CAST.guardian2.name],
  })
  state = fundBucket(state, RELEASE5_CAST.donor.name, 'agent', 150_000n)
  const agentPolicyInit = state.policies.agent!
  pushStep({
    sceneIndex: 5,
    durationMs: 4600,
    kind: 'earmark',
    actorName: RELEASE5_CAST.donor.name,
    actorRole: RELEASE5_CAST.donor.role,
    lane: 'agent',
    amount: agentPolicyInit.earmark.ledger.funded,
    caption: `Claire adds an AI agent team with a ${formatGnot(String(agentPolicyInit.itemCap))} per-request cap, a ${formatGnot(String(agentPolicyInit.periodCap))} period cap, a 30-block review window, and guardians Henrik and Darma. Nora earmarks ${formatGnot(String(agentPolicyInit.earmark.ledger.funded))} for it.`,
    logTitle: `AI agent team added and funded with ${formatGnot(String(agentPolicyInit.earmark.ledger.funded))}`,
    logDetail: `Optimistic rules: ${formatGnot(String(agentPolicyInit.itemCap))} per request, ${formatGnot(String(agentPolicyInit.periodCap))} per period, 30-block review window, guardians Henrik & Darma.`,
    ruleBadge: 'Bounded AI team',
    ruleNote: 'Your own AI uses its own key inside hard on-chain caps. Guardians Henrik and Darma can block any bad proposal during the 30-block review window.',
    agent: {
      challengeBlocks: 30,
    },
  })

  const agentCheck40 = checkLaneSpend(state, 'agent', 40_000n)
  const agentProp1 = proposeOptimistic(
    state,
    RELEASE5_CAST.agent.name,
    'agent',
    RELEASE5_CAST.cloudhost.name,
    40_000n,
    {
      memo: 'Monthly hosting invoice CH-2026-04',
      evidenceHash: AGENT_SAMPLE_DECISION_HASH,
    },
  )
  state = agentProp1.state
  const digestChip = shortDigest(AGENT_SAMPLE_DECISION_HASH)
  pushStep({
    sceneIndex: 5,
    durationMs: 4800,
    kind: 'reserve',
    actorName: RELEASE5_CAST.agent.name,
    actorRole: RELEASE5_CAST.agent.role,
    lane: 'agent',
    amount: agentProp1.item.amount,
    caption: `Agent checks ${formatGnot(String(agentProp1.item.amount))}, writes a decision record, hashes it (${digestChip}), and proposes paying CloudHost. The hold comes from the AI agent earmark.`,
    logTitle: `Agent proposed ${formatGnot(String(agentProp1.item.amount))} for CloudHost`,
    logDetail: `Spending check passed · Sample decision hash ${digestChip} · 30-block review window open.`,
    ruleBadge: 'Checked & hashed',
    ruleNote: 'Before proposing, the AI checks its limits, saves a decision record, and attaches the SHA-256 hash so guardians can verify why it asked to pay.',
    spendCheck: agentCheck40,
    agent: {
      evidenceHash: AGENT_SAMPLE_DECISION_HASH,
      evidenceShort: digestChip,
      evidenceLabel: 'Sample decision digest',
      payee: RELEASE5_CAST.cloudhost.name,
      challengeBlocks: 30,
    },
  })

  const agentCheck80 = checkLaneSpend(state, 'agent', 80_000n)
  let agentCapRefusal = 'Exceeds the limit per request.'
  try {
    proposeOptimistic(
      state,
      RELEASE5_CAST.agent.name,
      'agent',
      RELEASE5_CAST.cloudhost.name,
      80_000n,
      { memo: 'Unapproved capacity upgrade' },
    )
  } catch (err) {
    agentCapRefusal = err instanceof Error ? err.message : agentCapRefusal
  }
  blockedCount += 1
  pushStep({
    sceneIndex: 5,
    durationMs: 5200,
    kind: 'refused',
    actorName: RELEASE5_CAST.agent.name,
    actorRole: RELEASE5_CAST.agent.role,
    lane: 'agent',
    amount: 80_000n,
    caption: `Agent tries ${formatGnot(String(agentCheck80.amount))}. Refused at the ${formatGnot(String(agentCheck80.itemRoom))} item cap, so nothing is reserved. The chain enforces the cap even if the AI ignores its own check.`,
    logTitle: `Agent ${formatGnot(String(agentCheck80.amount))} ask refused at item cap`,
    logDetail: `Item cap is ${formatGnot(String(agentCheck80.itemRoom))} · Nothing was reserved from the AI agent earmark.`,
    ruleBadge: 'Item cap enforced',
    ruleNote: 'Prompt mistakes or bugs cannot break the budget. The contract rejects any proposal over the 0.05 GNOT item cap even if the AI skips its own check.',
    refused: true,
    refusalReason: agentCapRefusal,
    spendCheck: agentCheck80,
    agent: {
      evidenceHash: AGENT_SAMPLE_DECISION_HASH,
      evidenceShort: digestChip,
      evidenceLabel: 'Sample decision digest',
      payee: RELEASE5_CAST.cloudhost.name,
      challengeBlocks: 30,
    },
  })

  const agentProp2 = proposeOptimistic(
    state,
    RELEASE5_CAST.agent.name,
    'agent',
    RELEASE5_CAST.netops.name,
    45_000n,
    { memo: 'Ops vendor request (pending invoice)' },
  )
  state = agentProp2.state
  pushStep({
    sceneIndex: 5,
    durationMs: 3600,
    kind: 'reserve',
    actorName: RELEASE5_CAST.agent.name,
    actorRole: RELEASE5_CAST.agent.role,
    lane: 'agent',
    amount: agentProp2.item.amount,
    caption: `Agent proposes ${formatGnot(String(agentProp2.item.amount))} to NetOps. It fits under the ${formatGnot(String(agentPolicyInit.itemCap))} cap, so the hold enters the review window for guardians to review.`,
    logTitle: `Agent proposed ${formatGnot(String(agentProp2.item.amount))} for NetOps`,
    logDetail: `${formatGnot(String(agentProp2.item.amount))} held from AI agent earmark · Guardians Henrik and Darma can veto.`,
    ruleBadge: 'Challenge window open',
    ruleNote: 'Proposals under the item cap wait out the 30-block review window so a guardian can check the invoice before money leaves.',
    agent: {
      evidenceHash: AGENT_SAMPLE_DECISION_HASH,
      evidenceShort: digestChip,
      evidenceLabel: 'Sample decision digest',
      payee: RELEASE5_CAST.netops.name,
      challengeBlocks: 30,
    },
  })

  state = vetoOptimistic(
    state,
    RELEASE5_CAST.guardian.name,
    'agent',
    agentProp2.item.id,
    AGENT_VETO_REASON,
  )
  vetoCount += 1
  pushStep({
    sceneIndex: 5,
    durationMs: 4800,
    kind: 'veto',
    actorName: RELEASE5_CAST.guardian.name,
    actorRole: RELEASE5_CAST.guardian.role,
    lane: 'agent',
    amount: agentProp2.item.amount,
    caption: `Henrik vetoes the ${formatGnot(String(agentProp2.item.amount))} proposal: "${AGENT_VETO_REASON}" The hold returns to the AI agent earmark.`,
    logTitle: `Henrik vetoed ${formatGnot(String(agentProp2.item.amount))} for NetOps`,
    logDetail: `Reason: "${AGENT_VETO_REASON}" · ${formatGnot(String(agentProp2.item.amount))} returned to the AI agent earmark.`,
    ruleBadge: 'Guardian veto',
    ruleNote: 'Any guardian can stop a proposal during the review window with a clear reason. The reserved funds return immediately and period usage drops back down.',
    veto: {
      guardian: RELEASE5_CAST.guardian.name,
      reason: AGENT_VETO_REASON,
      payee: RELEASE5_CAST.netops.name,
      returnedAmount: agentProp2.item.amount,
    },
    agent: {
      evidenceHash: AGENT_SAMPLE_DECISION_HASH,
      evidenceShort: digestChip,
      evidenceLabel: 'Sample decision digest',
      payee: RELEASE5_CAST.cloudhost.name,
      challengeBlocks: 30,
    },
  })

  state = advanceBlocks(state, 30)
  state = settleOptimistic(state, RELEASE5_CAST.keeper.name, 'agent', agentProp1.item.id)
  pushStep({
    sceneIndex: 5,
    durationMs: 3600,
    kind: 'settle',
    actorName: RELEASE5_CAST.keeper.name,
    actorRole: RELEASE5_CAST.keeper.role,
    lane: 'agent',
    amount: agentProp1.item.amount,
    caption: `The 30-block review window ends for the CloudHost proposal with no veto. Maya acts as a keeper (anyone can) and settles it.`,
    logTitle: `Maya settled ${formatGnot(String(agentProp1.item.amount))} for CloudHost`,
    logDetail: `Challenge window finished · ${formatGnot(String(agentProp1.item.amount))} is now ready for CloudHost to withdraw.`,
    ruleBadge: 'Keeper settles',
    ruleNote: 'Once the review window ends without a veto, anyone can settle the proposal. No human has to stay online to approve routine bills.',
    agent: {
      evidenceHash: AGENT_SAMPLE_DECISION_HASH,
      evidenceShort: digestChip,
      evidenceLabel: 'Sample decision digest',
      payee: RELEASE5_CAST.cloudhost.name,
      challengeBlocks: 30,
      windowDone: true,
    },
  })

  state = withdrawClaim(state, RELEASE5_CAST.cloudhost.name, 'agent', agentProp1.item.id)
  paidByPayee.cloudhost += agentProp1.item.amount
  const agentEndPolicy = state.policies.agent!
  const agentEndLedger = agentEndPolicy.earmark.ledger
  const agentEndUsed = state.usage.agent?.[0] ?? 0n
  pushStep({
    sceneIndex: 5,
    durationMs: 4800,
    kind: 'collect',
    actorName: RELEASE5_CAST.cloudhost.name,
    actorRole: RELEASE5_CAST.cloudhost.role,
    lane: 'agent',
    amount: agentProp1.item.amount,
    caption: `CloudHost withdraws ${formatGnot(String(agentProp1.item.amount))}. The AI agent earmark ends with ${formatGnot(String(agentEndLedger.funded))} funded, ${formatGnot(String(agentEndLedger.paid))} paid, and ${formatGnot(String(agentEndLedger.available))} free, using ${formatGnot(String(agentEndUsed))} of its ${formatGnot(String(agentEndPolicy.periodCap))} period cap.`,
    logTitle: `CloudHost withdrew ${formatGnot(String(agentProp1.item.amount))} from AI agent earmark`,
    logDetail: `Agent earmark: ${formatGnot(String(agentEndLedger.funded))} funded, ${formatGnot(String(agentEndLedger.paid))} paid, ${formatGnot(String(agentEndLedger.available))} free · Period used: ${formatGnot(String(agentEndUsed))} / ${formatGnot(String(agentEndPolicy.periodCap))}.`,
    ruleBadge: 'Bounded payout done',
    ruleNote: 'The AI paid one verified hosting bill inside its earmark without ever touching general funds or crossing its caps.',
    agent: {
      evidenceHash: AGENT_SAMPLE_DECISION_HASH,
      evidenceShort: digestChip,
      evidenceLabel: 'Sample decision digest',
      payee: RELEASE5_CAST.cloudhost.name,
      challengeBlocks: 30,
      windowDone: true,
      chapterComplete: true,
    },
  })

  // Beat 7: Fund closes; Nora redeems earmark leftovers (Reimbursements + AI agent); Claire redeems general leftover.
  state = closeIssuance(state, RELEASE5_CAST.sponsor.name)
  state = finalizeClose(state)
  const closeReimbPool = state.policies.reimbursements.earmark.refundPool
  const closeAgentPool = state.policies.agent!.earmark.refundPool
  const closeGeneralPool = state.general.refundPool
  const closeTotalPool = closeReimbPool + closeAgentPool + closeGeneralPool
  pushStep({
    sceneIndex: 6,
    durationMs: 4400,
    kind: 'close',
    actorName: RELEASE5_CAST.sponsor.name,
    actorRole: RELEASE5_CAST.sponsor.role,
    amount: closeTotalPool,
    caption: `Claire closes the fund. Leftovers stay in their own buckets: ${formatGnot(String(closeReimbPool))} in Reimbursements, ${formatGnot(String(closeAgentPool))} in AI agent, and ${formatGnot(String(closeGeneralPool))} in general.`,
    logTitle: 'Fund closed · refund pools locked per bucket',
    logDetail: `${formatGnot(String(closeReimbPool))} in Reimbursements · ${formatGnot(String(closeAgentPool))} in AI agent · ${formatGnot(String(closeGeneralPool))} in general.`,
    ruleBadge: 'Per-bucket close',
    ruleNote: 'Unlike older versions where every leftover went to the treasurer, since release 5 each bucket is refunded pro rata to the people who funded it.',
  })

  const noraReimbRedemption = redeem(state, RELEASE5_CAST.donor.name, 'reimbursements')
  state = noraReimbRedemption.state
  const noraAgentRedemption = redeem(state, RELEASE5_CAST.donor.name, 'agent')
  state = noraAgentRedemption.state
  const noraTotalRedeemed = noraReimbRedemption.amount + noraAgentRedemption.amount
  redeemedByDonor.nora += noraTotalRedeemed
  pushStep({
    sceneIndex: 6,
    durationMs: 4800,
    kind: 'redeem',
    actorName: RELEASE5_CAST.donor.name,
    actorRole: RELEASE5_CAST.donor.role,
    lane: 'reimbursements',
    amount: noraTotalRedeemed,
    caption: `Nora redeems her earmark leftovers: ${formatGnot(String(noraReimbRedemption.amount))} from Reimbursements and ${formatGnot(String(noraAgentRedemption.amount))} from AI agent (${formatGnot(String(noraTotalRedeemed))} total).`,
    logTitle: `Nora redeemed ${formatGnot(String(noraTotalRedeemed))} across both earmarks`,
    logDetail: `Reimbursements: ${formatGnot(String(noraReimbRedemption.amount))} back · AI agent: ${formatGnot(String(noraAgentRedemption.amount))} back.`,
    ruleBadge: 'Donor redeem',
    ruleNote: 'Pro-rata redemption returns the exact leftover of each earmark to its donors, with the last redeemer receiving any rounding remainder.',
  })

  const claireRedemption = redeem(state, RELEASE5_CAST.sponsor.name, '')
  state = claireRedemption.state
  redeemedByDonor.claire += claireRedemption.amount
  pushStep({
    sceneIndex: 6,
    durationMs: 4400,
    kind: 'redeem',
    actorName: RELEASE5_CAST.sponsor.name,
    actorRole: RELEASE5_CAST.sponsor.role,
    amount: claireRedemption.amount,
    caption: `Claire redeems the ${formatGnot(String(claireRedemption.amount))} general leftover (0.60 GNOT given, 0.16 GNOT spent). Every coin is accounted for.`,
    logTitle: `Claire redeemed ${formatGnot(String(claireRedemption.amount))} from general fund`,
    logDetail: `Treasurer receipt: 0.60 GNOT given · 0.16 GNOT spent · ${formatGnot(String(claireRedemption.amount))} came back.`,
    ruleBadge: 'General redeem',
    ruleNote: 'General funders redeem through the exact same pro-rata path, with no special treasurer-only sweep of donor money.',
  })

  // Beat 8: Donor receipt & final wrap-up
  const totalPayeePaid = paidByPayee.cloudhost + paidByPayee.david
  const totalReturned = redeemedByDonor.nora + redeemedByDonor.claire
  pushStep({
    sceneIndex: 7,
    durationMs: 0,
    kind: 'summary',
    actorName: RELEASE5_CAST.donor.name,
    actorRole: RELEASE5_CAST.donor.role,
    caption: `Releases 5–6 earmarks run complete: ${formatGnot(String(totalPayeePaid))} paid to payees, ${formatGnot(String(totalReturned))} returned to funders, and every bucket conserved to the exact unit.`,
    logTitle: 'Releases 5–6 earmarks walkthrough complete',
    logDetail: `Nora got ${formatGnot(String(redeemedByDonor.nora))} back · Claire got ${formatGnot(String(redeemedByDonor.claire))} back · ${formatGnot(String(totalPayeePaid))} paid out.`,
    ruleBadge: 'Every bucket conserved',
    ruleNote: 'All 5 buckets conserve funded = available + reserved + claimable + paid at every step. Switch back to Shared fund or try Free play anytime.',
  })

  const scenes: StorySceneMeta[] = RELEASE5_SCENE_TITLES.map((meta, index) => {
    const first = steps.find((step) => step.sceneIndex === index)!
    return {
      index,
      title: meta.title,
      shortTitle: meta.shortTitle,
      startStep: first.index,
      startMs: first.startMs,
    }
  })

  return {
    steps,
    scenes,
    totalDurationMs: cursorMs,
    finalState: state,
    finalAggregate: aggregateLedger(state),
    blockedCount,
    vetoCount,
    noraReceipt: getDonorReceipt(state, RELEASE5_CAST.donor.name),
    claireReceipt: getDonorReceipt(state, RELEASE5_CAST.sponsor.name),
    summaryRules: RELEASE5_SUMMARY_RULES,
  }
}
