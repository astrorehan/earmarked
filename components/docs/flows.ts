// The request explorer's data: for each lane, the roles that can act on it, the outcomes a request can reach and the
// route to each one: which realm every call runs on, who makes it, and the Onyx transactions that recorded it.
// Inline text uses the same Markdown subset as the reader (`code`, **bold**). Function names follow contracts/.
import { DEMO, programURL, spendingCheckURL, transactionLink } from '@/lib/budget'
import { LIVE_CHECKS, LIVE_CHECKS_V5, RECORDED, type RecordedTx } from './evidence'

/** Where a call runs. `policies` stands for each policy realm of the program in turn. */
export type Realm = 'treasury' | 'maintenance' | 'reimbursements' | 'optimistic' | 'budget' | 'policies'

/** Who or what sits at either end of the rail. */
export type Party = 'signer' | 'committee' | 'anyone' | 'sponsor' | 'recipient' | 'pool' | 'answer' | 'blocked'

export type FlowRole = { id: string; label: string; sub: string }
export type FlowChoice = { id: string; label: string; sub: string; warn?: true }
export type FlowHop = { realm: Realm; label: string }
export type FlowTag = { text: string; tone?: 'accent' | 'warn' }
export type FlowLink = { text: string; href: string }

export type FlowRoute = {
  from: { party: Party; text: string }
  to: { party: Party; text: string }
  /** Two to four calls, in order. */
  hops: FlowHop[]
  tone: 'ok' | 'warn'
  tags: FlowTag[]
  steps: { actor: string; text: string }[]
  note: string
  /** The roles that act on this route; the rest of the lane's roles dim. */
  actors: string[]
  evidence?: { label: string; links: FlowLink[] }
}

export type Flow = {
  id: string
  title: string
  realm: Realm
  roles: FlowRole[]
  outcomes: FlowChoice[]
  routes: Record<string, FlowRoute>
  /** The reader section that specifies this lane. */
  spec: string
  practice: FlowLink
}

const receipts = (txs: RecordedTx[]): FlowLink[] => txs.map((tx) => ({ text: tx.block, href: transactionLink(tx.hash) }))

const SANDBOX: FlowLink = { text: 'Try it in the sandbox', href: '/treasury/playground' }

