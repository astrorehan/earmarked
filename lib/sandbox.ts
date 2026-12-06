import { LANES, MAX_INT64, type Ledger, type ProgramStatus } from './budget'
import { EMERGENCY_RESERVE, evaluateSpend, SPEND_LIMITS } from './spending'

export const SANDBOX_LANES = [...LANES, 'optimistic'] as const
export type SandboxLane = typeof SANDBOX_LANES[number]

export const SANDBOX_ROLES = {
  observer: 'Observer',
  sponsor: 'Sponsor',
  coordinator: 'Coordinator',
  reviewer1: 'Reviewer 1',
  reviewer2: 'Reviewer 2',
  reviewer3: 'Reviewer 3',
  clerk: 'Clerk',
  finance: 'Finance officer',
  proposer: 'Proposer',
  guardian: 'Guardian',
  guardian2: 'Guardian 2',
  recipient: 'Recipient',
} as const
export type SandboxRole = keyof typeof SANDBOX_ROLES

export const SANDBOX_POLICIES = {
  maintenance: {
    title: 'Maintenance', item: 'Milestone', submitter: 'coordinator',
    itemCap: 600_000n, periodCap: 800_000n, canBreachFloor: false,
  },
  reimbursements: {
    title: 'Reimbursements', item: 'Expense', submitter: 'clerk',
    itemCap: 300_000n, periodCap: 500_000n, canBreachFloor: false,
  },
  optimistic: {
    title: 'Optimistic Ops / Emergency', item: 'Proposal', submitter: 'proposer',
    itemCap: 250_000n, periodCap: 400_000n, canBreachFloor: true,
  },
} as const

export const SANDBOX_REVIEWERS = ['reviewer1', 'reviewer2', 'reviewer3'] as const
export const SANDBOX_START = 1_000
export const SANDBOX_CHALLENGE_BLOCKS = 5
export const SANDBOX_MAX_HOLD = 300
const periodBlocks = 300
const issueEnd = SANDBOX_START + 1_800
type Reviewer = typeof SANDBOX_REVIEWERS[number]
type Vote = 'approved' | 'rejected'
type ItemState = 'reserved' | Vote | 'expired' | 'canceled'
type Balance = Record<keyof Ledger, bigint>

export type SandboxItem = {
  id: number
  lane: SandboxLane
  recipient: SandboxRole
  amount: bigint
  status: ItemState
  period: number
  deadline: number
  challengeEnd?: number
  commitment: string
  memo: string
  votes: Partial<Record<Reviewer | 'finance', Vote>>
  paid: boolean
}

type Entry = {
  height: number
  actor: SandboxRole
  label: string
  detail?: string
  amount?: bigint
  blocked?: boolean
}

export type SandboxState = {
  height: number
  balance: Balance
  status: Exclude<ProgramStatus, 'draft'>
  reserveFloor: bigint
  pruned: boolean
  closedPeriod?: number
  usage: Record<SandboxLane, Record<number, bigint>>
  nextId: Record<SandboxLane, number>
  items: SandboxItem[]
  refund?: { amount: bigint; paid: boolean }
  events: Entry[]
}

type ItemKey = { lane: SandboxLane; id: number }
export type SandboxCommand =
  | { type: 'reserve'; lane: SandboxLane; recipient: SandboxRole; amount: bigint; hold: number; commitment: string; memo: string }
  | ({ type: 'vote'; approve: boolean; commitment: string } & ItemKey)
  | ({ type: 'veto'; reason: string } & ItemKey)
  | ({ type: 'settle' | 'expire' | 'cancel' | 'withdraw' } & ItemKey)
  | { type: 'advance'; blocks: number }
  | { type: 'fund'; amount: bigint }
  | { type: 'updateFloor'; floor: bigint }
  | { type: 'prune' }
  | { type: 'close' | 'finalize' | 'refund' }

class SandboxRuleError extends Error {}

function requireRule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new SandboxRuleError(message)
}

function emptyUsage(): SandboxState['usage'] {
  return { maintenance: {}, reimbursements: {}, optimistic: {} }
}

export function createSandbox(): SandboxState {
  return {
    height: SANDBOX_START,
    balance: { funded: 1_000_000n, available: 1_000_000n, reserved: 0n, claimable: 0n, paid: 0n },
    status: 'active',
    reserveFloor: EMERGENCY_RESERVE,
    pruned: false,
    usage: emptyUsage(),
    nextId: { maintenance: 1, reimbursements: 1, optimistic: 1 },
    items: [],
    events: [{
      height: SANDBOX_START, actor: 'sponsor', label: 'Program funded',
      detail: '100,000 ugnot protected as the Dana Darurat reserve floor', amount: 1_000_000n,
    }],
  }
}

