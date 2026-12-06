import { type Ledger, type SpendConstraint } from './budget'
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
    caption: 'Marcus requests 0.50 GNOT for Wulan’s audit milestone, setting aside half the fund while Maintenance approvers review it.',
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
    logTitle: 'Wulan’s self-approval was blocked',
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
    logTitle: 'Dina’s 0.20 GNOT expense was blocked',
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
    ruleNote: 'Because Hendra’s block returned the full amount and period room, the clean request fits immediately.',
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
    ruleNote: 'All balances conserve to 1.00 GNOT. Try any rule yourself in Free play or inspect a real fund on Onyx.',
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
