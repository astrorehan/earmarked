// The request explorer's data: for each lane, the roles that can act on it, the outcomes a request can reach and the
// route to each one: which realm every call runs on, who makes it, and the Onyx transactions that recorded it.
// Inline text uses the same Markdown subset as the reader (`code`, **bold**). Function names follow contracts/.
import { DEMO, TESTNET_RELEASE, programURL, spendingCheckURL, transactionLink } from '@/lib/budget'
import { LIVE_CHECKS, LIVE_CHECKS_V6, RECORDED, type RecordedTx } from './evidence'

/** Where a call runs. `policies` stands for each policy realm of the program in turn. */
export type Realm =
  | 'treasury'
  | 'maintenance'
  | 'reimbursements'
  | 'optimistic'
  | 'open_grants'
  | 'stipends'
  | 'deposit'
  | 'budget'
  | 'policies'

/** Who or what starts and ends the request. */
export type Party = 'signer' | 'committee' | 'anyone' | 'sponsor' | 'recipient' | 'pool' | 'answer' | 'blocked'

export type FlowRole = { id: string; label: string; sub: string }
export type FlowChoice = { id: string; label: string; headline: string; warn?: true }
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
  /** Roles involved in this outcome. */
  actors: string[]
  evidence?: { label: string; links: FlowLink[] }
}

export type Flow = {
  id: 'maintenance' | 'reimbursements' | 'open-grants' | 'emergency' | 'agent' | 'stipends' | 'deposit' | 'check' | 'close'
  title: string
  realm: Realm
  roles: FlowRole[]
  outcomes: FlowChoice[]
  routes: Record<string, FlowRoute>
  /** The reader section that specifies this lane. */
  spec: string
  practice: FlowLink
}