export function sandboxLedger({ balance }: SandboxState): Ledger {
  return {
    funded: String(balance.funded),
    available: String(balance.available),
    reserved: String(balance.reserved),
    claimable: String(balance.claimable),
    paid: String(balance.paid),
  }
}

export function sandboxPeriod(state: SandboxState) {
  return state.closedPeriod ?? Math.floor((state.height - SANDBOX_START) / periodBlocks)
}

export function checkSandboxSpend(state: SandboxState, lane: SandboxLane, amount: bigint) {
  const policy = SANDBOX_POLICIES[lane]
  return evaluateSpend({
    ...policy,
    amount,
    used: state.usage[lane][sandboxPeriod(state)] ?? 0n,
    available: state.balance.available,
    reserveFloor: state.reserveFloor,
  })
}

export function assertSandboxConserved({ balance }: SandboxState) {
  const { funded, available, reserved, claimable, paid } = balance
  if (funded !== available + reserved + claimable + paid || Object.values(balance).some((value) => value < 0n)) {
    throw new Error('Sandbox ledger is out of balance.')
  }
}

function log(state: SandboxState, actor: SandboxRole, entry: Omit<Entry, 'height' | 'actor'>): SandboxState {
  return { ...state, events: [...state.events, { ...entry, height: state.height, actor }] }
}

function requireMemo(value: string) {
  requireRule(
    new TextEncoder().encode(value).length <= 80 && !/[\p{C}\p{Zl}\p{Zp}|\[\]<>]/u.test(value),
    'Use up to 80 bytes of single-line text without |, brackets, or angle brackets.',
  )
}

function chargePeriod(state: SandboxState, lane: SandboxLane, period: number, change: bigint) {
  const used = state.usage[lane][period] ?? 0n
  return { ...state.usage, [lane]: { ...state.usage[lane], [period]: used + change } }
}

function itemTitle(item: SandboxItem) {
  return `${SANDBOX_POLICIES[item.lane].item} #${item.id}`
}

function reserve(state: SandboxState, actor: SandboxRole, command: Extract<SandboxCommand, { type: 'reserve' }>) {
  const { lane, recipient, amount, hold, commitment, memo } = command
  const policy = SANDBOX_POLICIES[lane]
  requireRule(actor === policy.submitter, `Only the ${SANDBOX_ROLES[policy.submitter].toLowerCase()} can submit in this lane.`)
  requireRule(state.status === 'active', 'This program is closed to new reservations.')
  requireRule(lane !== 'reimbursements' || recipient !== 'finance', 'Finance officer cannot be an expense recipient.')
  requireRule(amount > 0n && amount <= MAX_INT64, 'Enter a positive whole amount in ugnot.')
  requireRule(Number.isInteger(hold) && hold > 0 && hold <= SANDBOX_MAX_HOLD, `Choose a hold of 1 to ${SANDBOX_MAX_HOLD} blocks.`)
  requireRule(lane !== 'optimistic' || hold > SANDBOX_CHALLENGE_BLOCKS, `The hold must be longer than the ${SANDBOX_CHALLENGE_BLOCKS}-block challenge window.`)
  requireRule(/^[a-f0-9]{64}$/.test(commitment), 'A SHA-256 evidence commitment is required.')
  requireMemo(memo)
  const check = checkSandboxSpend(state, lane, amount)
  if (check.bindingConstraint) throw new SandboxRuleError(SPEND_LIMITS[check.bindingConstraint].error)

  const item: SandboxItem = {
    id: state.nextId[lane],
    lane, recipient, amount, commitment, memo,
    status: 'reserved',
    period: sandboxPeriod(state),
    deadline: state.height + hold,
    challengeEnd: lane === 'optimistic' ? state.height + SANDBOX_CHALLENGE_BLOCKS : undefined,
    votes: {},
    paid: false,
  }
  const { balance } = state
  const breachesFloor = policy.canBreachFloor && balance.available - amount < state.reserveFloor
  return log({
    ...state,
    balance: { ...balance, available: balance.available - amount, reserved: balance.reserved + amount },
    usage: chargePeriod(state, lane, item.period, amount),
    items: [...state.items, item],
    nextId: { ...state.nextId, [lane]: item.id + 1 },
  }, actor, {
    label: breachesFloor ? 'Emergency reservation used the protected floor' : 'Funds reserved',
    detail: itemTitle(item), amount,
  })
}

function replaceItem(state: SandboxState, item: SandboxItem) {
  return state.items.map((entry) => entry.lane === item.lane && entry.id === item.id ? item : entry)
}

