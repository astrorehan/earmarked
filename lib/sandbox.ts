import { LANES, MAX_INT64, type Ledger, type ProgramStatus } from './budget'
import { EMERGENCY_RESERVE, evaluateSpend } from './spending'

export const SANDBOX_LANES = [...LANES, 'optimistic'] as const
export type SandboxLane = typeof SANDBOX_LANES[number]

export const SANDBOX_ROLES = {
  observer: 'Viewer',
  sponsor: 'Treasurer',
  coordinator: 'Maintenance requester',
  reviewer1: 'Approver 1',
  reviewer2: 'Approver 2',
  reviewer3: 'Approver 3',
  clerk: 'Expense requester',
  finance: 'Finance approver',
  proposer: 'Emergency requester',
  guardian: 'Guardian',
  guardian2: 'Guardian 2',
  recipient: 'Payee',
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
    title: 'Emergency', item: 'Emergency request', submitter: 'proposer',
    itemCap: 250_000n, periodCap: 400_000n, canBreachFloor: true,
  },
} as const

export const SANDBOX_LIMIT_ERRORS = {
  item_cap: 'Exceeds the limit per request.',
  period_cap: 'Exceeds this team’s budget per period.',
  shared_balance: 'Not enough funds left in the shared fund.',
  reserve_floor: 'Emergency reserve is protected for ordinary teams.',
  earmarked_elsewhere: 'The fund has the money, but it is earmarked for other teams.',
  lane_frozen: 'This team is frozen and cannot take new requests right now.',
  lane_retired: 'This team is retired and no longer accepts new requests.',
  exit_window: 'This team is paused while a limit change is queued. New requests wait until someone applies the change or the treasurer cancels it. Earmark donors can take their share back meanwhile.',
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
      height: SANDBOX_START, actor: 'sponsor', label: 'Fund opened',
      detail: '0.10 GNOT protected as the emergency reserve', amount: 1_000_000n,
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
  requireRule(actor === policy.submitter, `Only the ${SANDBOX_ROLES[policy.submitter].toLowerCase()} can submit for this team.`)
  requireRule(state.status === 'active', 'This fund is closed to new requests.')
  requireRule(lane !== 'reimbursements' || recipient !== 'finance', 'Finance approver cannot be an expense payee.')
  requireRule(amount > 0n && amount <= MAX_INT64, 'Enter a positive GNOT amount.')
  requireRule(Number.isInteger(hold) && hold > 0 && hold <= SANDBOX_MAX_HOLD, `Choose a hold length of 1 to ${SANDBOX_MAX_HOLD} steps.`)
  requireRule(lane !== 'optimistic' || hold > SANDBOX_CHALLENGE_BLOCKS, 'The hold length must be longer than the review window.')
  requireRule(/^[a-f0-9]{64}$/.test(commitment), 'A receipt fingerprint is required.')
  requireMemo(memo)
  const check = checkSandboxSpend(state, lane, amount)
  if (check.bindingConstraint) throw new SandboxRuleError(SANDBOX_LIMIT_ERRORS[check.bindingConstraint])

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
    label: breachesFloor ? 'Emergency request drew from the emergency reserve' : 'Funds set aside',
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

// A decision carries the item's receipt fingerprint. An empty one means nobody verified the receipt yet.
function requireEvidence(item: SandboxItem, commitment: string) {
  requireRule(commitment, 'Verify the receipt first. A decision must carry the verified receipt fingerprint.')
  requireRule(commitment === item.commitment, 'The receipt fingerprint does not match this request.')
}

function vote(state: SandboxState, actor: SandboxRole, item: SandboxItem, approve: boolean, commitment: string) {
  const decision = approve ? 'approved' : 'rejected'
  requireRule(item.lane !== 'optimistic', 'Emergency requests use guardian blocks and finalization.')
  if (item.lane === 'reimbursements') {
    requireRule(actor === 'finance', 'Only the finance approver can decide expenses.')
    requireRule(item.recipient !== actor, 'Finance approver cannot be an expense payee.')
    requireEvidence(item, commitment)
    return resolve(state, actor, { ...item, votes: { finance: decision } }, decision, `Expense ${decision}`)
  }
  const reviewer = SANDBOX_REVIEWERS.find((role) => role === actor)
  requireRule(reviewer, 'Only approvers can vote on milestones.')
  requireRule(item.recipient !== reviewer, 'Self-approval blocked. A payee cannot approve their own milestone.')
  requireEvidence(item, commitment)
  requireRule(!item.votes[reviewer], 'This approver has already voted.')

  const updated = { ...item, votes: { ...item.votes, [reviewer]: decision } }
  const voted = log({ ...state, items: replaceItem(state, updated) }, actor, {
    label: approve ? 'Voted to approve' : 'Voted to reject', detail: itemTitle(item),
  })
  const eligible = SANDBOX_REVIEWERS.filter((role) => role !== item.recipient)
  const approvals = eligible.filter((role) => updated.votes[role] === 'approved').length
  const rejections = eligible.filter((role) => updated.votes[role] === 'rejected').length
  const remaining = eligible.length - approvals - rejections
  if (approvals === 2) return resolve(voted, actor, updated, 'approved', '2 of 3 approvals reached')
  if (rejections === 2) return resolve(voted, actor, updated, 'rejected', '2 of 3 rejections reached')
  if (approvals + remaining < 2 && rejections + remaining < 2) {
    return resolve(voted, actor, updated, 'rejected', 'Split vote released the set-aside funds')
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
      requireRule(actor === 'sponsor', 'Only the treasurer can add funds.')
      requireRule(state.status === 'active', 'Only an active fund can receive top-ups.')
      requireRule(amount > 0n, 'Enter a positive GNOT amount.')
      requireRule(amount <= MAX_INT64 - balance.funded, 'This top-up would exceed the ledger limit.')
      return log({
        ...state,
        balance: { ...balance, funded: balance.funded + amount, available: balance.available + amount },
      }, actor, { label: 'Fund topped up', amount })
    }
    case 'updateFloor': {
      const { floor } = command
      requireRule(actor === 'sponsor', 'Only the treasurer can update the emergency reserve.')
      requireRule(state.status === 'active', 'Only an active fund can update its emergency reserve.')
      requireRule(floor >= 0n, 'The emergency reserve cannot be negative.')
      return log({ ...state, reserveFloor: floor }, actor, { label: 'Emergency reserve updated', amount: floor })
    }
    case 'advance': {
      const height = state.height + command.blocks
      requireRule(Number.isSafeInteger(height) && Number.isInteger(command.blocks) && command.blocks > 0, 'Enter a positive number of steps.')
      const status = state.status === 'active' && height >= issueEnd ? 'issuance_closed' : state.status
      return log({ ...state, height, status }, actor, {
        label: `Time advanced (${command.blocks} ${command.blocks === 1 ? 'step' : 'steps'})`,
      })
    }
    case 'close':
      requireRule(actor === 'sponsor', 'Only the treasurer can stop new requests.')
      requireRule(state.status === 'active', 'New requests are already stopped.')
      return log({ ...state, status: 'issuance_closed' }, actor, { label: 'Stopped new requests' })
    case 'finalize':
      requireRule(state.status === 'issuance_closed', 'Stop new requests before closing the fund.')
      requireRule(balance.reserved === 0n, 'Resolve or expire waiting requests before closing the fund.')
      return log({
        ...state,
        status: 'closed',
        closedPeriod: sandboxPeriod(state),
        refund: balance.available > 0n ? { amount: balance.available, paid: false } : undefined,
        balance: { ...balance, available: 0n, claimable: balance.claimable + balance.available },
      }, actor, { label: 'Fund closed', detail: 'Unspent funds moved into the treasurer refund.', amount: balance.available })
    case 'refund': {
      requireRule(actor === 'sponsor', 'The refund is payable only to the treasurer.')
      requireRule(state.refund && !state.refund.paid, 'There is no unpaid treasurer refund.')
      const { amount } = state.refund
      return log({
        ...state, refund: { amount, paid: true },
        balance: { ...balance, claimable: balance.claimable - amount, paid: balance.paid + amount },
      }, actor, { label: 'Treasurer refund collected', amount })
    }
    case 'prune':
      requireRule(actor === 'sponsor', 'Only the treasurer can clear closed records.')
      requireRule(
        state.status === 'closed' && balance.claimable === 0n && balance.reserved === 0n && !state.pruned,
        'Clearing requires a closed, unpruned fund with all waiting requests and payouts finished.',
      )
      return log({ ...state, items: [], usage: emptyUsage(), pruned: true }, actor, {
        label: 'Closed records cleared', detail: 'Cleared closed request and period usage records to reclaim storage.',
      })
  }

  const item = state.items.find(({ lane, id }) => lane === command.lane && id === command.id)
  requireRule(item, 'Choose an existing request.')
  if (command.type === 'withdraw') {
    requireRule(item.status === 'approved' && !item.paid, 'This request has no unpaid payout.')
    requireRule(item.recipient === actor, 'This payout is payable only to its payee.')
    const { amount } = item
    return log({
      ...state,
      balance: { ...balance, claimable: balance.claimable - amount, paid: balance.paid + amount },
      items: replaceItem(state, { ...item, paid: true }),
    }, actor, { label: 'Payment collected', detail: itemTitle(item), amount })
  }

  requireRule(item.status === 'reserved', 'This request is already resolved.')
  if (command.type === 'expire') {
    requireRule(state.height >= item.deadline, 'This request has not reached its deadline.')
    return resolve(state, actor, item, 'expired', 'Expired request released')
  }
  requireRule(state.height < item.deadline, 'This request passed its deadline. Anyone can release it.')
  switch (command.type) {
    case 'vote':
      return vote(state, actor, item, command.approve, command.commitment)
    case 'cancel':
      requireRule(actor === SANDBOX_POLICIES[item.lane].submitter, 'Only the requester can cancel this request.')
      requireRule(Object.keys(item.votes).length === 0, 'A decision has already been recorded.')
      return resolve(state, actor, item, 'canceled', 'Request canceled')
    case 'veto':
      requireRule(actor === 'guardian' || actor === 'guardian2', 'Only a guardian can block an emergency request.')
      requireRule(item.challengeEnd !== undefined && state.height < item.challengeEnd, 'The review window has ended.')
      requireMemo(command.reason)
      return resolve(state, actor, item, 'rejected', 'Guardian blocked request and returned funds', command.reason || itemTitle(item))
    case 'settle':
      requireRule(item.challengeEnd !== undefined && state.height >= item.challengeEnd, 'Wait until the review window finishes.')
      return resolve(state, actor, item, 'approved', 'Emergency request finalized')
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