// Every recorded flow ran on the Onyx testnet.
const receipts = (txs: RecordedTx[]): FlowLink[] => txs.map((tx) => ({ text: tx.block, href: transactionLink(tx.hash, TESTNET_RELEASE) }))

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
    { id: 'paid', label: 'Quorum approves', headline: 'Two approvals unlock the milestone' },
    { id: 'rejected', label: 'Quorum rejects', headline: 'Two rejections release the funds' },
    { id: 'deadlock', label: 'Vote splits 1–1', headline: 'A split vote releases the hold early', warn: true },
    { id: 'expired', label: 'No decision in time', headline: 'Anyone can release an expired hold', warn: true },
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
    { id: 'submitter', label: 'Submitter', sub: 'submits · cancels before a decision' },
    { id: 'finance', label: 'Finance approver', sub: 'decides full or partial · never recipient or submitter' },
    { id: 'recipient', label: 'Recipient', sub: 'withdraws the claim' },
    { id: 'anyone', label: 'Anyone', sub: 'expires overdue holds' },
  ],
  outcomes: [
    { id: 'paid', label: 'Full approval', headline: 'A second person approves the expense' },
    { id: 'partial', label: 'Partial approval', headline: 'The treasury returns the difference immediately' },
    { id: 'rejected', label: 'Rejected by finance', headline: 'The rejected amount goes back to the pool' },
    { id: 'canceled', label: 'Submitter cancels', headline: 'The submitter cancels before a decision' },
    { id: 'expired', label: 'No decision in time', headline: 'Anyone can release the overdue expense', warn: true },
  ],
  routes: {
    paid: {
      from: { party: 'signer', text: 'Submitter files an expense' },
      to: { party: 'recipient', text: 'Recipient withdraws the payout' },
      hops: [
        { realm: 'reimbursements', label: 'SubmitExpense()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'reimbursements', label: 'Decide(approve)' },
        { realm: 'treasury', label: 'Withdraw()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Two people, two keys', tone: 'accent' }, { text: 'Approver ≠ recipient' }, { text: 'One decision per expense' }],
      steps: [
        { actor: 'Submitter', text: 'calls `SubmitExpense`, and the policy realm reserves the amount with `treasury.Reserve`.' },
        { actor: 'Finance approver', text: 'checks the receipt against its commitment and approves with `Decide`. The realm calls `treasury.Approve`.' },
        { actor: 'Recipient', text: 'withdraws with `treasury.Withdraw`.' },
      ],
      note: 'Recorded on Onyx: v3 Program #1 reserved, approved and paid a 300,000 ugnot expense in three consecutive blocks.',
      actors: ['submitter', 'finance', 'recipient'],
      evidence: {
        label: 'v3 Program #1',
        links: receipts([RECORDED.liveExpenseHold, RECORDED.liveExpenseApprove, RECORDED.liveExpenseWithdraw]),
      },
    },
    partial: {
      from: { party: 'signer', text: 'Submitter files an expense' },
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
        { actor: 'Submitter', text: 'files an expense with `SubmitExpense`; `treasury.Reserve` draws from the lane’s earmark bucket first and then general.' },
        { actor: 'Finance approver', text: 'calls `DecidePartial` with a smaller amount and a mandatory reason. The realm calls `treasury.ApprovePartial`, returning the difference to its originating bucket and period budget immediately.' },
        { actor: 'Recipient', text: 'withdraws the approved amount with `treasury.Withdraw`.' },
      ],
      note: 'Both `Requested` and the approved `Amount` are recorded alongside the approver’s note. Recorded on Onyx: v6 Fund #1 approved 200,000 of a 250,000 ugnot expense and returned 50,000 ugnot to the reimbursements earmark.',
      actors: ['submitter', 'finance', 'recipient'],
      evidence: { label: 'v6 Fund #1', links: receipts(RECORDED.v6DecidePartial) },
    },
    rejected: {
      from: { party: 'signer', text: 'Submitter files an expense' },
      to: { party: 'pool', text: 'Funds return to the pool' },
      hops: [
        { realm: 'reimbursements', label: 'SubmitExpense()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'reimbursements', label: 'Decide(reject)' },
        { realm: 'treasury', label: 'Reject()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Approver rejects', tone: 'accent' }, { text: 'Checked against the commitment' }, { text: 'Back to Available' }],
      steps: [
        { actor: 'Submitter', text: 'submits the expense with the digest of its receipt.' },
        { actor: 'Finance approver', text: 'recomputes the digest from the file and nonce. If it does not match, or the expense is wrong, `Decide` rejects it and the realm calls `treasury.Reject`.' },
        { actor: 'Treasury', text: 'returns the amount to Available.' },
      ],
      note: 'Recorded on Onyx with the v2 suite: the finance approver checked a synthetic proof file in the browser, then rejected the expense.',
      actors: ['submitter', 'finance'],
      evidence: { label: 'v2 Program #3', links: receipts([RECORDED.financeReject]) },
    },
    canceled: {
      from: { party: 'signer', text: 'Submitter files an expense' },
      to: { party: 'pool', text: 'Canceled before a decision' },
      hops: [
        { realm: 'reimbursements', label: 'SubmitExpense()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'reimbursements', label: 'CancelExpense()' },
        { realm: 'treasury', label: 'Cancel()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Submitter takes it back', tone: 'accent' }, { text: 'Only before a decision' }, { text: 'Back to Available' }],
      steps: [
        { actor: 'Submitter', text: 'submits, then finds a mistake in the expense.' },
        { actor: 'Submitter', text: 'calls `CancelExpense` before the finance approver decides, and the realm calls `treasury.Cancel`.' },
        { actor: 'Treasury', text: 'returns the amount to Available and the lane’s period budget to its period.' },
      ],
      note: 'Once the finance approver has decided, the expense can no longer be canceled.',
      actors: ['submitter'],
    },
    expired: {
      from: { party: 'signer', text: 'Submitter files an expense' },
      to: { party: 'pool', text: 'Expired at the deadline' },
      hops: [
        { realm: 'reimbursements', label: 'SubmitExpense()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'treasury', label: 'Expire()' },
      ],
      tone: 'warn',
      tags: [{ text: 'Deadline passed', tone: 'warn' }, { text: 'Expire: anyone' }],
      steps: [
        { actor: 'Submitter', text: 'submits; the hold gets its deadline block.' },
        { actor: 'Finance approver', text: 'does not decide before that block.' },
        { actor: 'Anyone', text: 'calls `treasury.Expire`, and the amount returns to Available.' },
      ],
      note: 'An absent finance approver cannot keep money reserved past the deadline.',
      actors: ['submitter', 'finance', 'anyone'],
    },
  },
}

const openGrants: Flow = {
  id: 'open-grants',
  title: 'Open grants',
  realm: 'open_grants',
  spec: 'open-grants',
  practice: { text: 'Open v6 Fund #4', href: programURL('6', '4') },
  roles: [
    { id: 'applicant', label: 'Applicant (anyone)', sub: 'applies for themselves · 1 open at a time' },
    { id: 'reviewers', label: 'Committee', sub: '1 to 7 reviewers · M of N decides' },
    { id: 'anyone', label: 'Anyone', sub: 'expires · resolves deadlocks' },
  ],
  outcomes: [
    { id: 'approved', label: 'Committee approves', headline: 'The committee approves the full grant' },
    { id: 'partial', label: 'Partial quorum', headline: 'The lowest approved amount wins' },
    { id: 'rejected', label: 'Committee rejects', headline: 'Rejection frees a spot in the queue' },
    { id: 'deadlock', label: 'Vote deadlocks', headline: 'Anyone can resolve a deadlocked vote', warn: true },
  ],
  routes: {
    approved: {
      from: { party: 'anyone', text: 'Any address applies for a grant' },
      to: { party: 'recipient', text: 'Applicant withdraws the grant' },
      hops: [
        { realm: 'open_grants', label: 'Apply()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'open_grants', label: 'Approve() × M' },
        { realm: 'treasury', label: 'Withdraw()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Release 6 · open to all', tone: 'accent' }, { text: '1 open per address' }, { text: 'Lane maxOpen cap' }],
      steps: [
        { actor: 'Applicant', text: 'calls `Apply` with an amount, hold length (within both the fund’s and lane’s max hold), proof digest and memo. The caller is both applicant and payee; `treasury.Reserve` holds the funds.' },
        { actor: 'Committee', text: 'reviewers verify the evidence and call `Approve`. A reviewer who applied cannot vote on their own application. Once approvals reach quorum, `treasury.Approve` opens the claim.' },
        { actor: 'Applicant', text: 'calls `treasury.Withdraw` to collect the grant.' },
      ],
      note: 'Release 6 (`open_grants/v6`) lets anyone apply without being pre-registered as a submitter, while `maxOpen` and one-open-per-address keep the review queue bounded.',
      actors: ['applicant', 'reviewers'],
    },
    partial: {
      from: { party: 'anyone', text: 'Applicant requests a grant' },
      to: { party: 'recipient', text: 'Smallest agreed amount paid' },
      hops: [
        { realm: 'open_grants', label: 'Apply()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'open_grants', label: 'ApprovePartial() × M' },
        { realm: 'treasury', label: 'Withdraw()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Smallest agreed amount', tone: 'accent' }, { text: 'Mandatory reason' }, { text: 'Rest returns at once' }],
      steps: [
        { actor: 'Applicant', text: 'calls `Apply` and `treasury.Reserve` holds the requested amount.' },
        { actor: 'Committee', text: 'reviewers vote with `Approve` (full) or `ApprovePartial` (smaller amount with a reason). When quorum is reached, the realm calls `treasury.ApprovePartial` for the smallest amount approved by any quorum voter, returning the difference immediately.' },
        { actor: 'Applicant', text: 'withdraws the settled amount with `treasury.Withdraw`.' },
      ],
      note: 'Every approving reviewer’s amount and reason is stored on-chain, and settling at the smallest agreed amount ensures nobody is outvoted into spending more than they signed for. Recorded on Onyx: v6 Fund #4 granted 50,000 of a 60,000 ugnot `docs` application and paid the applicant.',
      actors: ['applicant', 'reviewers'],
      evidence: { label: 'v6 Fund #4', links: receipts(RECORDED.v6GrantsPartial) },
    },
    rejected: {
      from: { party: 'anyone', text: 'Applicant files an application' },
      to: { party: 'pool', text: 'Hold returns, slot opens' },
      hops: [
        { realm: 'open_grants', label: 'Apply()' },
        { realm: 'treasury', label: 'Reserve()' },
        { realm: 'open_grants', label: 'Reject() × M' },
        { realm: 'treasury', label: 'Reject()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Optional reason', tone: 'accent' }, { text: 'Back to Available' }, { text: 'Applicant may re-apply' }],
      steps: [
        { actor: 'Applicant', text: 'submits an application with `Apply`.' },
        { actor: 'Committee', text: 'reviewers call `Reject` with an optional reason. Once rejections reach quorum, the realm calls `treasury.Reject` and frees the applicant’s open slot.' },
        { actor: 'Treasury', text: 'returns the reserved amount to Available and restores the lane’s period budget.' },
      ],
      note: 'Applicants can also withdraw their own application with `CancelApplication` before the first committee vote.',
      actors: ['applicant', 'reviewers'],
    },
    deadlock: {
      from: { party: 'anyone', text: 'Committee vote splits' },
      to: { party: 'pool', text: 'Released before deadline' },
      hops: [
        { realm: 'open_grants', label: 'Apply()' },
        { realm: 'open_grants', label: 'ResolveDeadlock()' },
        { realm: 'treasury', label: 'Reject()' },
      ],
      tone: 'warn',
      tags: [{ text: 'ResolveDeadlock: anyone', tone: 'warn' }, { text: 'Frees queue slot' }],
      steps: [
        { actor: 'Committee', text: 'votes split so neither approval nor rejection can reach quorum (including after a reviewer rotation).' },
        { actor: 'Anyone', text: 'calls `ResolveDeadlock` to reject the deadlocked hold before its deadline.' },
        { actor: 'Treasury', text: 'returns the funds to Available and opens the lane’s queue slot.' },
      ],
      note: 'Just like `maintenance`, a split or stalled committee can never trap funds or clog `maxOpen` slots.',
      actors: ['applicant', 'reviewers', 'anyone'],
    },
  },
}

const stipends: Flow = {
  id: 'stipends',
  title: 'Stipends',
  realm: 'stipends',
  spec: 'stipends',
  practice: { text: 'Open v6 Fund #6', href: programURL('6', '6') },
  roles: [
    { id: 'approvers', label: 'Approvers', sub: '1 to 7 seats · agree once per schedule' },
    { id: 'anyone', label: 'Anyone', sub: 'runs a payment once it is due' },
    { id: 'recipient', label: 'Payee', sub: 'withdraws · never votes on own pay' },
    { id: 'sponsor', label: 'Treasurer', sub: 'can stop a schedule' },
  ],
  outcomes: [
    { id: 'paid', label: 'Paid on schedule', headline: 'One schedule covers three payments' },
    { id: 'early', label: 'Run too early', headline: 'The next payment has to wait', warn: true },
    { id: 'stopped', label: 'Schedule stopped', headline: 'Stopping the schedule preserves past payments' },
    { id: 'rejected', label: 'Approvers reject', headline: 'The schedule ends before funds move' },
  ],
  routes: {
    paid: {
      from: { party: 'committee', text: 'Approvers agree to a schedule once' },
      to: { party: 'recipient', text: 'Payee withdraws each payment' },
      hops: [
        { realm: 'stipends', label: 'ProposeSchedule()' },
        { realm: 'stipends', label: 'ApproveSchedule() × M' },
        { realm: 'stipends', label: 'PayDue()' },
        { realm: 'treasury', label: 'Withdraw()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Release 6 · stipends/v6', tone: 'accent' }, { text: 'One vote per schedule' }, { text: 'Every payment under the caps' }],
      steps: [
        { actor: 'Approver', text: 'calls `ProposeSchedule` with the payee, the amount per payment, the interval in blocks, the number of payments and a memo.' },
        { actor: 'Approvers', text: 'call `ApproveSchedule`. At quorum the schedule turns active and its first payment comes due one interval later. The payee cannot vote on their own schedule.' },
        { actor: 'Anyone', text: 'calls `PayDue` once the block arrives. It runs `treasury.Reserve` and `treasury.Approve` for exactly one installment, so the item cap, the period cap, the earmark order and the reserve floor still apply.' },
        { actor: 'Payee', text: 'collects each payment with `treasury.Withdraw`.' },
      ],
      note: 'Recorded on Onyx: in v6 Fund #6, two of three approvers agreed to 20,000 ugnot every 30 blocks for 3 payments, and a third account that holds no role ran the first payment.',
      actors: ['approvers', 'anyone', 'recipient'],
      evidence: { label: 'v6 Fund #6', links: receipts([...RECORDED.v6StipendsSchedule, ...RECORDED.v6StipendsPaid]) },
    },
    early: {
      from: { party: 'anyone', text: 'Anyone runs a payment early' },
      to: { party: 'blocked', text: 'Blocked · payment is not due yet' },
      hops: [{ realm: 'stipends', label: 'PayDue()' }, { realm: 'stipends', label: 'NextDueHeight' }],
      tone: 'warn',
      tags: [{ text: 'payment is not due yet', tone: 'warn' }, { text: 'One installment per call' }, { text: 'Missed ones catch up' }],
      steps: [
        { actor: 'Anyone', text: 'calls `PayDue` before the schedule’s next due block.' },
        { actor: 'Stipends', text: 'compares the chain height with `NextDueHeight` and refuses with `payment is not due yet`, before the treasury is touched.' },
      ],
      note: 'If nobody runs a payment for a while, nothing is lost: each later `PayDue` call releases one missed installment, until the schedule catches up.',
      actors: ['anyone'],
    },
    stopped: {
      from: { party: 'sponsor', text: 'An approver or the treasurer stops it' },
      to: { party: 'pool', text: 'Future payments never run' },
      hops: [
        { realm: 'stipends', label: 'ApproveSchedule() × M' },
        { realm: 'stipends', label: 'PayDue()' },
        { realm: 'stipends', label: 'StopSchedule()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Reason recorded', tone: 'accent' }, { text: 'Paid stays paid' }, { text: 'Money stays in the fund' }],
      steps: [
        { actor: 'Approvers', text: 'agree to the schedule, and some payments run.' },
        { actor: 'Approver or treasurer', text: 'calls `StopSchedule` with a reason. Payments already approved stay collectable; no further `PayDue` succeeds.' },
      ],
      note: 'Nothing was reserved ahead of time, so stopping returns nothing: the remaining money never left the fund’s available balance.',
      actors: ['approvers', 'sponsor', 'anyone'],
    },
    rejected: {
      from: { party: 'committee', text: 'An approver proposes a schedule' },
      to: { party: 'pool', text: 'Rejected before any payment' },
      hops: [
        { realm: 'stipends', label: 'ProposeSchedule()' },
        { realm: 'stipends', label: 'RejectSchedule() × M' },
      ],
      tone: 'ok',
      tags: [{ text: 'Quorum of rejections', tone: 'accent' }, { text: 'No funds were held' }],
      steps: [
        { actor: 'Approver', text: 'proposes a schedule with `ProposeSchedule`.' },
        { actor: 'Approvers', text: 'call `RejectSchedule`. Once rejections reach quorum, the schedule closes as rejected and `PayDue` refuses it.' },
      ],
      note: 'A pending schedule holds no money, so a rejection has nothing to release.',
      actors: ['approvers'],
    },
  },
}

const depositFlow: Flow = {
  id: 'deposit',
  title: 'Deposit addresses',
  realm: 'deposit',
  spec: 'deposit-addresses',
  practice: { text: 'Open treasury', href: '/treasury' },
  roles: [
    { id: 'donor', label: 'Donor or DAO', sub: 'plain bank send · no contract call' },
    { id: 'anyone', label: 'Anyone', sub: 'sweeps · rescues · returns after close' },
    { id: 'refund', label: 'Refund address', sub: 'receives pro-rata leftovers' },
  ],
  outcomes: [
    { id: 'swept', label: 'Swept into fund', headline: 'A bank transfer funds the earmark' },
    { id: 'returned', label: 'Returned at close', headline: 'The donor gets their share back' },
    { id: 'refunded', label: 'Bucket closed', headline: 'Late deposits go back to the donor', warn: true },
    { id: 'rescued', label: 'Wrong coin sent', headline: 'The refund address receives the stray coins', warn: true },
  ],
  routes: {
    swept: {
      from: { party: 'signer', text: 'Plain bank transfer to deposit address' },
      to: { party: 'pool', text: 'Credited to fund or earmark' },
      hops: [
        { realm: 'deposit', label: 'DepositAddress()' },
        { realm: 'deposit', label: 'Sweep()' },
        { realm: 'treasury', label: 'FundFromBanker()' },
      ],
      tone: 'ok',
      tags: [{ text: 'Release 6 · cur.Sub()', tone: 'accent' }, { text: 'Native coins only' }, { text: 'Sweep: anyone' }],
      steps: [
        { actor: 'Donor or DAO', text: 'computes the deterministic address for `(programID, earmark, refundTo)` via `DepositAddress` (or off-chain in the app) and sends native coins with an ordinary bank transfer.' },
        { actor: 'Anyone', text: 'calls `deposit.Sweep(programID, earmark, refundTo)`. The deposit realm acts under its `cur.Sub()` sub-address and forwards the waiting balance into `treasury.FundFromBanker`.' },
        { actor: 'Treasury', text: 'credits the general bucket or lane earmark with the deposit sub-address as donor of record.' },
      ],
      note: 'Release 6 (`deposit/v6`) lets any wallet or DAO realm fund an Earmarked bucket using a plain bank transfer, without importing the treasury realm. Recorded on Onyx: a plain bank send of 200,000 ugnot to the v6 Fund #4 `docs` deposit address was swept into its earmark.',
      actors: ['donor', 'anyone'],
      evidence: { label: 'v6 Fund #4', links: receipts(RECORDED.v6GrantsDeposit) },
    },
    returned: {
      from: { party: 'anyone', text: 'Fund closes or earmark opens exit' },
      to: { party: 'recipient', text: 'Leftover share reaches refundTo' },
      hops: [
        { realm: 'deposit', label: 'Return()' },
        { realm: 'treasury', label: 'Redeem()' },
        { realm: 'deposit', label: 'Send to refundTo' },
      ],
      tone: 'ok',
      tags: [{ text: 'Return: anyone at close', tone: 'accent' }, { text: 'Pro-rata share' }, { text: 'Forwarded to refundTo' }],
      steps: [
        { actor: 'Anyone', text: 'calls `deposit.Return(programID, earmark, refundTo)` once the fund closes or the lane retires (during a cap-change exit window, only `refundTo` may trigger an early exit).' },
        { actor: 'Deposit realm', text: 'calls `treasury.Redeem` as the deposit sub-address and immediately forwards the redeemed coins to `refundTo`.' },
        { actor: 'Refund address', text: 'receives the exact pro-rata share without ever needing a key for the sub-address.' },
      ],
      note: 'Because `refundTo` is baked into the deposit address’s `cur.Sub()` path, nobody can redirect refunds to another address. Recorded on Onyx: in v6 Fund #1, a 50,000 ugnot bank send to the `emergency` deposit address was swept and returned after close to the donor’s refund address.',
      actors: ['anyone', 'refund'],
      evidence: { label: 'v6 Fund #1', links: receipts([...RECORDED.v6DepositSweep, RECORDED.v6DepositReturn]) },
    },
    refunded: {
      from: { party: 'signer', text: 'Coins arrive after bucket stops taking deposits' },
      to: { party: 'recipient', text: 'Sweep returns coins to refundTo' },
      hops: [
        { realm: 'deposit', label: 'Sweep()' },
        { realm: 'deposit', label: 'Send to refundTo' },
      ],
      tone: 'warn',
      tags: [{ text: 'Safe late transfer', tone: 'warn' }, { text: 'Never stranded' }],
      steps: [
        { actor: 'Donor or DAO', text: 'sends native coins to a deposit address after the fund stopped taking deposits or the lane retired.' },
        { actor: 'Anyone', text: 'calls `deposit.Sweep`. Seeing that the bucket will never take deposits again, `Sweep` skips funding and sends the waiting balance straight back to `refundTo`.' },
      ],
      note: 'Late bank transfers can never be trapped at a deposit address. If a fund is still a draft or a team has a queued cap change, `Sweep` leaves the coins in place until deposits reopen.',
      actors: ['donor', 'anyone', 'refund'],
    },
    rescued: {
      from: { party: 'signer', text: 'Wrong native coin sent by mistake' },
      to: { party: 'recipient', text: 'Rescue forwards it to refundTo' },
      hops: [
        { realm: 'deposit', label: 'Rescue(denom)' },
        { realm: 'deposit', label: 'Send to refundTo' },
      ],
      tone: 'warn',
      tags: [{ text: 'Wrong denom only', tone: 'warn' }, { text: 'Rescue: anyone' }],
      steps: [
        { actor: 'Donor or DAO', text: 'accidentally sends another native bank denomination (not the fund’s asset) to the deposit address.' },
        { actor: 'Anyone', text: 'calls `deposit.Rescue(programID, earmark, refundTo, denom)` to forward the stray coins straight to `refundTo`.' },
      ],
      note: 'GRC20 funds do not use deposit addresses; fund GRC20 programs directly via `treasury.FundToken`.',
      actors: ['donor', 'anyone', 'refund'],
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
    { id: 'settled', label: 'No veto', headline: 'The veto window passes without a challenge' },
    { id: 'vetoed', label: 'A guardian vetoes', headline: 'One guardian can stop the payment', warn: true },
    { id: 'canceled', label: 'Proposer cancels', headline: 'The proposer cancels before settlement' },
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
    { id: 'agent', label: 'AI agent', sub: 'gnokey or session key · local MCP' },
    { id: 'guardians', label: 'Two guardians', sub: 'either can veto in the 30-block window' },
    { id: 'keeper', label: 'Keeper (anyone)', sub: 'settles via MCP or npm run keeper' },
    { id: 'payee', label: 'Payee', sub: 'withdraws the approved claim' },
  ],
  outcomes: [
    { id: 'settled', label: 'No veto', headline: 'The agent stays within its spending limit' },
    { id: 'vetoed', label: 'A guardian vetoes', headline: 'A guardian blocks the agent’s proposal', warn: true },
    { id: 'refused', label: 'Over the item cap', headline: 'The treasury blocks an oversized request', warn: true },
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
      note: `Recorded on Onyx: v6 Fund #3 settled a 40,000 ugnot proposal through a separate keeper, paid payee2, left a 30,000 ugnot proposal open in block [${RECORDED.v6AgentOpen.block}](${transactionLink(RECORDED.v6AgentOpen.hash, TESTNET_RELEASE)}) for any keeper to settle, and signed proposal #4 (20,000 ugnot) with a scoped session key in block [${RECORDED.v6AgentSession[1].block}](${transactionLink(RECORDED.v6AgentSession[1].hash, TESTNET_RELEASE)}).`,
      actors: ['agent', 'guardians', 'keeper', 'payee'],
      evidence: { label: 'v6 Fund #3', links: receipts(RECORDED.v6AgentSettled) },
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
      note: 'A veto stops a valid-looking spend that fails human review. Recorded on Onyx: guardian1 vetoed v6 Fund #3 agent proposal #2 (45,000 ugnot) with "No invoice yet. Resubmit with the invoice."',
      actors: ['agent', 'guardians'],
      evidence: { label: 'v6 Fund #3', links: receipts(RECORDED.v6AgentVetoed) },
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
      note: 'The chain enforces every cap even when the agent ignores its own check. In Onyx v6 Fund #3, a simulated 80,000 ugnot proposal failed at block 1,693,178 with `item cap exceeded` (no transaction broadcast), and the live CheckSpend check reports `item_cap` with a 50,000 ugnot maximum.',
      actors: ['agent'],
      evidence: { label: 'v6 Fund #3', links: [{ text: 'Agent · 80,000', href: LIVE_CHECKS_V6.agentItemCap }] },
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
    { id: 'allowed', label: 'It fits', headline: 'Emergency spending can use the reserve' },
    { id: 'floor', label: 'Reserve floor binds', headline: 'The reserve protects half the balance', warn: true },
    { id: 'earmarked', label: 'Earmarked elsewhere', headline: 'Other teams’ earmarks stay protected', warn: true },
    { id: 'shared', label: 'Shared balance binds', headline: 'Earlier holds limit what’s left to spend', warn: true },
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
      note: 'Money exists in the program, but donors restricted it to another lane. Live on Onyx: v6 Fund #3 blocks 300,000 ugnot on Maintenance with `earmarked_elsewhere` while 310,000 ugnot sits in other earmarks.',
      actors: ['anyone', 'treasury', 'budget', 'policy'],
      evidence: { label: 'v6 Fund #3', links: [{ text: 'Maintenance · 300,000', href: LIVE_CHECKS_V6.earmarkedElsewhere }] },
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
  practice: { text: 'Open settled v6 Fund #1', href: programURL('6', '1') },
  roles: [
    { id: 'sponsor', label: 'Sponsor', sub: 'closes issuance · prunes' },
    { id: 'anyone', label: 'Anyone', sub: 'finalizes once no hold is active' },
    { id: 'donors', label: 'Donors', sub: 'redeem pro-rata per bucket' },
    { id: 'recipients', label: 'Recipients', sub: 'withdraw, even after the close' },
    { id: 'policies', label: 'Policy realms', sub: 'prune their own records' },
  ],
  outcomes: [
    { id: 'redeem', label: 'Pro-rata redeem', headline: 'Each donor reclaims their share' },
    { id: 'refund', label: 'Sponsor refund (v1–v4)', headline: 'The sponsor collects the remaining balance' },
    { id: 'claims', label: 'Approved claims', headline: 'Approved claims survive the close' },
    { id: 'prune', label: 'Settled records', headline: 'Clearing settled records frees the deposit' },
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
      note: 'Releases 5 and 6 replace `refund/0` with per-bucket `Redeem`. Recorded on Onyx: v6 Fund #1 closed, returned 50,000 ugnot from the `emergency` deposit address to the donor’s refund address, and paid 100,000 ugnot to the reimbursements donor and 440,000 ugnot to the sponsor from general.',
      actors: ['sponsor', 'anyone', 'donors'],
      evidence: { label: 'v6 Fund #1', links: receipts(RECORDED.v6Redeem) },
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

export const SPENDING_POLICIES = [maintenance, reimbursements, openGrants, emergency, agent, stipends]
export const FUND_OPERATIONS = [depositFlow, check, closing]
export const FLOWS = [...SPENDING_POLICIES, ...FUND_OPERATIONS]