function resolve(
  state: SandboxState,
  actor: SandboxRole,
  item: SandboxItem,
  status: Exclude<ItemState, 'reserved'>,
  label: string,
  detail = itemTitle(item),
) {
  const { balance } = state
  const { amount, lane, period } = item
  const approved = status === 'approved'
  return log({
    ...state,
    balance: {
      ...balance,
      reserved: balance.reserved - amount,
      claimable: balance.claimable + (approved ? amount : 0n),
      available: balance.available + (approved ? 0n : amount),
    },
    usage: approved ? state.usage : chargePeriod(state, lane, period, -amount),
    items: replaceItem(state, { ...item, status }),
  }, actor, { label, detail, amount })
}

// A decision carries the item's evidence commitment. An empty one means nobody checked the proof yet.
function requireEvidence(item: SandboxItem, commitment: string) {
  requireRule(commitment, 'Verify the proof first. A decision has to carry the evidence commitment it checked.')
  requireRule(commitment === item.commitment, 'The evidence does not match this item.')
}

function vote(state: SandboxState, actor: SandboxRole, item: SandboxItem, approve: boolean, commitment: string) {
  const decision = approve ? 'approved' : 'rejected'
  requireRule(item.lane !== 'optimistic', 'Emergency proposals use veto and settlement.')
  if (item.lane === 'reimbursements') {
    requireRule(actor === 'finance', 'Only the finance officer can decide expenses.')
    requireRule(item.recipient !== actor, 'Finance officer cannot be an expense recipient.')
    requireEvidence(item, commitment)
    return resolve(state, actor, { ...item, votes: { finance: decision } }, decision, `Expense ${decision}`)
  }
  const reviewer = SANDBOX_REVIEWERS.find((role) => role === actor)
  requireRule(reviewer, 'Only reviewers can vote on milestones.')
  requireRule(item.recipient !== reviewer, 'Self-review blocked. A recipient cannot vote on their own milestone.')
  requireEvidence(item, commitment)
  requireRule(!item.votes[reviewer], 'This reviewer has already voted.')

  const updated = { ...item, votes: { ...item.votes, [reviewer]: decision } }
  const voted = log({ ...state, items: replaceItem(state, updated) }, actor, {
    label: approve ? 'Voted to approve' : 'Voted to reject', detail: itemTitle(item),
  })
  const eligible = SANDBOX_REVIEWERS.filter((role) => role !== item.recipient)
  const approvals = eligible.filter((role) => updated.votes[role] === 'approved').length
  const rejections = eligible.filter((role) => updated.votes[role] === 'rejected').length
  const remaining = eligible.length - approvals - rejections
  if (approvals === 2) return resolve(voted, actor, updated, 'approved', 'Approval quorum reached')
  if (rejections === 2) return resolve(voted, actor, updated, 'rejected', 'Rejection quorum reached')
  if (approvals + remaining < 2 && rejections + remaining < 2) {
    return resolve(voted, actor, updated, 'rejected', 'Reviewer deadlock released the hold')
  }
  return voted
}