const maintenance: Flow = {
  id: 'maintenance',
  title: 'Maintenance',
  realm: 'maintenance',
  spec: 'maintenance-quorum',
  practice: SANDBOX,
  roles: [
    { id: 'coordinator', label: 'Coordinator', sub: 'submits · cancels before a vote' },
    { id: 'reviewers', label: 'Reviewers', sub: '2 to 7 seats · M of N decides' },
    { id: 'recipient', label: 'Recipient', sub: 'withdraws · never reviews own item' },
    { id: 'anyone', label: 'Anyone', sub: 'expires · resolves deadlocks' },
  ],
  outcomes: [
    { id: 'paid', label: 'Quorum approves', sub: 'Recipient withdraws' },
    { id: 'rejected', label: 'Quorum rejects', sub: 'Funds return to the pool' },
    { id: 'deadlock', label: 'Vote splits 1–1', sub: 'Released before the deadline', warn: true },
    { id: 'expired', label: 'No decision in time', sub: 'Anyone expires the hold', warn: true },
  ],
  routes: {
    paid: {
      from: { party: 'signer', text: 'Coordinator files a milestone' },
      to: { party: 'recipient', text: 'Recipient withdraws the payout' },
      hops: [
        { realm: 'maintenance', label: 'SubmitMilestone()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'maintenance', label: 'Vote() × 2' },
        { realm: 'treasury', label: 'Withdraw()' },
      ],
      tone: 'ok',
      tags: [{ text: '2 of 3 reviewers', tone: 'accent' }, { text: 'Evidence checked on every vote' }, { text: 'Recipient’s seat cannot vote' }],
      steps: [
        { actor: 'Coordinator', text: 'calls `SubmitMilestone` with the recipient, amount, hold length and proof digest. The policy realm reserves the amount through `treasury.Reserve`, which checks the team’s spending limits and status.' },
        { actor: 'Reviewers', text: 'each call `Vote` with the evidence commitment. When approvals reach the quorum, the realm calls `treasury.Approve` and the hold becomes a claim.' },
        { actor: 'Recipient', text: 'calls `treasury.Withdraw` and receives the amount in one transfer.' },
      ],
      note: 'Recorded on Onyx: v3 Program #2 paid a 500,000 ugnot milestone after 2 of 3 reviewers approved it.',
      actors: ['coordinator', 'reviewers', 'recipient'],
      evidence: { label: 'v3 Program #2', links: receipts(RECORDED.quorum) },
    },
    rejected: {
      from: { party: 'signer', text: 'Coordinator files a milestone' },
      to: { party: 'pool', text: 'Funds return to the pool' },
      hops: [
        { realm: 'maintenance', label: 'SubmitMilestone()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'maintenance', label: 'Vote() × 2' },
        { realm: 'treasury', label: 'Reject()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Quorum rejects', tone: 'accent' }, { text: 'Back to Available' }, { text: 'Period budget restored' }],
      steps: [
        { actor: 'Coordinator', text: 'submits the milestone and `treasury.Reserve` holds the amount.' },
        { actor: 'Reviewers', text: 'reject with `Vote`. When rejections reach the quorum, the realm calls `treasury.Reject`.' },
        { actor: 'Treasury', text: 'moves the amount back to Available and returns the lane’s period budget to the period the hold was made in.' },
      ],
      note: 'Recorded on Onyx with the v1 suite: a second rejecting vote released 200,000 ugnot.',
      actors: ['coordinator', 'reviewers'],
      evidence: { label: 'v1 Program #2', links: receipts(RECORDED.quorumReject) },
    },
    deadlock: {
      from: { party: 'signer', text: 'Coordinator files a milestone' },
      to: { party: 'pool', text: 'Released before the deadline' },
      hops: [
        { realm: 'maintenance', label: 'SubmitMilestone()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'maintenance', label: 'Vote() 1–1' },
        { realm: 'treasury', label: 'Reject()' },
      ],
      tone: 'warn',
      tags: [{ text: 'Deadlock released', tone: 'warn' }, { text: 'MilestoneDeadlocked' }, { text: 'ResolveDeadlock: anyone' }],
      steps: [
        { actor: 'Coordinator', text: 'submits a milestone that pays one of the three reviewers. That seat cannot vote, so two seats remain for a quorum of 2.' },
        { actor: 'Reviewers', text: 'split 1–1. Neither side can reach the quorum any more, so that vote releases the hold with `treasury.Reject` and emits `MilestoneDeadlocked`.' },
        { actor: 'Anyone', text: 'can call `ResolveDeadlock` on a milestone left in that state, for example after a reviewer was rotated.' },
      ],
      note: 'Without this rule the money would stay locked until the deadline. Recorded on Onyx: a 1–1 split on a 100,000 ugnot milestone for Reviewer 3, in v3 Program #2.',
      actors: ['coordinator', 'reviewers', 'anyone'],
      evidence: { label: 'v3 Program #2', links: receipts(RECORDED.deadlock) },
    },
    expired: {
      from: { party: 'signer', text: 'Coordinator files a milestone' },
      to: { party: 'pool', text: 'Expired at the deadline' },
      hops: [
        { realm: 'maintenance', label: 'SubmitMilestone()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'treasury', label: 'Expire()' },
      ],
      tone: 'warn',
      tags: [{ text: 'Deadline passed', tone: 'warn' }, { text: 'Expire: anyone' }, { text: 'Hold ≤ longest hold' }],
      steps: [
        { actor: 'Coordinator', text: 'submits; the hold gets a deadline block no further away than the program’s longest hold.' },
        { actor: 'Reviewers', text: 'do not reach the quorum before that block.' },
        { actor: 'Anyone', text: 'calls `treasury.Expire` from the deadline block on, and the amount returns to Available.' },
      ],
      note: 'Expiry needs no role, so a silent committee can never freeze funds. Recorded on Onyx with the v1 and v2 suites.',
      actors: ['coordinator', 'reviewers', 'anyone'],
      evidence: { label: 'v1 · v2', links: receipts(RECORDED.expire) },
    },
  },
}

const reimbursements: Flow = {
  id: 'reimbursements',
  title: 'Reimbursements',
  realm: 'reimbursements',
  spec: 'reimbursements-dual-control',
  practice: SANDBOX,
  roles: [
    { id: 'clerk', label: 'Clerk', sub: 'submits · cancels before a decision' },
    { id: 'finance', label: 'Finance officer', sub: 'decides full or partial · never recipient or clerk' },
    { id: 'recipient', label: 'Recipient', sub: 'withdraws the claim' },
    { id: 'anyone', label: 'Anyone', sub: 'expires overdue holds' },
  ],
  outcomes: [
    { id: 'paid', label: 'Officer approves', sub: 'Recipient withdraws' },
    { id: 'partial', label: 'Officer approves less', sub: 'Difference returns at once (v5)' },
    { id: 'rejected', label: 'Officer rejects', sub: 'Funds return to the pool' },
    { id: 'canceled', label: 'Clerk cancels', sub: 'Before any decision' },
    { id: 'expired', label: 'No decision in time', sub: 'Anyone expires the hold', warn: true },
  ],
  routes: {
    paid: {
      from: { party: 'signer', text: 'Clerk files an expense' },
      to: { party: 'recipient', text: 'Recipient withdraws the payout' },
      hops: [
        { realm: 'reimbursements', label: 'SubmitExpense()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'reimbursements', label: 'Decide(approve)' },
        { realm: 'treasury', label: 'Withdraw()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Two people, two keys', tone: 'accent' }, { text: 'Officer ≠ recipient' }, { text: 'One decision per expense' }],
      steps: [
        { actor: 'Clerk', text: 'calls `SubmitExpense`, and the policy realm reserves the amount with `treasury.Reserve`.' },
        { actor: 'Finance officer', text: 'checks the receipt against its commitment and approves with `Decide`. The realm calls `treasury.Approve`.' },
        { actor: 'Recipient', text: 'withdraws with `treasury.Withdraw`.' },
      ],
      note: 'Recorded on Onyx: v3 Program #1 reserved, approved and paid a 300,000 ugnot expense in three consecutive blocks.',
      actors: ['clerk', 'finance', 'recipient'],
      evidence: {
        label: 'v3 Program #1',
        links: receipts([RECORDED.liveExpenseHold, RECORDED.liveExpenseApprove, RECORDED.liveExpenseWithdraw]),
      },
    },
    partial: {
      from: { party: 'signer', text: 'Clerk files an expense' },
      to: { party: 'recipient', text: 'Partial claim paid, rest released' },
      hops: [
        { realm: 'reimbursements', label: 'SubmitExpense()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'reimbursements', label: 'DecidePartial()' },
        { realm: 'treasury', label: 'Withdraw()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Mandatory note', tone: 'accent' }, { text: 'Earmark spent first' }, { text: 'Period budget drops at once' }],
      steps: [
        { actor: 'Clerk', text: 'files an expense with `SubmitExpense`; `treasury.Reserve` draws from the lane’s earmark bucket first and then general.' },
        { actor: 'Finance officer', text: 'calls `DecidePartial` with a smaller amount and a mandatory reason. The realm calls `treasury.ApprovePartial`, returning the difference to its originating bucket and period budget immediately.' },
        { actor: 'Recipient', text: 'withdraws the approved amount with `treasury.Withdraw`.' },
      ],
      note: 'Release 5 records both `Requested` and the approved `Amount` alongside the officer’s note. Recorded on Onyx: v5 Program #1 approved 200,000 of a 250,000 ugnot expense and returned 50,000 ugnot to the reimbursements earmark.',
      actors: ['clerk', 'finance', 'recipient'],
      evidence: { label: 'v5 Program #1', links: receipts(RECORDED.v5DecidePartial) },
    },
    rejected: {
      from: { party: 'signer', text: 'Clerk files an expense' },
      to: { party: 'pool', text: 'Funds return to the pool' },
      hops: [
        { realm: 'reimbursements', label: 'SubmitExpense()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'reimbursements', label: 'Decide(reject)' },
        { realm: 'treasury', label: 'Reject()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Officer rejects', tone: 'accent' }, { text: 'Checked against the commitment' }, { text: 'Back to Available' }],
      steps: [
        { actor: 'Clerk', text: 'submits the expense with the digest of its receipt.' },
        { actor: 'Finance officer', text: 'recomputes the digest from the file and nonce. If it does not match, or the expense is wrong, `Decide` rejects it and the realm calls `treasury.Reject`.' },
        { actor: 'Treasury', text: 'returns the amount to Available.' },
      ],
      note: 'Recorded on Onyx with the v2 suite: the officer checked a synthetic proof file in the browser, then rejected the expense.',
      actors: ['clerk', 'finance'],
      evidence: { label: 'v2 Program #3', links: receipts([RECORDED.financeReject]) },
    },
    canceled: {
      from: { party: 'signer', text: 'Clerk files an expense' },
      to: { party: 'pool', text: 'Canceled before a decision' },
      hops: [
        { realm: 'reimbursements', label: 'SubmitExpense()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'reimbursements', label: 'CancelExpense()' },
        { realm: 'treasury', label: 'Cancel()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Clerk takes it back', tone: 'accent' }, { text: 'Only before a decision' }, { text: 'Back to Available' }],
      steps: [
        { actor: 'Clerk', text: 'submits, then finds a mistake in the expense.' },
        { actor: 'Clerk', text: 'calls `CancelExpense` before the officer decides, and the realm calls `treasury.Cancel`.' },
        { actor: 'Treasury', text: 'returns the amount to Available and the lane’s period budget to its period.' },
      ],
      note: 'Once the officer has decided, the expense can no longer be canceled.',
      actors: ['clerk'],
    },
    expired: {
      from: { party: 'signer', text: 'Clerk files an expense' },
      to: { party: 'pool', text: 'Expired at the deadline' },
      hops: [
        { realm: 'reimbursements', label: 'SubmitExpense()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'treasury', label: 'Expire()' },
      ],
      tone: 'warn',
      tags: [{ text: 'Deadline passed', tone: 'warn' }, { text: 'Expire: anyone' }],
      steps: [
        { actor: 'Clerk', text: 'submits; the hold gets its deadline block.' },
        { actor: 'Finance officer', text: 'does not decide before that block.' },
        { actor: 'Anyone', text: 'calls `treasury.Expire`, and the amount returns to Available.' },
      ],
      note: 'An absent officer cannot keep money reserved past the deadline.',
      actors: ['clerk', 'finance', 'anyone'],
    },
  },
}

const emergency: Flow = {
  id: 'emergency',
  title: 'Emergency',
  realm: 'optimistic',
  spec: 'emergency-challenge-veto',
  practice: SANDBOX,
  roles: [
    { id: 'proposer', label: 'Proposer', sub: 'proposes · never to themselves' },
    { id: 'guardians', label: 'Two guardians', sub: 'either can veto in the window' },
    { id: 'anyone', label: 'Anyone', sub: 'settles after the window' },
    { id: 'recipient', label: 'Recipient', sub: 'withdraws the claim' },
  ],
  outcomes: [
    { id: 'settled', label: 'No veto', sub: 'Anyone settles, recipient paid' },
    { id: 'vetoed', label: 'A guardian vetoes', sub: 'Funds return to the pool', warn: true },
    { id: 'canceled', label: 'Proposer cancels', sub: 'Before it is settled' },
  ],
  routes: {
    settled: {
      from: { party: 'signer', text: 'Proposer files an emergency spend' },
      to: { party: 'recipient', text: 'Recipient withdraws the payout' },
      hops: [
        { realm: 'optimistic', label: 'Propose()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'optimistic', label: 'Settle()' },
        { realm: 'treasury', label: 'Withdraw()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Silence approves', tone: 'accent' }, { text: 'May use the reserve floor' }, { text: 'Settle: anyone' }],
      steps: [
        { actor: 'Proposer', text: 'calls `Propose` for someone else. The hold must outlast the challenge window by 2 blocks, and the realm reserves through `treasury.Reserve`.' },
        { actor: 'Guardians', text: 'check the evidence during the challenge window and let it pass.' },
        { actor: 'Anyone', text: 'calls `Settle` once the window has ended. The realm calls `treasury.Approve`, and the recipient withdraws.' },
      ],
      note: 'Recorded on Onyx: v3 Program #2 paid a 150,000 ugnot emergency that reached into the 100,000 ugnot reserve floor, settled by an observer.',
      actors: ['proposer', 'guardians', 'anyone', 'recipient'],
      evidence: { label: 'v3 Program #2', links: receipts(RECORDED.settle) },
    },
    vetoed: {
      from: { party: 'signer', text: 'Proposer files an emergency spend' },
      to: { party: 'pool', text: 'Vetoed, funds return' },
      hops: [
        { realm: 'optimistic', label: 'Propose()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'optimistic', label: 'Veto()' },
        { realm: 'treasury', label: 'Reject()' },
      ],
      tone: 'warn',
      tags: [{ text: 'Either guardian', tone: 'warn' }, { text: 'Reason recorded on-chain' }, { text: 'Only inside the window' }],
      steps: [
        { actor: 'Proposer', text: 'proposes the spend, and the challenge window opens.' },
        { actor: 'Guardians', text: 'either one calls `Veto` with a reason before the window ends. The realm calls `treasury.Reject`.' },
        { actor: 'Treasury', text: 'returns the amount to Available.' },
      ],
      note: 'Recorded on Onyx: a guardian vetoed a 150,000 ugnot proposal in v3 Program #2.',
      actors: ['proposer', 'guardians'],
      evidence: { label: 'v3 Program #2', links: receipts(RECORDED.veto) },
    },
    canceled: {
      from: { party: 'signer', text: 'Proposer files an emergency spend' },
      to: { party: 'pool', text: 'Canceled by the proposer' },
      hops: [
        { realm: 'optimistic', label: 'Propose()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'optimistic', label: 'CancelProposal()' },
        { realm: 'treasury', label: 'Cancel()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Proposer takes it back', tone: 'accent' }, { text: 'Back to Available' }],
      steps: [
        { actor: 'Proposer', text: 'proposes the spend.' },
        { actor: 'Proposer', text: 'calls `CancelProposal` before it is settled or vetoed, and the realm calls `treasury.Cancel`.' },
        { actor: 'Treasury', text: 'returns the amount to Available.' },
      ],
      note: 'A settled or vetoed proposal is final.',
      actors: ['proposer'],
    },
  },
}

const agent: Flow = {
  id: 'agent',
  title: 'AI agent',
  realm: 'optimistic',
  spec: 'mcp-agent-actor',
  practice: { text: 'Connect your AI', href: '/ai' },
  roles: [
    { id: 'agent', label: 'AI agent', sub: 'own gnokey key · local MCP server' },
    { id: 'guardians', label: 'Two guardians', sub: 'either can veto in the 30-block window' },
    { id: 'keeper', label: 'Keeper (anyone)', sub: 'settles via MCP or npm run keeper' },
    { id: 'payee', label: 'Payee', sub: 'withdraws the approved claim' },
  ],
  outcomes: [
    { id: 'settled', label: 'No veto', sub: 'Keeper settles, payee withdraws' },
    { id: 'vetoed', label: 'A guardian vetoes', sub: 'Hold returns to the earmark', warn: true },
    { id: 'refused', label: 'Over the item cap', sub: 'Refused, nothing reserved', warn: true },
  ],
  routes: {
    settled: {
      from: { party: 'signer', text: 'Agent checks and proposes a spend' },
      to: { party: 'recipient', text: 'Payee withdraws the payout' },
      hops: [
        { realm: 'optimistic', label: 'Propose()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'optimistic', label: 'Settle()' },
        { realm: 'treasury', label: 'Withdraw()' },
      ],
      tone: 'ok',
      tags: [
        { text: '150,000 earmark · 50,000 item cap', tone: 'accent' },
        { text: '30-block window' },
        { text: 'Decision record hashed' },
      ],
      steps: [
        {
          actor: 'AI agent',
          text: 'calls `CheckSpend` on team `agent` (150,000 ugnot earmark and period cap, 50,000 ugnot item cap). It writes a JSON decision record (`earmarked-agent-decision/v1`), hashes it with a 32-byte random nonce (`SHA-256(nonce || bytes)`), and submits `Propose` with that digest through the local MCP server. `treasury.Reserve` holds the amount from the earmark.',
        },
        {
          actor: 'Guardians',
          text: 'review the proposal during the 30-block challenge window and can check the record with the MCP tool `verify_evidence`. Neither vetoes.',
        },
        {
          actor: 'Keeper',
          text: 'calls `Settle` after the window ends through MCP or `npm run keeper`. The realm calls `treasury.Approve`, and the payee withdraws with `treasury.Withdraw`.',
        },
      ],
      note: `Recorded on Onyx: v5 Program #2 settled a 40,000 ugnot proposal through a separate keeper, paid payee2, and left a 30,000 ugnot proposal open in block [${RECORDED.v5AgentOpen.block}](${transactionLink(RECORDED.v5AgentOpen.hash)}) for any keeper to settle.`,
      actors: ['agent', 'guardians', 'keeper', 'payee'],
      evidence: { label: 'v5 Program #2', links: receipts(RECORDED.v5AgentSettled) },
    },
    vetoed: {
      from: { party: 'signer', text: 'Agent proposes a spend' },
      to: { party: 'pool', text: 'Vetoed, earmark restored' },
      hops: [
        { realm: 'optimistic', label: 'Propose()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'optimistic', label: 'Veto()' },
        { realm: 'treasury', label: 'Reject()' },
      ],
      tone: 'warn',
      tags: [
        { text: 'Either guardian', tone: 'warn' },
        { text: 'Reason recorded on-chain' },
        { text: 'Back to agent earmark' },
      ],
      steps: [
        {
          actor: 'AI agent',
          text: 'checks limits, hashes its decision record (`earmarked-agent-decision/v1`), and calls `Propose`. `treasury.Reserve` holds the amount from the `agent` earmark and opens the 30-block window.',
        },
        {
          actor: 'Guardians',
          text: 'either one calls `Veto` inside the window with a reason such as "No invoice yet. Resubmit with the invoice." The realm calls `treasury.Reject`.',
        },
        {
          actor: 'Treasury',
          text: 'releases the hold back to the `agent` earmark and restores the team period budget.',
        },
      ],
      note: 'A veto stops a valid-looking spend that fails human review. Recorded on Onyx: guardian1 vetoed v5 Program #2 agent proposal #2 (45,000 ugnot) with "No invoice yet. Resubmit with the invoice."',
      actors: ['agent', 'guardians'],
      evidence: { label: 'v5 Program #2', links: receipts(RECORDED.v5AgentVetoed) },
    },
    refused: {
      from: { party: 'signer', text: 'Agent asks for more than 50,000' },
      to: { party: 'blocked', text: 'Blocked · item cap exceeded' },
      hops: [
        { realm: 'treasury', label: 'CheckSpend()' },
        { realm: 'budget', label: 'EvaluateSpend()' },
        { realm: 'optimistic', label: 'Propose() refused' },
      ],
      tone: 'warn',
      tags: [
        { text: 'item cap exceeded', tone: 'warn' },
        { text: '50,000 ugnot max' },
        { text: 'Nothing reserved' },
      ],
      steps: [
        {
          actor: 'AI agent',
          text: 'calls `CheckSpend` on team `agent` for an amount over the 50,000 ugnot item cap, such as 80,000 ugnot.',
        },
        {
          actor: 'Treasury',
          text: 'evaluates the request through `budget.EvaluateSpend` and reports `item_cap` as the binding limit.',
        },
        {
          actor: 'Chain',
          text: 'refuses `Propose` inside `treasury.Reserve` with `item cap exceeded` if a buggy or compromised agent skips the check. Nothing is reserved.',
        },
      ],
      note: 'The chain enforces every cap even when the agent ignores its own check. In v5 Program #2, a simulated 80,000 ugnot proposal failed at block 1,670,687 with `item cap exceeded` (no transaction broadcast), and the live CheckSpend check reports `item_cap` with a 50,000 ugnot maximum.',
      actors: ['agent'],
      evidence: { label: 'v5 Program #2', links: [{ text: 'Agent · 80,000', href: LIVE_CHECKS_V5.agentItemCap }] },
    },
  },
}

const check: Flow = {
  id: 'check',
  title: 'Spending check',
  realm: 'treasury',
  spec: 'four-limits',
  practice: { text: 'Open the spending check', href: '/check' },
  roles: [
    { id: 'anyone', label: 'Anyone', sub: 'asks · no wallet, no gas' },
    { id: 'treasury', label: 'Treasury realm', sub: 'CheckSpend view · gnoweb route' },
    { id: 'budget', label: 'Budget package', sub: 'EvaluateSpend · caps, floor, earmarks' },
    { id: 'policy', label: 'Policy realms', sub: 'the same limits inside Reserve' },
  ],
  outcomes: [
    { id: 'allowed', label: 'It fits', sub: 'Emergency · 150,000 ugnot' },
    { id: 'floor', label: 'Reserve floor binds', sub: 'Reimbursements · 150,000', warn: true },
    { id: 'earmarked', label: 'Earmarked elsewhere', sub: 'Other lane holds the money (v5)', warn: true },
    { id: 'shared', label: 'Shared balance binds', sub: 'Recorded v2 check · 200,000', warn: true },
  ],
  routes: {
    allowed: {
      from: { party: 'anyone', text: 'Anyone asks before signing' },
      to: { party: 'answer', text: 'Allowed · up to 200,000' },
      hops: [{ realm: 'treasury', label: 'CheckSpend()' }, { realm: 'budget', label: 'EvaluateSpend()' }],
      tone: 'ok',
      tags: [{ text: 'Emergency lane', tone: 'accent' }, { text: 'canBreachFloor' }, { text: 'No wallet, no gas' }],
      steps: [
        { actor: 'Anyone', text: 'opens `treasury/v4:1/check/emergency/150000` in gnoweb, or the spending check in the app.' },
        { actor: 'Treasury', text: 'reads the lane’s caps, its use this period and the program’s balance, and hands them to `budget.EvaluateSpend`.' },
        { actor: 'Budget', text: 'returns the room under each limit. Emergency may use the floor, so its pool room is all 200,000 ugnot available.' },
      ],
      note: 'Live on Onyx: v4 Program #1 answers this check from the realm itself.',
      actors: ['anyone', 'treasury', 'budget'],
      evidence: { label: 'v4 Program #1', links: [{ text: 'Emergency · 150,000', href: LIVE_CHECKS.emergency }] },
    },
    floor: {
      from: { party: 'anyone', text: 'Anyone asks before signing' },
      to: { party: 'blocked', text: 'Blocked · reserve floor' },
      hops: [{ realm: 'treasury', label: 'CheckSpend()' }, { realm: 'budget', label: 'EvaluateSpend()' }],
      tone: 'warn',
      tags: [{ text: 'Reimbursements lane', tone: 'warn' }, { text: 'Maximum 100,000' }, { text: 'Short by 50,000' }],
      steps: [
        { actor: 'Anyone', text: 'asks the same 150,000 ugnot on the Reimbursements lane.' },
        { actor: 'Treasury', text: 'keeps the 100,000 ugnot floor out of the 200,000 available, so this lane has 100,000 of pool room.' },
        { actor: 'Budget', text: 'reports `reserve_floor` as the limit that binds, with a maximum of 100,000 ugnot.' },
      ],
      note: '`Reserve` refuses the same amount with `reserve floor exceeded`, so the check never promises what a submission cannot get.',
      actors: ['anyone', 'treasury', 'budget', 'policy'],
      evidence: { label: 'v4 Program #1', links: [{ text: 'Reimbursements · 150,000', href: LIVE_CHECKS.reimbursements }] },
    },
    earmarked: {
      from: { party: 'anyone', text: 'Anyone asks before signing' },
      to: { party: 'blocked', text: 'Blocked · earmarked elsewhere' },
      hops: [{ realm: 'treasury', label: 'CheckSpend()' }, { realm: 'budget', label: 'EvaluateSpend()' }],
      tone: 'warn',
      tags: [{ text: 'earmarked_elsewhere', tone: 'warn' }, { text: 'Earmarks stay isolated' }, { text: 'Floor protects general only' }],
      steps: [
        { actor: 'Anyone', text: 'checks an amount on a lane whose own earmark plus usable general room cannot cover it, while another lane holds free earmarked funds.' },
        { actor: 'Treasury', text: 'passes the lane’s `EarmarkRoom`, `GeneralRoom` and `ElsewhereEarmarked` to `budget.EvaluateSpend`.' },
        { actor: 'Budget', text: 'reports `earmarked_elsewhere`, and `Reserve` refuses the same request with `funds are earmarked for another lane`.' },
      ],
      note: 'Money exists in the program, but donors restricted it to another lane. Live on Onyx: v5 Program #2 blocks 300,000 ugnot on Maintenance with `earmarked_elsewhere` while 330,000 ugnot sits in other earmarks.',
      actors: ['anyone', 'treasury', 'budget', 'policy'],
      evidence: { label: 'v5 Program #2', links: [{ text: 'Maintenance · 300,000', href: LIVE_CHECKS_V5.earmarkedElsewhere }] },
    },
    shared: {
      from: { party: 'anyone', text: 'Anyone asks before signing' },
      to: { party: 'blocked', text: 'Blocked · shared balance' },
      hops: [{ realm: 'treasury', label: 'CheckSpend()' }, { realm: 'budget', label: 'EvaluateSpend()' }],
      tone: 'warn',
      tags: [{ text: 'v2 Program #1', tone: 'warn' }, { text: 'Fits both caps' }, { text: 'Short by 100,000' }],
      steps: [
        { actor: 'Anyone', text: `asks for 200,000 ugnot on Reimbursements at block 1,468,630, the recorded check.` },
        { actor: 'Treasury', text: 'finds 900,000 of the 1,000,000 ugnot already reserved by the two lanes.' },
        { actor: 'Budget', text: 'the expense fits the 300,000 item cap and the period budget, but only 100,000 is available: `shared_balance` binds.' },
      ],
      note: 'This is why every lane draws on one ledger: no committee can promise money another one has already reserved.',
      actors: ['anyone', 'treasury', 'budget'],
      evidence: { label: 'Recorded check', links: [{ text: 'Open at block 1,468,630', href: spendingCheckURL('200000') }] },
    },
  },
}

const closing: Flow = {
  id: 'close',
  title: 'Close & refund',
  realm: 'treasury',
  spec: 'withdraw-close-refund',
  practice: { text: 'Open settled v5 Program #1', href: programURL('5', '1') },
  roles: [
    { id: 'sponsor', label: 'Sponsor', sub: 'closes issuance · prunes' },
    { id: 'anyone', label: 'Anyone', sub: 'finalizes once no hold is active' },
    { id: 'donors', label: 'Donors', sub: 'redeem pro-rata per bucket (v5)' },
    { id: 'recipients', label: 'Recipients', sub: 'withdraw, even after the close' },
    { id: 'policies', label: 'Policy realms', sub: 'prune their own records' },
  ],
  outcomes: [
    { id: 'redeem', label: 'Pro-rata redeem (v5)', sub: 'Every donor claims their share' },
    { id: 'refund', label: 'Sponsor refund (v1–v4)', sub: 'Historical refund/0 claim' },
    { id: 'claims', label: 'Approved claims', sub: 'Stay payable after the close' },
    { id: 'prune', label: 'Settled records', sub: 'Pruned for the storage deposit' },
  ],
  routes: {
    redeem: {
      from: { party: 'sponsor', text: 'Sponsor ends issuance' },
      to: { party: 'recipient', text: 'Each donor redeems pro rata' },
      hops: [
        { realm: 'treasury', label: 'CloseIssuance()' },
        { realm: 'treasury', label: 'FinalizeClose()' },
        { realm: 'treasury', label: 'Redeem()' },
      ],
      tone: 'ok',
      tags: [{ text: '128-bit MulDiv', tone: 'accent' }, { text: 'Exact remainder for last donor' }, { text: 'Also works on retire / exit window' }],
      steps: [
        { actor: 'Sponsor', text: 'calls `CloseIssuance`, or lets the issuance window end.' },
        { actor: 'Anyone', text: 'calls `FinalizeClose` once no hold is active. Every bucket snapshots `refundPool` and `refundLive`.' },
        { actor: 'Donors', text: 'each call `treasury.Redeem(programID, earmark)` (`""` for general or a lane name) to collect `MulDiv(c, refundPool, refundLive)`. Earmark donors can also redeem early when a lane retires or while a cap change is queued (from queue until executed or canceled, with no open holds).' },
      ],
      note: 'Release 5 replaces `refund/0` with per-bucket `Redeem`. Recorded on Onyx: v5 Program #1 closed and paid 100,000 ugnot to the reimbursements donor and 440,000 ugnot to the sponsor from general.',
      actors: ['sponsor', 'anyone', 'donors'],
      evidence: { label: 'v5 Program #1', links: receipts(RECORDED.v5Redeem) },
    },
    refund: {
      from: { party: 'sponsor', text: 'Sponsor ends issuance' },
      to: { party: 'sponsor', text: 'Sponsor withdraws the rest' },
      hops: [
        { realm: 'treasury', label: 'CloseIssuance()' },
        { realm: 'treasury', label: 'FinalizeClose()' },
        { realm: 'treasury', label: 'Withdraw(refund)' },
      ],
      tone: 'ok',
      tags: [{ text: 'No active holds', tone: 'accent' }, { text: 'ClosedPeriod frozen' }, { text: 'Finalize: anyone' }],
      steps: [
        { actor: 'Sponsor', text: 'calls `CloseIssuance`, or lets the issuance window run out. No new hold can open.' },
        { actor: 'Anyone', text: 'calls `FinalizeClose` once no hold is active. What is still Available becomes a refund claim for the sponsor.' },
        { actor: 'Sponsor', text: 'withdraws it with lane `refund` and item 0.' },
      ],
      note: 'Recorded on Onyx: v3 Program #2 closed, finalized and refunded 50,000 ugnot to its sponsor.',
      actors: ['sponsor', 'anyone'],
      evidence: { label: 'v3 Program #2', links: receipts(RECORDED.close) },
    },
    claims: {
      from: { party: 'sponsor', text: 'Sponsor ends issuance' },
      to: { party: 'recipient', text: 'Claims stay payable' },
      hops: [
        { realm: 'treasury', label: 'CloseIssuance()' },
        { realm: 'treasury', label: 'FinalizeClose()' },
        { realm: 'treasury', label: 'Withdraw()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Approved means owed', tone: 'accent' }, { text: 'Claims never expire' }],
      steps: [
        { actor: 'Sponsor', text: 'closes issuance while a recipient has not withdrawn yet.' },
        { actor: 'Anyone', text: 'finalizes the program. The approved claim keeps its place in Claimable.' },
        { actor: 'Recipient', text: 'withdraws it with `treasury.Withdraw` after the close.' },
      ],
      note: 'Recorded on Onyx with the v2 suite: a milestone recipient withdrew 600,000 ugnot after the program had closed.',
      actors: ['sponsor', 'anyone', 'recipients'],
      evidence: { label: 'v2 Program #1', links: receipts([{ block: '1,468,696', hash: DEMO.payoutTx }]) },
    },
    prune: {
      from: { party: 'sponsor', text: 'Sponsor ends issuance' },
      to: { party: 'sponsor', text: 'Storage deposit refunded' },
      hops: [
        { realm: 'treasury', label: 'FinalizeClose()' },
        { realm: 'treasury', label: 'PruneClosed()' },
        { realm: 'policies', label: 'PruneClosed()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Unpaid claims are zero', tone: 'accent' }, { text: 'Totals stay readable' }, { text: 'Sponsor only' }],
      steps: [
        { actor: 'Anyone', text: 'finalizes the program once no hold is active.' },
        { actor: 'Sponsor', text: 'once every claim is paid, calls `PruneClosed` on the treasury. Settled records are deleted and their storage deposit comes back.' },
        { actor: 'Sponsor', text: 'calls `PruneClosed` on each policy realm for the records it keeps.' },
      ],
      note: 'Recorded on Onyx: pruning v4 Program #2 across four realms freed 40,068 bytes and refunded 4.0068 GNOT.',
      actors: ['sponsor', 'anyone', 'policies'],
      evidence: { label: 'v4 Program #2', links: receipts(RECORDED.v4Prune) },
    },
  },
}

export const FLOWS: Flow[] = [maintenance, reimbursements, emergency, agent, check, closing]