function transition(state: SandboxState, actor: SandboxRole, command: SandboxCommand): SandboxState {
  const { balance } = state
  switch (command.type) {
    case 'reserve':
      return reserve(state, actor, command)
    case 'fund': {
      const { amount } = command
      requireRule(actor === 'sponsor', 'Only the sponsor can add funds.')
      requireRule(state.status === 'active', 'Only an active program can be funded.')
      requireRule(amount > 0n, 'Enter a positive whole amount in ugnot.')
      requireRule(amount <= MAX_INT64 - balance.funded, 'This funding would exceed the ledger limit.')
      return log({
        ...state,
        balance: { ...balance, funded: balance.funded + amount, available: balance.available + amount },
      }, actor, { label: 'Program funded', amount })
    }
    case 'updateFloor': {
      const { floor } = command
      requireRule(actor === 'sponsor', 'Only the sponsor can update the reserve floor.')
      requireRule(state.status === 'active', 'Only an active program can update its reserve floor.')
      requireRule(floor >= 0n, 'The reserve floor must be non-negative.')
      return log({ ...state, reserveFloor: floor }, actor, { label: 'Reserve floor updated', amount: floor })
    }
    case 'advance': {
      const height = state.height + command.blocks
      requireRule(Number.isSafeInteger(height) && Number.isInteger(command.blocks) && command.blocks > 0, 'Enter a positive number of blocks.')
      const status = state.status === 'active' && height >= issueEnd ? 'issuance_closed' : state.status
      return log({ ...state, height, status }, actor, { label: `Advanced ${command.blocks} blocks` })
    }
    case 'close':
      requireRule(actor === 'sponsor', 'Only the sponsor can close issuance.')
      requireRule(state.status === 'active', 'Issuance is already closed.')
      return log({ ...state, status: 'issuance_closed' }, actor, { label: 'Issuance closed' })
    case 'finalize':
      requireRule(state.status === 'issuance_closed', 'Close issuance before finalizing.')
      requireRule(balance.reserved === 0n, 'Resolve or expire outstanding reservations before finalizing.')
      return log({
        ...state,
        status: 'closed',
        closedPeriod: sandboxPeriod(state),
        refund: balance.available > 0n ? { amount: balance.available, paid: false } : undefined,
        balance: { ...balance, available: 0n, claimable: balance.claimable + balance.available },
      }, actor, { label: 'Program finalized', detail: 'Unspent funds moved into the sponsor refund.', amount: balance.available })
    case 'refund': {
      requireRule(actor === 'sponsor', 'The refund is payable only to the sponsor.')
      requireRule(state.refund && !state.refund.paid, 'There is no unpaid sponsor refund.')
      const { amount } = state.refund
      return log({
        ...state, refund: { amount, paid: true },
        balance: { ...balance, claimable: balance.claimable - amount, paid: balance.paid + amount },
      }, actor, { label: 'Sponsor refund withdrawn', amount })
    }
    case 'prune':
      requireRule(actor === 'sponsor', 'Only the sponsor can prune a closed program.')
      requireRule(
        state.status === 'closed' && balance.claimable === 0n && balance.reserved === 0n && !state.pruned,
        'Pruning requires a closed, unpruned program with all reservations and claims settled.',
      )
      return log({ ...state, items: [], usage: emptyUsage(), pruned: true }, actor, {
        label: 'Closed program pruned', detail: 'Cleared reservation and period usage records to reclaim storage.',
      })
  }

  const item = state.items.find(({ lane, id }) => lane === command.lane && id === command.id)
  requireRule(item, 'Choose an existing item.')
  if (command.type === 'withdraw') {
    requireRule(item.status === 'approved' && !item.paid, 'This item has no unpaid claim.')
    requireRule(item.recipient === actor, 'The claim is payable only to its recipient.')
    const { amount } = item
    return log({
      ...state,
      balance: { ...balance, claimable: balance.claimable - amount, paid: balance.paid + amount },
      items: replaceItem(state, { ...item, paid: true }),
    }, actor, { label: 'Payment withdrawn', detail: itemTitle(item), amount })
  }

  requireRule(item.status === 'reserved', 'This reservation has already resolved.')
  if (command.type === 'expire') {
    requireRule(state.height >= item.deadline, 'The hold has not reached its deadline.')
    return resolve(state, actor, item, 'expired', 'Expired reservation released')
  }
  requireRule(state.height < item.deadline, 'This hold reached its deadline. Anyone can expire it.')
  switch (command.type) {
    case 'vote':
      return vote(state, actor, item, command.approve, command.commitment)
    case 'cancel':
      requireRule(actor === SANDBOX_POLICIES[item.lane].submitter, 'Only the submitter can cancel this hold.')
      requireRule(Object.keys(item.votes).length === 0, 'A decision has already been recorded.')
      return resolve(state, actor, item, 'canceled', 'Reservation canceled')
    case 'veto':
      requireRule(actor === 'guardian' || actor === 'guardian2', 'Only a guardian can veto an emergency proposal.')
      requireRule(item.challengeEnd !== undefined && state.height < item.challengeEnd, 'The challenge window is closed.')
      requireMemo(command.reason)
      return resolve(state, actor, item, 'rejected', 'Guardian veto released the hold', command.reason || itemTitle(item))
    case 'settle':
      requireRule(item.challengeEnd !== undefined && state.height >= item.challengeEnd, 'Wait until the challenge window closes.')
      return resolve(state, actor, item, 'approved', 'Optimistic proposal settled')
  }
}

export function stepSandbox(state: SandboxState, actor: SandboxRole, command: SandboxCommand) {
  const next = transition(state, actor, command)
  assertSandboxConserved(next)
  return next
}

export function attemptSandbox(state: SandboxState, actor: SandboxRole, command: SandboxCommand) {
  try {
    return { state: stepSandbox(state, actor, command) }
  } catch (error) {
    if (!(error instanceof SandboxRuleError)) throw error
    return {
      state: log(state, actor, { label: 'Action blocked', detail: error.message, blocked: true }),
      error: error.message,
    }
  }
}
