import { MAX_INT64, type Ledger, type SpendConstraint } from './budget'

export type CoreEarmarkLaneId = 'maintenance' | 'reimbursements' | 'escalation'
export type EarmarkLaneId = CoreEarmarkLaneId | 'agent'
export type BucketKey = '' | EarmarkLaneId
export type FundStatus = 'active' | 'issuance_closed' | 'closed'
export type EarmarkItemStatus = 'reserved' | 'approved' | 'rejected' | 'expired' | 'canceled'
export type EscalationTier = 1 | 2 | 3
export type RedeemReason = 'closed' | 'retired' | 'exit_window'
export type EarmarkSpendConstraint = SpendConstraint | 'exit_window'

export type EarmarkLedger = {
  funded: bigint
  available: bigint
  reserved: bigint
  claimable: bigint
  paid: bigint
}

export type DonorStake = {
  epoch: number
  contributed: bigint
}

export type BucketDonorEntry = {
  donor: string
  contributed: bigint
  redeemed: bigint
}

export type EarmarkBucket = {
  earmark: BucketKey
  ledger: EarmarkLedger
  /** Donor -> contribution stake; entries from older epochs (epoch !== bucket.epoch) count as zero everywhere. */
  stakes: Record<string, DonorStake>
  /** Sum of live contributions in the current epoch. */
  live: bigint
  /** Count of donors with a live current-epoch stake. */
  liveDonors: number
  /** Incremented when a deposit or lapse arrives while live > 0 and backing == 0. */
  epoch: number
  /** Donor -> total ever deposited directly to this bucket (for playground receipts). */
  totalContributed: Record<string, bigint>
  /** Donor -> total paid back via Redeem. */
  redeemed: Record<string, bigint>
  /** Total paid back through Redeem across all donors. */
  refunded: bigint
  /** Earmark only: funds that lapsed into the general bucket. */
  lapsed: bigint
  /** Snapshot at FinalizeClose: free money left for redemption. */
  refundPool: bigint
  /** Snapshot at FinalizeClose: live contributions entitled to refundPool. */
  refundLive: bigint
}

export type EscalationConfig = {
  requester: string
  pettyApprover: string
  financeOfficer: string
  reviewers: string[]
  quorum: number
  pettyLimit: bigint
  standardLimit: bigint
}

export type OptimisticConfig = {
  proposer: string
  guardians: string[]
  challengeBlocks: number
}

export type EarmarkPolicy = {
  lane: EarmarkLaneId
  title: string
  itemLabel: string
  itemCap: bigint
  periodCap: bigint
  canBreachFloor: boolean
  frozen: boolean
  pendingUnfreezeETA: number
  retired: boolean
  pendingPeriodCap: bigint
  pendingItemCap: bigint
  pendingCapsETA: number
  earmark: EarmarkBucket
  escalation?: EscalationConfig
  optimistic?: OptimisticConfig
}

export type EarmarkItem = {
  id: number
  lane: EarmarkLaneId
  recipient: string
  /** Original requested amount (unchanged by partial approval). */
  requested: bigint
  /** Current reserved or approved amount (may be smaller after partial approval). */
  amount: bigint
  fromEarmark: bigint
  fromGeneral: bigint
  status: EarmarkItemStatus
  period: number
  deadline: number
  /** Optimistic-only challenge window end block. */
  challengeEnd?: number
  /** Optional evidence digest (e.g. SHA-256 of decision record). */
  evidenceHash?: string
  memo: string
  note: string
  paid: boolean
  /** Optimistic-only guardian who vetoed or keeper who settled. */
  vetoedBy?: string
  settledBy?: string
  /** Escalation-only fields. */
  tier?: EscalationTier
  exposure?: bigint
  financeVote?: 'approved' | 'rejected'
  pendingPartialAmount?: bigint
  pendingPartialNote?: string
  votes: Record<string, 'approved' | 'rejected'>
}

export type EarmarkSpendCheck = {
  allowed: boolean
  amount: bigint
  available: bigint
  earmarkRoom: bigint
  generalRoom: bigint
  elsewhereEarmarked: bigint
  poolRoom: bigint
  itemRoom: bigint
  periodRoom: bigint
  maxAllowed: bigint
  shortfall: bigint
  bindingConstraint: EarmarkSpendConstraint | null
}

export type DonorStakeReceipt = {
  earmark: BucketKey
  gave: bigint
  liveContributed: bigint
  shareBps: number
  bucketPayeeSpent: bigint
  spentFromShare: bigint
  estimate: bigint
  redeemed: bigint
  redeemable: boolean
}

export type EarmarkDonorReceipt = {
  donor: string
  stakes: DonorStakeReceipt[]
}

export type EarmarkFundState = {
  sponsor: string
  height: number
  startHeight: number
  periodBlocks: number
  govDelay: number
  status: FundStatus
  reserveFloor: bigint
  closedPeriod?: number
  general: EarmarkBucket
  policies: Record<CoreEarmarkLaneId, EarmarkPolicy> & Partial<Record<'agent', EarmarkPolicy>>
  usage: Record<CoreEarmarkLaneId, Record<number, bigint>> & Partial<Record<'agent', Record<number, bigint>>>
  nextId: Record<CoreEarmarkLaneId, number> & Partial<Record<'agent', number>>
  items: EarmarkItem[]
  unpaidClaims: bigint
}

export class EarmarkRuleError extends Error {
  constraint?: EarmarkSpendConstraint
  constructor(message: string, constraint?: EarmarkSpendConstraint) {
    super(message)
    this.name = 'EarmarkRuleError'
    this.constraint = constraint
  }
}

function requireRule(condition: unknown, message: string, constraint?: EarmarkSpendConstraint): asserts condition {
  if (!condition) throw new EarmarkRuleError(message, constraint)
}

/** Exact integer floor(a * b / c) matching budget/v4 MulDiv semantics. */
export function mulDiv(a: bigint, b: bigint, c: bigint): bigint {
  if (a < 0n || b < 0n || c <= 0n) {
    throw new EarmarkRuleError('mulDiv requires non-negative inputs and positive divisor')
  }
  const result = (a * b) / c
  if (result > MAX_INT64) {
    throw new EarmarkRuleError('mulDiv result overflows int64')
  }
  return result
}

export function emptyLedger(): EarmarkLedger {
  return { funded: 0n, available: 0n, reserved: 0n, claimable: 0n, paid: 0n }
}

export function createBucket(earmark: BucketKey): EarmarkBucket {
  return {
    earmark,
    ledger: emptyLedger(),
    stakes: {},
    live: 0n,
    liveDonors: 0,
    epoch: 0,
    totalContributed: {},
    redeemed: {},
    refunded: 0n,
    lapsed: 0n,
    refundPool: 0n,
    refundLive: 0n,
  }
}

/** Bucket value B = Available + Reserved (committed Claimable/Paid funds are excluded; release 5 Addendum). */
export function bucketBacking(bucket: EarmarkBucket): bigint {
  return bucket.ledger.available + bucket.ledger.reserved
}

/** Current-epoch donor stake; entries from older epochs count as zero live contribution. */
export function currentStake(bucket: EarmarkBucket, donor: string): DonorStake {
  const stake = bucket.stakes[donor]
  if (!stake || stake.epoch !== bucket.epoch) {
    return { epoch: 0, contributed: 0n }
  }
  return stake
}

/**
 * Pure deposit validation matching treasury/v5 bucket.previewDeposit (release 5 Addendum).
 * Validates overflow bounds and checks whether live > 0 && B == 0 starts a new epoch.
 */
export function previewDeposit(bucket: EarmarkBucket, amount: bigint): { newEpoch: boolean } {
  requireRule(amount > 0n && amount <= MAX_INT64, 'Funding amount must be positive.')
  requireRule(bucket.ledger.funded <= MAX_INT64 - amount, 'Funding exceeds ledger limit.')
  requireRule(bucket.ledger.available <= MAX_INT64 - amount, 'Funding exceeds ledger limit.')
  if (bucket.live > 0n && bucketBacking(bucket) === 0n) {
    return { newEpoch: true }
  }
  requireRule(bucket.live <= MAX_INT64 - amount, 'Live contribution total exceeds ledger limit.')
  return { newEpoch: false }
}

function startNewEpoch(bucket: EarmarkBucket): EarmarkBucket {
  return {
    ...bucket,
    epoch: bucket.epoch + 1,
    live: 0n,
    liveDonors: 0,
  }
}

function addStake(
  bucket: EarmarkBucket,
  donor: string,
  amount: bigint,
  recordTotalContributed: boolean,
): EarmarkBucket {
  const prev = currentStake(bucket, donor)
  const liveDonors = prev.contributed === 0n ? bucket.liveDonors + 1 : bucket.liveDonors
  const nextStake: DonorStake = {
    epoch: bucket.epoch,
    contributed: prev.contributed + amount,
  }
  const totalContributed = recordTotalContributed
    ? { ...bucket.totalContributed, [donor]: (bucket.totalContributed[donor] ?? 0n) + amount }
    : bucket.totalContributed
  return {
    ...bucket,
    stakes: { ...bucket.stakes, [donor]: nextStake },
    live: bucket.live + amount,
    liveDonors,
    totalContributed,
  }
}

export function ledgerToStrings(ledger: EarmarkLedger): Ledger {
  return {
    funded: String(ledger.funded),
    available: String(ledger.available),
    reserved: String(ledger.reserved),
    claimable: String(ledger.claimable),
    paid: String(ledger.paid),
  }
}

export function aggregateLedger(state: EarmarkFundState): EarmarkLedger {
  const buckets = allBuckets(state)
  return buckets.reduce<EarmarkLedger>(
    (acc, bucket) => ({
      funded: acc.funded + bucket.ledger.funded,
      available: acc.available + bucket.ledger.available,
      reserved: acc.reserved + bucket.ledger.reserved,
      claimable: acc.claimable + bucket.ledger.claimable,
      paid: acc.paid + bucket.ledger.paid,
    }),
    emptyLedger(),
  )
}

function requirePolicy(state: EarmarkFundState, lane: EarmarkLaneId): EarmarkPolicy {
  const policy = state.policies[lane]
  requireRule(policy, `Team "${lane}" does not exist.`)
  return policy
}

function activePolicies(state: EarmarkFundState): EarmarkPolicy[] {
  const list: EarmarkPolicy[] = [
    state.policies.maintenance,
    state.policies.reimbursements,
    state.policies.escalation,
  ]
  if (state.policies.agent) list.push(state.policies.agent)
  return list
}

export function allBuckets(state: EarmarkFundState): EarmarkBucket[] {
  return [state.general, ...activePolicies(state).map((policy) => policy.earmark)]
}

export function assertBucketConserved(bucket: EarmarkBucket) {
  const { funded, available, reserved, claimable, paid } = bucket.ledger
  const label = bucket.earmark || 'general'
  if (funded < 0n || available < 0n || reserved < 0n || claimable < 0n || paid < 0n) {
    throw new Error(`Bucket "${label}" has a negative ledger field.`)
  }
  if (funded !== available + reserved + claimable + paid) {
    throw new Error(`Bucket "${label}" failed conservation check.`)
  }
  if (bucket.live < 0n || bucket.liveDonors < 0 || bucket.epoch < 0) {
    throw new Error(`Bucket "${label}" has a negative contribution-accounting field.`)
  }
  if (bucket.refundPool < 0n || bucket.refundLive < 0n) {
    throw new Error(`Bucket "${label}" has a negative refund pool field.`)
  }
  let liveSum = 0n
  let activeDonors = 0
  for (const stake of Object.values(bucket.stakes)) {
    if (stake.epoch > bucket.epoch) {
      throw new Error(`Bucket "${label}" has a stake from a future epoch.`)
    }
    if (stake.epoch !== bucket.epoch) continue
    if (stake.contributed <= 0n) {
      throw new Error(`Bucket "${label}" has an invalid current-epoch stake.`)
    }
    liveSum += stake.contributed
    activeDonors += 1
  }
  if (liveSum !== bucket.live) {
    throw new Error(`Bucket "${label}" live sum mismatch: expected ${liveSum}, got ${bucket.live}.`)
  }
  if (activeDonors !== bucket.liveDonors) {
    throw new Error(`Bucket "${label}" liveDonors mismatch: expected ${activeDonors}, got ${bucket.liveDonors}.`)
  }
  if (bucketBacking(bucket) > bucket.live) {
    throw new Error(`Bucket "${label}" violated B <= live: backing ${bucketBacking(bucket)} > live ${bucket.live}.`)
  }
  if (bucket.live > bucket.ledger.funded) {
    throw new Error(`Bucket "${label}" violated live <= funded: live ${bucket.live} > funded ${bucket.ledger.funded}.`)
  }
}

export function assertEarmarkConserved(state: EarmarkFundState) {
  for (const bucket of allBuckets(state)) {
    assertBucketConserved(bucket)
    if (state.status === 'closed' && bucket.refundLive !== bucket.live) {
      throw new Error(`Closed bucket "${bucket.earmark || 'general'}" refundLive mismatch.`)
    }
  }
  const agg = aggregateLedger(state)
  if (agg.funded !== agg.available + agg.reserved + agg.claimable + agg.paid) {
    throw new Error('Aggregate ledger failed conservation check.')
  }
  const expectedUnpaid = state.items
    .filter((item) => item.status === 'approved' && !item.paid)
    .reduce((sum, item) => sum + item.amount, 0n)
  if (state.unpaidClaims !== expectedUnpaid) {
    throw new Error(`Unpaid claims mismatch: expected ${expectedUnpaid}, got ${state.unpaidClaims}.`)
  }
}

export function currentPeriod(state: EarmarkFundState): number {
  return state.closedPeriod ?? Math.floor((state.height - state.startHeight) / state.periodBlocks)
}

export function createEarmarkFund(options?: {
  sponsor?: string
  openingAmount?: bigint
  reserveFloor?: bigint
  govDelay?: number
  startHeight?: number
  periodBlocks?: number
  policies?: Partial<Record<EarmarkLaneId, Partial<Pick<EarmarkPolicy, 'itemCap' | 'periodCap' | 'canBreachFloor'>>>>
  escalation?: Partial<EscalationConfig>
}): EarmarkFundState {
  const sponsor = options?.sponsor ?? 'Claire'
  const openingAmount = options?.openingAmount ?? 600_000n
  const reserveFloor = options?.reserveFloor ?? 100_000n
  const govDelay = options?.govDelay ?? 12
  const startHeight = options?.startHeight ?? 1_000
  const periodBlocks = options?.periodBlocks ?? 300

  requireRule(openingAmount > 0n && openingAmount <= MAX_INT64, 'Opening deposit must be positive.')
  requireRule(reserveFloor >= 0n, 'Reserve floor cannot be negative.')

  const general = recordContribution(createBucket(''), sponsor, openingAmount)

  const state: EarmarkFundState = {
    sponsor,
    height: startHeight,
    startHeight,
    periodBlocks,
    govDelay,
    status: 'active',
    reserveFloor,
    general,
    policies: {
      maintenance: {
        lane: 'maintenance',
        title: 'Maintenance',
        itemLabel: 'Milestone',
        itemCap: options?.policies?.maintenance?.itemCap ?? 800_000n,
        periodCap: options?.policies?.maintenance?.periodCap ?? 900_000n,
        canBreachFloor: options?.policies?.maintenance?.canBreachFloor ?? false,
        frozen: false,
        pendingUnfreezeETA: 0,
        retired: false,
        pendingPeriodCap: 0n,
        pendingItemCap: 0n,
        pendingCapsETA: 0,
        earmark: createBucket('maintenance'),
      },
      reimbursements: {
        lane: 'reimbursements',
        title: 'Reimbursements',
        itemLabel: 'Expense',
        itemCap: options?.policies?.reimbursements?.itemCap ?? 300_000n,
        periodCap: options?.policies?.reimbursements?.periodCap ?? 500_000n,
        canBreachFloor: options?.policies?.reimbursements?.canBreachFloor ?? false,
        frozen: false,
        pendingUnfreezeETA: 0,
        retired: false,
        pendingPeriodCap: 0n,
        pendingItemCap: 0n,
        pendingCapsETA: 0,
        earmark: createBucket('reimbursements'),
      },
      escalation: {
        lane: 'escalation',
        title: 'Escalation',
        itemLabel: 'Request',
        itemCap: options?.policies?.escalation?.itemCap ?? 300_000n,
        periodCap: options?.policies?.escalation?.periodCap ?? 500_000n,
        canBreachFloor: options?.policies?.escalation?.canBreachFloor ?? false,
        frozen: false,
        pendingUnfreezeETA: 0,
        retired: false,
        pendingPeriodCap: 0n,
        pendingItemCap: 0n,
        pendingCapsETA: 0,
        earmark: createBucket('escalation'),
        escalation: {
          requester: options?.escalation?.requester ?? 'Emma',
          pettyApprover: options?.escalation?.pettyApprover ?? 'Daniel',
          financeOfficer: options?.escalation?.financeOfficer ?? 'Oliver',
          reviewers: options?.escalation?.reviewers ?? ['Elena', 'Lukas', 'Sophie'],
          quorum: options?.escalation?.quorum ?? 2,
          pettyLimit: options?.escalation?.pettyLimit ?? 40_000n,
          standardLimit: options?.escalation?.standardLimit ?? 100_000n,
        },
      },
    },
    usage: { maintenance: {}, reimbursements: {}, escalation: {} },
    nextId: { maintenance: 1, reimbursements: 1, escalation: 1 },
    items: [],
    unpaidClaims: 0n,
  }
  assertEarmarkConserved(state)
  return state
}

function recordContribution(bucket: EarmarkBucket, donor: string, amount: bigint): EarmarkBucket {
  const { newEpoch } = previewDeposit(bucket, amount)
  const base = newEpoch ? startNewEpoch(bucket) : bucket
  const withStake = addStake(base, donor, amount, true)
  return {
    ...withStake,
    ledger: {
      ...withStake.ledger,
      funded: withStake.ledger.funded + amount,
      available: withStake.ledger.available + amount,
    },
  }
}

/**
 * Absorbs lapsed earmark funds into the general bucket and records a 1:1 sponsor
 * contribution (using the same epoch rule as deposits; release 5 Addendum).
 */
function absorbLapse(general: EarmarkBucket, sponsor: string, amount: bigint): EarmarkBucket {
  const base = general.live > 0n && bucketBacking(general) === 0n ? startNewEpoch(general) : general
  const next = addStake(base, sponsor, amount, false)
  return {
    ...next,
    ledger: {
      ...next.ledger,
      funded: next.ledger.funded + amount,
      available: next.ledger.available + amount,
    },
  }
}

export function fundBucket(
  state: EarmarkFundState,
  donor: string,
  earmark: BucketKey,
  amount: bigint,
): EarmarkFundState {
  requireRule(state.status === 'active', 'Only an active fund can receive funding.')
  requireRule(amount > 0n && amount <= MAX_INT64, 'Funding amount must be positive.')
  const agg = aggregateLedger(state)
  requireRule(amount <= MAX_INT64 - agg.funded, 'Funding exceeds ledger limit.')

  let next: EarmarkFundState
  if (earmark === '') {
    next = { ...state, general: recordContribution(state.general, donor, amount) }
  } else {
    const policy = requirePolicy(state, earmark)
    requireRule(!policy.retired, 'Cannot earmark money for a retired team.', 'lane_retired')
    requireRule(
      policy.pendingCapsETA === 0,
      'this team has a queued limit change; deposit after it is applied or canceled',
      'exit_window',
    )
    next = {
      ...state,
      policies: {
        ...state.policies,
        [earmark]: { ...policy, earmark: recordContribution(policy.earmark, donor, amount) },
      },
    }
  }
  assertEarmarkConserved(next)
  return next
}

/** Pure budget/v4 EvaluateSpend implementation. */
export function evaluateEarmarkSpend(params: {
  earmarkAvailable: bigint
  generalAvailable: bigint
  elsewhereEarmarked: bigint
  reserveFloor: bigint
  canBreachFloor: boolean
  itemCap: bigint
  periodCap: bigint
  periodUsed: bigint
  amount: bigint
  frozen?: boolean
  retired?: boolean
  exitWindow?: boolean
}): EarmarkSpendCheck {
  const {
    earmarkAvailable,
    generalAvailable,
    elsewhereEarmarked,
    reserveFloor,
    canBreachFloor,
    itemCap,
    periodCap,
    periodUsed,
    amount,
    frozen,
    retired,
    exitWindow,
  } = params

  const earmarkRoom = earmarkAvailable
  const generalRoom = canBreachFloor
    ? generalAvailable
    : generalAvailable > reserveFloor
      ? generalAvailable - reserveFloor
      : 0n
  const poolRoom = earmarkRoom + generalRoom
  const available = earmarkAvailable + generalAvailable
  const itemRoom = itemCap
  const periodRoom = periodCap > periodUsed ? periodCap - periodUsed : 0n

  if (retired || frozen || exitWindow) {
    const constraint: EarmarkSpendConstraint = retired
      ? 'lane_retired'
      : frozen
        ? 'lane_frozen'
        : 'exit_window'
    return {
      allowed: false,
      amount,
      available,
      earmarkRoom,
      generalRoom,
      elsewhereEarmarked,
      poolRoom,
      itemRoom,
      periodRoom,
      maxAllowed: 0n,
      shortfall: amount,
      bindingConstraint: constraint,
    }
  }

  let maxAllowed = itemRoom
  if (periodRoom < maxAllowed) maxAllowed = periodRoom
  if (poolRoom < maxAllowed) maxAllowed = poolRoom

  let bindingConstraint: EarmarkSpendConstraint | null = null
  if (amount > maxAllowed) {
    if (maxAllowed === itemRoom) {
      bindingConstraint = 'item_cap'
    } else if (maxAllowed === periodRoom) {
      bindingConstraint = 'period_cap'
    } else if (amount <= available) {
      bindingConstraint = 'reserve_floor'
    } else if (amount - available <= elsewhereEarmarked) {
      bindingConstraint = 'earmarked_elsewhere'
    } else {
      bindingConstraint = 'shared_balance'
    }
  }

  return {
    allowed: amount > 0n && bindingConstraint === null,
    amount,
    available,
    earmarkRoom,
    generalRoom,
    elsewhereEarmarked,
    poolRoom,
    itemRoom,
    periodRoom,
    maxAllowed,
    shortfall: amount > maxAllowed ? amount - maxAllowed : 0n,
    bindingConstraint,
  }
}

export function checkLaneSpend(
  state: EarmarkFundState,
  lane: EarmarkLaneId,
  amount: bigint,
): EarmarkSpendCheck {
  const policy = requirePolicy(state, lane)
  requireRule(state.status === 'active', 'program is not accepting reservations')
  const period = currentPeriod(state)
  const periodUsed = state.usage[lane]?.[period] ?? 0n
  const elsewhereEarmarked = activePolicies(state)
    .filter((entry) => entry.lane !== lane)
    .reduce((sum, entry) => sum + entry.earmark.ledger.available, 0n)

  const exitWindow = state.status === 'active' && policy.pendingCapsETA > 0

  return evaluateEarmarkSpend({
    earmarkAvailable: policy.earmark.ledger.available,
    generalAvailable: state.general.ledger.available,
    elsewhereEarmarked,
    reserveFloor: state.reserveFloor,
    canBreachFloor: policy.canBreachFloor,
    itemCap: policy.itemCap,
    periodCap: policy.periodCap,
    periodUsed,
    amount,
    frozen: policy.frozen,
    retired: policy.retired,
    exitWindow,
  })
}

const CONSTRAINT_ERRORS: Record<EarmarkSpendConstraint, string> = {
  item_cap: 'Exceeds the limit per request.',
  period_cap: 'Exceeds this team’s budget per period.',
  reserve_floor: 'Emergency reserve is protected for ordinary teams.',
  earmarked_elsewhere: 'The fund holds the money, but it is earmarked for another team.',
  shared_balance: 'Not enough funds left in the shared fund.',
  lane_frozen: 'This team is frozen and cannot take new requests right now.',
  lane_retired: 'This team is retired and no longer accepts new requests.',
  exit_window: 'lane is in its exit window',
}

function updateUsage(
  usage: EarmarkFundState['usage'],
  lane: EarmarkLaneId,
  period: number,
  delta: bigint,
): EarmarkFundState['usage'] {
  const laneUsage = usage[lane] ?? {}
  const prev = laneUsage[period] ?? 0n
  return {
    ...usage,
    [lane]: { ...laneUsage, [period]: prev + delta },
  }
}

/** Anti-splitting exposure for escalation/v5: sum of earlier requests for the same recipient in the current period, excluding rejected and canceled (expiries stay counted). */
export function getEscalationExposure(
  state: EarmarkFundState,
  recipient: string,
  period = currentPeriod(state),
): bigint {
  return state.items
    .filter(
      (item) =>
        item.lane === 'escalation' &&
        item.period === period &&
        item.recipient === recipient &&
        item.status !== 'rejected' &&
        item.status !== 'canceled',
    )
    .reduce((sum, item) => sum + item.requested, 0n)
}

export function escalationTierForExposure(config: EscalationConfig, exposure: bigint): EscalationTier {
  if (exposure <= config.pettyLimit) return 1
  if (exposure <= config.standardLimit) return 2
  return 3
}

function reserveInternal(
  state: EarmarkFundState,
  params: {
    lane: EarmarkLaneId
    recipient: string
    amount: bigint
    holdBlocks?: number
    challengeEnd?: number
    evidenceHash?: string
    memo?: string
    tier?: EscalationTier
    exposure?: bigint
  },
): { state: EarmarkFundState; item: EarmarkItem } {
  const { lane, recipient, amount, holdBlocks = 20, challengeEnd, evidenceHash, memo = '', tier, exposure } = params
  requireRule(state.status === 'active', 'This fund is closed to new requests.')
  const policy = requirePolicy(state, lane)
  requireRule(!policy.retired, CONSTRAINT_ERRORS.lane_retired, 'lane_retired')
  requireRule(!policy.frozen, CONSTRAINT_ERRORS.lane_frozen, 'lane_frozen')
  if (policy.pendingCapsETA > 0) {
    if (state.height < policy.pendingCapsETA) {
      throw new EarmarkRuleError(CONSTRAINT_ERRORS.exit_window, 'exit_window')
    }
    throw new EarmarkRuleError('lane has a ready limit change; execute or cancel it first', 'exit_window')
  }
  requireRule(amount > 0n && amount <= MAX_INT64, 'Amount must be positive.')

  const check = checkLaneSpend(state, lane, amount)
  if (!check.allowed && check.bindingConstraint) {
    throw new EarmarkRuleError(CONSTRAINT_ERRORS[check.bindingConstraint], check.bindingConstraint)
  }

  // Earmarked money is always spent first (§3.3).
  const earmarkAvail = policy.earmark.ledger.available
  const fromEarmark = amount < earmarkAvail ? amount : earmarkAvail
  const fromGeneral = amount - fromEarmark

  const period = currentPeriod(state)
  const id = state.nextId[lane] ?? 1
  const item: EarmarkItem = {
    id,
    lane,
    recipient,
    requested: amount,
    amount,
    fromEarmark,
    fromGeneral,
    status: 'reserved',
    period,
    deadline: state.height + holdBlocks,
    challengeEnd,
    evidenceHash,
    memo,
    note: '',
    paid: false,
    tier,
    exposure,
    votes: {},
  }

  const nextEarmark: EarmarkBucket = {
    ...policy.earmark,
    ledger: {
      ...policy.earmark.ledger,
      available: policy.earmark.ledger.available - fromEarmark,
      reserved: policy.earmark.ledger.reserved + fromEarmark,
    },
  }
  const nextGeneral: EarmarkBucket = {
    ...state.general,
    ledger: {
      ...state.general.ledger,
      available: state.general.ledger.available - fromGeneral,
      reserved: state.general.ledger.reserved + fromGeneral,
    },
  }

  const next: EarmarkFundState = {
    ...state,
    general: nextGeneral,
    policies: {
      ...state.policies,
      [lane]: { ...policy, earmark: nextEarmark },
    },
    usage: updateUsage(state.usage, lane, period, amount),
    nextId: { ...state.nextId, [lane]: id + 1 },
    items: [...state.items, item],
  }
  assertEarmarkConserved(next)
  return { state: next, item }
}

export function reserveItem(
  state: EarmarkFundState,
  lane: EarmarkLaneId,
  recipient: string,
  amount: bigint,
  options?: { holdBlocks?: number; memo?: string },
): { state: EarmarkFundState; item: EarmarkItem } {
  if (lane === 'escalation') {
    return submitEscalation(state, recipient, amount, options)
  }
  return reserveInternal(state, {
    lane,
    recipient,
    amount,
    holdBlocks: options?.holdBlocks,
    memo: options?.memo,
  })
}

export function submitEscalation(
  state: EarmarkFundState,
  recipient: string,
  amount: bigint,
  options?: { holdBlocks?: number; memo?: string },
): { state: EarmarkFundState; item: EarmarkItem } {
  const config = state.policies.escalation.escalation
  requireRule(config, 'Escalation policy is not configured.')
  const prior = getEscalationExposure(state, recipient)
  const exposure = prior + amount
  const tier = escalationTierForExposure(config, exposure)

  if (tier === 1) {
    requireRule(recipient !== config.pettyApprover, 'Petty approver cannot be the recipient.')
  } else {
    requireRule(recipient !== config.financeOfficer, 'Finance approver cannot be the recipient.')
  }
  if (tier === 3) {
    const eligibleReviewers = config.reviewers.filter((rev) => rev !== recipient)
    requireRule(eligibleReviewers.length >= config.quorum, 'Not enough independent reviewers for tier 3.')
  }

  return reserveInternal(state, {
    lane: 'escalation',
    recipient,
    amount,
    holdBlocks: options?.holdBlocks,
    memo: options?.memo,
    tier,
    exposure,
  })
}

function findItem(state: EarmarkFundState, lane: EarmarkLaneId, id: number): EarmarkItem {
  const item = state.items.find((entry) => entry.lane === lane && entry.id === id)
  requireRule(item, `Request ${lane}#${id} does not exist.`)
  return item
}

function replaceItem(items: EarmarkItem[], next: EarmarkItem): EarmarkItem[] {
  return items.map((entry) => (entry.lane === next.lane && entry.id === next.id ? next : entry))
}

/**
 * Releases reserved funds back to their buckets (release 5 Addendum).
 * Because early exits are blocked while Reserved > 0, earmark money lapses into
 * general only defensively when live === 0, recording a 1:1 sponsor contribution.
 */
function releaseReservedParts(
  earmarkBucket: EarmarkBucket,
  generalBucket: EarmarkBucket,
  sponsor: string,
  releaseEarmark: bigint,
  releaseGeneral: bigint,
): { earmarkBucket: EarmarkBucket; generalBucket: EarmarkBucket } {
  let nextEarmark = earmarkBucket
  let nextGeneral = generalBucket

  if (releaseEarmark > 0n) {
    if (nextEarmark.live === 0n) {
      // Defensive lapse: no live earmark contributions remain, so move funds to general 1:1 to sponsor.
      nextEarmark = {
        ...nextEarmark,
        ledger: {
          ...nextEarmark.ledger,
          reserved: nextEarmark.ledger.reserved - releaseEarmark,
          funded: nextEarmark.ledger.funded - releaseEarmark,
        },
        lapsed: nextEarmark.lapsed + releaseEarmark,
      }
      nextGeneral = absorbLapse(nextGeneral, sponsor, releaseEarmark)
    } else {
      nextEarmark = {
        ...nextEarmark,
        ledger: {
          ...nextEarmark.ledger,
          reserved: nextEarmark.ledger.reserved - releaseEarmark,
          available: nextEarmark.ledger.available + releaseEarmark,
        },
      }
    }
  }

  if (releaseGeneral > 0n) {
    nextGeneral = {
      ...nextGeneral,
      ledger: {
        ...nextGeneral.ledger,
        reserved: nextGeneral.ledger.reserved - releaseGeneral,
        available: nextGeneral.ledger.available + releaseGeneral,
      },
    }
  }

  return { earmarkBucket: nextEarmark, generalBucket: nextGeneral }
}

/** Approves a reserved item in full or partially (§3.4). Earmark portion is consumed first. */
export function approvePartial(
  state: EarmarkFundState,
  lane: EarmarkLaneId,
  id: number,
  approvedAmount: bigint,
  note = '',
): EarmarkFundState {
  const policy = requirePolicy(state, lane)
  requireRule(!policy.frozen, CONSTRAINT_ERRORS.lane_frozen, 'lane_frozen')
  const item = findItem(state, lane, id)
  requireRule(item.status === 'reserved', 'This request is already resolved.')
  requireRule(state.height < item.deadline, 'This request passed its deadline.')
  requireRule(approvedAmount > 0n && approvedAmount <= item.amount, 'Approved amount must be between 1 and the requested amount.')
  if (approvedAmount < item.amount) {
    requireRule(note.trim().length > 0, 'A note is required for a partial approval.')
  }

  const approvedEarmark = approvedAmount < item.fromEarmark ? approvedAmount : item.fromEarmark
  const approvedGeneral = approvedAmount - approvedEarmark
  const releasedEarmark = item.fromEarmark - approvedEarmark
  const releasedGeneral = item.fromGeneral - approvedGeneral
  const releasedTotal = item.amount - approvedAmount

  let earmarkBucket: EarmarkBucket = {
    ...policy.earmark,
    ledger: {
      ...policy.earmark.ledger,
      reserved: policy.earmark.ledger.reserved - approvedEarmark,
      claimable: policy.earmark.ledger.claimable + approvedEarmark,
    },
  }
  let generalBucket: EarmarkBucket = {
    ...state.general,
    ledger: {
      ...state.general.ledger,
      reserved: state.general.ledger.reserved - approvedGeneral,
      claimable: state.general.ledger.claimable + approvedGeneral,
    },
  }

  const released = releaseReservedParts(earmarkBucket, generalBucket, state.sponsor, releasedEarmark, releasedGeneral)
  earmarkBucket = released.earmarkBucket
  generalBucket = released.generalBucket

  const updatedItem: EarmarkItem = {
    ...item,
    status: 'approved',
    amount: approvedAmount,
    fromEarmark: approvedEarmark,
    fromGeneral: approvedGeneral,
    note,
  }

  const next: EarmarkFundState = {
    ...state,
    general: generalBucket,
    policies: {
      ...state.policies,
      [lane]: { ...policy, earmark: earmarkBucket },
    },
    usage: releasedTotal > 0n ? updateUsage(state.usage, lane, item.period, -releasedTotal) : state.usage,
    items: replaceItem(state.items, updatedItem),
    unpaidClaims: state.unpaidClaims + approvedAmount,
  }
  assertEarmarkConserved(next)
  return next
}

export function approveFull(state: EarmarkFundState, lane: EarmarkLaneId, id: number): EarmarkFundState {
  const item = findItem(state, lane, id)
  return approvePartial(state, lane, id, item.amount, '')
}

export function releaseItem(
  state: EarmarkFundState,
  lane: EarmarkLaneId,
  id: number,
  reason: 'rejected' | 'canceled' | 'expired',
): EarmarkFundState {
  const policy = requirePolicy(state, lane)
  const item = findItem(state, lane, id)
  requireRule(item.status === 'reserved', 'This request is already resolved.')
  if (reason === 'expired') {
    requireRule(state.height >= item.deadline, 'This request has not reached its deadline.')
  } else {
    requireRule(state.height < item.deadline, 'This request passed its deadline.')
  }

  const { earmarkBucket, generalBucket } = releaseReservedParts(
    policy.earmark,
    state.general,
    state.sponsor,
    item.fromEarmark,
    item.fromGeneral,
  )

  const next: EarmarkFundState = {
    ...state,
    general: generalBucket,
    policies: {
      ...state.policies,
      [lane]: { ...policy, earmark: earmarkBucket },
    },
    usage: updateUsage(state.usage, lane, item.period, -item.amount),
    items: replaceItem(state.items, { ...item, status: reason }),
  }
  assertEarmarkConserved(next)
  return next
}

/** Escalation matrix voting (§4.3). Tier 1: petty approver; Tier 2: finance; Tier 3: finance + reviewer quorum. */
export function reviewEscalation(
  state: EarmarkFundState,
  actor: string,
  id: number,
  approve: boolean,
  partial?: { amount: bigint; note: string },
): EarmarkFundState {
  const policy = state.policies.escalation
  const config = policy.escalation
  requireRule(config, 'Escalation policy is not configured.')
  const item = findItem(state, 'escalation', id)
  requireRule(item.status === 'reserved', 'This request is already resolved.')
  requireRule(actor !== item.recipient, 'Self-approval blocked. A payee cannot approve their own request.')

  const tier = item.tier ?? 1
  if (tier === 1) {
    requireRule(actor === config.pettyApprover, 'Only the petty approver decides tier 1 requests.')
    if (!approve) return releaseItem(state, 'escalation', id, 'rejected')
    return partial
      ? approvePartial(state, 'escalation', id, partial.amount, partial.note)
      : approveFull(state, 'escalation', id)
  }

  if (tier === 2) {
    requireRule(actor === config.financeOfficer, 'Only the finance approver decides tier 2 requests.')
    const recorded: EarmarkItem = { ...item, financeVote: approve ? 'approved' : 'rejected' }
    const withVote = { ...state, items: replaceItem(state.items, recorded) }
    if (!approve) return releaseItem(withVote, 'escalation', id, 'rejected')
    return partial
      ? approvePartial(withVote, 'escalation', id, partial.amount, partial.note)
      : approveFull(withVote, 'escalation', id)
  }

  // Tier 3: finance approver AND reviewer quorum.
  let updated = { ...item, votes: { ...item.votes } }
  if (actor === config.financeOfficer) {
    requireRule(!updated.financeVote, 'Finance has already voted on this request.')
    updated.financeVote = approve ? 'approved' : 'rejected'
    if (approve && partial) {
      updated.pendingPartialAmount = partial.amount
      updated.pendingPartialNote = partial.note
    }
    const withVote = { ...state, items: replaceItem(state.items, updated) }
    if (!approve) return releaseItem(withVote, 'escalation', id, 'rejected')
    const approvals = Object.values(updated.votes).filter((v) => v === 'approved').length
    if (approvals >= config.quorum) {
      return updated.pendingPartialAmount !== undefined
        ? approvePartial(withVote, 'escalation', id, updated.pendingPartialAmount, updated.pendingPartialNote ?? '')
        : approveFull(withVote, 'escalation', id)
    }
    return withVote
  }

  requireRule(config.reviewers.includes(actor), 'Only the finance approver or an assigned reviewer can vote on tier 3 requests.')
  requireRule(!updated.votes[actor], 'This reviewer has already voted.')
  updated.votes[actor] = approve ? 'approved' : 'rejected'

  const withVote = { ...state, items: replaceItem(state.items, updated) }
  const eligible = config.reviewers.filter((rev) => rev !== item.recipient)
  const approvals = eligible.filter((rev) => updated.votes[rev] === 'approved').length
  const rejections = eligible.filter((rev) => updated.votes[rev] === 'rejected').length

  if (rejections >= config.quorum) {
    return releaseItem(withVote, 'escalation', id, 'rejected')
  }
  if (approvals >= config.quorum && updated.financeVote === 'approved') {
    return updated.pendingPartialAmount !== undefined
      ? approvePartial(withVote, 'escalation', id, updated.pendingPartialAmount, updated.pendingPartialNote ?? '')
      : approveFull(withVote, 'escalation', id)
  }
  return withVote
}

/** An approved claim can ALWAYS be withdrawn by its recipient, even while frozen or retired (§3.6). */
export function withdrawClaim(
  state: EarmarkFundState,
  actor: string,
  lane: EarmarkLaneId,
  id: number,
): EarmarkFundState {
  const item = findItem(state, lane, id)
  requireRule(item.status === 'approved' && !item.paid, 'This request has no unpaid payout.')
  requireRule(actor === item.recipient, 'Only the payee can collect this payout.')

  const policy = requirePolicy(state, lane)
  const nextEarmark: EarmarkBucket = {
    ...policy.earmark,
    ledger: {
      ...policy.earmark.ledger,
      claimable: policy.earmark.ledger.claimable - item.fromEarmark,
      paid: policy.earmark.ledger.paid + item.fromEarmark,
    },
  }
  const nextGeneral: EarmarkBucket = {
    ...state.general,
    ledger: {
      ...state.general.ledger,
      claimable: state.general.ledger.claimable - item.fromGeneral,
      paid: state.general.ledger.paid + item.fromGeneral,
    },
  }

  const next: EarmarkFundState = {
    ...state,
    general: nextGeneral,
    policies: {
      ...state.policies,
      [lane]: { ...policy, earmark: nextEarmark },
    },
    items: replaceItem(state.items, { ...item, paid: true }),
    unpaidClaims: state.unpaidClaims - item.amount,
  }
  assertEarmarkConserved(next)
  return next
}

/** Adds a dynamic optimistic team (e.g. bounded AI agent lane) to an active fund. */
export function addOptimisticLane(
  state: EarmarkFundState,
  actor: string,
  options: {
    lane: 'agent'
    title: string
    itemLabel?: string
    periodCap: bigint
    itemCap: bigint
    challengeBlocks: number
    proposer: string
    guardians: string[]
    canBreachFloor?: boolean
  },
): EarmarkFundState {
  requireRule(actor === state.sponsor, 'Only the treasurer can add a team.')
  requireRule(state.status === 'active', 'Fund must be active to add a team.')
  requireRule(!state.policies[options.lane], `Team "${options.lane}" already exists.`)
  requireRule(options.itemCap > 0n && options.itemCap <= options.periodCap, 'Policy caps require 0 < item cap <= period cap.')
  requireRule(Number.isInteger(options.challengeBlocks) && options.challengeBlocks > 0, 'Challenge window must be positive.')
  requireRule(options.guardians.length > 0, 'At least one guardian is required.')

  const policy: EarmarkPolicy = {
    lane: options.lane,
    title: options.title,
    itemLabel: options.itemLabel ?? 'Proposal',
    itemCap: options.itemCap,
    periodCap: options.periodCap,
    canBreachFloor: options.canBreachFloor ?? false,
    frozen: false,
    pendingUnfreezeETA: 0,
    retired: false,
    pendingPeriodCap: 0n,
    pendingItemCap: 0n,
    pendingCapsETA: 0,
    earmark: createBucket(options.lane),
    optimistic: {
      proposer: options.proposer,
      guardians: [...options.guardians],
      challengeBlocks: options.challengeBlocks,
    },
  }

  const next: EarmarkFundState = {
    ...state,
    policies: {
      ...state.policies,
      [options.lane]: policy,
    },
    usage: {
      ...state.usage,
      [options.lane]: {},
    },
    nextId: {
      ...state.nextId,
      [options.lane]: 1,
    },
  }
  assertEarmarkConserved(next)
  return next
}

/** Proposes a bounded optimistic payout (reserves funds for the challenge window plus settlement buffer). */
export function proposeOptimistic(
  state: EarmarkFundState,
  actor: string,
  lane: EarmarkLaneId,
  recipient: string,
  amount: bigint,
  options?: { holdBlocks?: number; memo?: string; evidenceHash?: string },
): { state: EarmarkFundState; item: EarmarkItem } {
  const policy = requirePolicy(state, lane)
  const config = policy.optimistic
  requireRule(config, 'Optimistic policy is not configured for this team.')
  requireRule(actor === config.proposer, 'Only the assigned proposer can submit proposals on this team.')
  requireRule(recipient !== actor, 'proposer cannot be the recipient')
  const holdBlocks = options?.holdBlocks ?? config.challengeBlocks + 2
  requireRule(
    Number.isInteger(holdBlocks) && holdBlocks >= config.challengeBlocks + 2,
    'hold must leave at least 2 blocks after the challenge window',
  )

  return reserveInternal(state, {
    lane,
    recipient,
    amount,
    holdBlocks,
    challengeEnd: state.height + config.challengeBlocks,
    evidenceHash: options?.evidenceHash,
    memo: options?.memo,
  })
}

/** Guardian veto during the challenge window: cancels the hold and returns funds to the bucket. */
export function vetoOptimistic(
  state: EarmarkFundState,
  actor: string,
  lane: EarmarkLaneId,
  id: number,
  reason: string,
): EarmarkFundState {
  const policy = requirePolicy(state, lane)
  const config = policy.optimistic
  requireRule(config, 'Optimistic policy is not configured for this team.')
  requireRule(config.guardians.includes(actor), 'Only an assigned guardian can veto proposals.')
  requireRule(reason.trim().length > 0, 'A reason is required to veto a proposal.')

  const item = findItem(state, lane, id)
  requireRule(item.status === 'reserved', 'This proposal is already resolved.')
  const windowEnd = item.challengeEnd ?? item.deadline
  requireRule(state.height < windowEnd, 'The challenge window has already ended.')

  const { earmarkBucket, generalBucket } = releaseReservedParts(
    policy.earmark,
    state.general,
    state.sponsor,
    item.fromEarmark,
    item.fromGeneral,
  )

  const next: EarmarkFundState = {
    ...state,
    general: generalBucket,
    policies: {
      ...state.policies,
      [lane]: { ...policy, earmark: earmarkBucket },
    },
    usage: updateUsage(state.usage, lane, item.period, -item.amount),
    items: replaceItem(state.items, { ...item, status: 'rejected', note: reason, vetoedBy: actor }),
  }
  assertEarmarkConserved(next)
  return next
}

/** Permissionless keeper settlement once the challenge window ends with no veto. */
export function settleOptimistic(
  state: EarmarkFundState,
  actor: string,
  lane: EarmarkLaneId,
  id: number,
): EarmarkFundState {
  const policy = requirePolicy(state, lane)
  const config = policy.optimistic
  requireRule(config, 'Optimistic policy is not configured for this team.')
  requireRule(!policy.frozen, CONSTRAINT_ERRORS.lane_frozen, 'lane_frozen')

  const item = findItem(state, lane, id)
  requireRule(item.status === 'reserved', 'This proposal is already resolved.')
  const windowEnd = item.challengeEnd ?? item.deadline
  requireRule(state.height >= windowEnd, 'Wait until the challenge window ends.')
  requireRule(state.height < item.deadline, 'reservation deadline reached')

  const nextEarmark: EarmarkBucket = {
    ...policy.earmark,
    ledger: {
      ...policy.earmark.ledger,
      reserved: policy.earmark.ledger.reserved - item.fromEarmark,
      claimable: policy.earmark.ledger.claimable + item.fromEarmark,
    },
  }
  const nextGeneral: EarmarkBucket = {
    ...state.general,
    ledger: {
      ...state.general.ledger,
      reserved: state.general.ledger.reserved - item.fromGeneral,
      claimable: state.general.ledger.claimable + item.fromGeneral,
    },
  }

  const next: EarmarkFundState = {
    ...state,
    general: nextGeneral,
    policies: {
      ...state.policies,
      [lane]: { ...policy, earmark: nextEarmark },
    },
    items: replaceItem(state.items, { ...item, status: 'approved', settledBy: actor }),
    unpaidClaims: state.unpaidClaims + item.amount,
  }
  assertEarmarkConserved(next)
  return next
}

/** Instant circuit breaker (§3.6). */
export function freezeLane(state: EarmarkFundState, actor: string, lane: EarmarkLaneId): EarmarkFundState {
  requireRule(actor === state.sponsor, 'Only the treasurer can freeze a team.')
  requireRule(state.status === 'active' || state.status === 'issuance_closed', 'Fund is already closed.')
  const policy = requirePolicy(state, lane)
  const next: EarmarkFundState = {
    ...state,
    policies: {
      ...state.policies,
      [lane]: { ...policy, frozen: true, pendingUnfreezeETA: 0 },
    },
  }
  assertEarmarkConserved(next)
  return next
}

/** Unfreezing goes through the timelock when govDelay > 0 (§3.6). */
export function queueUnfreezeLane(
  state: EarmarkFundState,
  actor: string,
  lane: EarmarkLaneId,
): { state: EarmarkFundState; eta: number } {
  requireRule(actor === state.sponsor, 'Only the treasurer can queue an unfreeze.')
  requireRule(state.status === 'active' || state.status === 'issuance_closed', 'Fund is already closed.')
  const policy = requirePolicy(state, lane)
  requireRule(policy.frozen, 'This team is not frozen.')
  if (state.govDelay === 0) {
    const next: EarmarkFundState = {
      ...state,
      policies: {
        ...state.policies,
        [lane]: { ...policy, frozen: false, pendingUnfreezeETA: 0 },
      },
    }
    assertEarmarkConserved(next)
    return { state: next, eta: state.height }
  }
  const eta = state.height + state.govDelay
  const next: EarmarkFundState = {
    ...state,
    policies: {
      ...state.policies,
      [lane]: { ...policy, pendingUnfreezeETA: eta },
    },
  }
  assertEarmarkConserved(next)
  return { state: next, eta }
}

export function executeUnfreezeLane(state: EarmarkFundState, lane: EarmarkLaneId): EarmarkFundState {
  requireRule(state.status === 'active' || state.status === 'issuance_closed', 'Fund is already closed.')
  const policy = requirePolicy(state, lane)
  requireRule(policy.frozen && policy.pendingUnfreezeETA > 0, 'No unfreeze is queued for this team.')
  requireRule(state.height >= policy.pendingUnfreezeETA, 'Wait until the unfreeze timelock finishes.')
  const next: EarmarkFundState = {
    ...state,
    policies: {
      ...state.policies,
      [lane]: { ...policy, frozen: false, pendingUnfreezeETA: 0 },
    },
  }
  assertEarmarkConserved(next)
  return next
}

export function retireLane(state: EarmarkFundState, actor: string, lane: EarmarkLaneId): EarmarkFundState {
  requireRule(actor === state.sponsor, 'Only the treasurer can retire a team.')
  requireRule(state.status === 'active' || state.status === 'issuance_closed', 'Fund is already closed.')
  const policy = requirePolicy(state, lane)
  const next: EarmarkFundState = {
    ...state,
    policies: {
      ...state.policies,
      [lane]: { ...policy, retired: true, pendingPeriodCap: 0n, pendingItemCap: 0n, pendingCapsETA: 0 },
    },
  }
  assertEarmarkConserved(next)
  return next
}

export function queueCapsChange(
  state: EarmarkFundState,
  actor: string,
  lane: EarmarkLaneId,
  periodCap: bigint,
  itemCap: bigint,
): { state: EarmarkFundState; eta: number } {
  requireRule(actor === state.sponsor, 'Only the treasurer can change team caps.')
  requireRule(state.status === 'active', 'Fund must be active.')
  const policy = requirePolicy(state, lane)
  requireRule(!policy.retired, CONSTRAINT_ERRORS.lane_retired, 'lane_retired')
  requireRule(
    policy.earmark.ledger.reserved === 0n,
    "open holds on this team's earmark must finish before a cap change",
  )
  requireRule(itemCap > 0n && itemCap <= periodCap, 'Policy caps require 0 < item cap <= period cap.')
  const eta = state.height + state.govDelay
  const next: EarmarkFundState = {
    ...state,
    policies: {
      ...state.policies,
      [lane]: state.govDelay === 0
        ? { ...policy, periodCap, itemCap, pendingPeriodCap: 0n, pendingItemCap: 0n, pendingCapsETA: 0 }
        : { ...policy, pendingPeriodCap: periodCap, pendingItemCap: itemCap, pendingCapsETA: eta },
    },
  }
  assertEarmarkConserved(next)
  return { state: next, eta }
}

export function executeCapsChange(state: EarmarkFundState, lane: EarmarkLaneId): EarmarkFundState {
  requireRule(state.status === 'active', 'Fund must be active.')
  const policy = requirePolicy(state, lane)
  requireRule(!policy.retired, CONSTRAINT_ERRORS.lane_retired, 'lane_retired')
  requireRule(policy.pendingCapsETA > 0, 'No cap change is queued for this team.')
  requireRule(state.height >= policy.pendingCapsETA, 'Wait until the cap change timelock finishes.')
  const next: EarmarkFundState = {
    ...state,
    policies: {
      ...state.policies,
      [lane]: {
        ...policy,
        periodCap: policy.pendingPeriodCap,
        itemCap: policy.pendingItemCap,
        pendingPeriodCap: 0n,
        pendingItemCap: 0n,
        pendingCapsETA: 0,
      },
    },
  }
  assertEarmarkConserved(next)
  return next
}

export function cancelCapsChange(
  state: EarmarkFundState,
  actor: string,
  lane: EarmarkLaneId,
): EarmarkFundState {
  requireRule(actor === state.sponsor, 'Only the treasurer can cancel a queued limit change.')
  requireRule(state.status === 'active', 'Fund must be active.')
  const policy = requirePolicy(state, lane)
  requireRule(policy.pendingCapsETA > 0, 'No cap change is queued for this team.')
  const next: EarmarkFundState = {
    ...state,
    policies: {
      ...state.policies,
      [lane]: {
        ...policy,
        pendingPeriodCap: 0n,
        pendingItemCap: 0n,
        pendingCapsETA: 0,
      },
    },
  }
  assertEarmarkConserved(next)
  return next
}

export function advanceBlocks(state: EarmarkFundState, blocks: number): EarmarkFundState {
  requireRule(Number.isInteger(blocks) && blocks > 0, 'Blocks must be a positive integer.')
  const next = { ...state, height: state.height + blocks }
  assertEarmarkConserved(next)
  return next
}

export function closeIssuance(state: EarmarkFundState, actor: string): EarmarkFundState {
  requireRule(actor === state.sponsor, 'Only the treasurer can stop new requests.')
  requireRule(state.status === 'active', 'New requests are already stopped.')
  const clearedPolicies: EarmarkFundState['policies'] = {
    maintenance: { ...state.policies.maintenance, pendingUnfreezeETA: 0, pendingCapsETA: 0, pendingItemCap: 0n, pendingPeriodCap: 0n },
    reimbursements: { ...state.policies.reimbursements, pendingUnfreezeETA: 0, pendingCapsETA: 0, pendingItemCap: 0n, pendingPeriodCap: 0n },
    escalation: { ...state.policies.escalation, pendingUnfreezeETA: 0, pendingCapsETA: 0, pendingItemCap: 0n, pendingPeriodCap: 0n },
    ...(state.policies.agent
      ? { agent: { ...state.policies.agent, pendingUnfreezeETA: 0, pendingCapsETA: 0, pendingItemCap: 0n, pendingPeriodCap: 0n } }
      : {}),
  }
  const next: EarmarkFundState = { ...state, status: 'issuance_closed', policies: clearedPolicies }
  assertEarmarkConserved(next)
  return next
}

/**
 * FinalizeClose (§3.8 & release 5 Addendum):
 * Defensively lapses any donorless earmark balance into general (1:1 sponsor contribution),
 * grants the sponsor a synthetic general stake only if general still has Available > 0 with live == 0,
 * then snapshots every bucket's refundPool = Available and refundLive = live while moving Available -> Claimable.
 */
export function finalizeClose(state: EarmarkFundState): EarmarkFundState {
  requireRule(state.status === 'issuance_closed', 'Stop new requests before closing the fund.')
  const agg = aggregateLedger(state)
  requireRule(agg.reserved === 0n, 'Resolve all pending requests before closing the fund.')

  let general: EarmarkBucket = { ...state.general, ledger: { ...state.general.ledger } }
  const nextPolicies: EarmarkFundState['policies'] = { ...state.policies }

  // First defensively lapse any donorless earmark pools into general (1:1 sponsor contribution).
  for (const policy of activePolicies(state)) {
    const lane = policy.lane
    let bucket: EarmarkBucket = { ...policy.earmark, ledger: { ...policy.earmark.ledger } }
    if (bucket.ledger.available > 0n && bucket.live === 0n) {
      const lapseAmt = bucket.ledger.available
      bucket = {
        ...bucket,
        ledger: {
          ...bucket.ledger,
          available: 0n,
          funded: bucket.ledger.funded - lapseAmt,
        },
        lapsed: bucket.lapsed + lapseAmt,
      }
      general = absorbLapse(general, state.sponsor, lapseAmt)
    }
    const pool = bucket.ledger.available
    bucket = {
      ...bucket,
      refundPool: pool,
      refundLive: bucket.live,
      ledger: {
        ...bucket.ledger,
        available: 0n,
        claimable: bucket.ledger.claimable + pool,
      },
    }
    nextPolicies[lane] = { ...policy, earmark: bucket }
  }

  // If general still has Available > 0 and live == 0, record a synthetic sponsor stake.
  if (general.ledger.available > 0n && general.live === 0n) {
    const avail = general.ledger.available
    general = addStake(general, state.sponsor, avail, false)
  }
  const generalPool = general.ledger.available
  general = {
    ...general,
    refundPool: generalPool,
    refundLive: general.live,
    ledger: {
      ...general.ledger,
      available: 0n,
      claimable: general.ledger.claimable + generalPool,
    },
  }

  const next: EarmarkFundState = {
    ...state,
    status: 'closed',
    closedPeriod: currentPeriod(state),
    general,
    policies: nextPolicies,
  }
  assertEarmarkConserved(next)
  return next
}

function redeemReason(state: EarmarkFundState, earmark: BucketKey): RedeemReason | null {
  if (state.status === 'closed') return 'closed'
  if (earmark === '') return null
  const policy = requirePolicy(state, earmark)
  if (policy.retired) return 'retired'
  if (state.status === 'active' && policy.pendingCapsETA > 0) {
    return 'exit_window'
  }
  return null
}

/** Reports whether a bucket currently has a redeemable balance, matching treasury/v5 BucketView.Redeemable. */
export function isBucketRedeemable(state: EarmarkFundState, earmark: BucketKey): { redeemable: boolean; reason?: RedeemReason } {
  const bucket = earmark === '' ? state.general : requirePolicy(state, earmark).earmark
  if (bucket.live === 0n) return { redeemable: false }
  const reason = redeemReason(state, earmark)
  if (reason === null) return { redeemable: false }
  if (reason === 'closed') {
    return bucket.refundPool > 0n ? { redeemable: true, reason } : { redeemable: false }
  }
  if (bucket.ledger.reserved === 0n && bucket.ledger.available > 0n) {
    return { redeemable: true, reason }
  }
  return { redeemable: false }
}

/**
 * Contribution-weighted redemption (§3.9 & release 5 Addendum):
 * - Closed: pays floor(c * refundPool / refundLive), decrements both (last redeemer receives exact remainder),
 *   and removes the stake; refuses ("no funds left to redeem") when refundPool == 0.
 * - Pre-close (retired lane or exit window): refuses ("open holds must finish before an early exit") if
 *   ledger.reserved > 0; otherwise pays floor(c * available / live) from Available and removes the full stake
 *   (refusing "nothing to redeem right now" if amount == 0).
 */
export function redeem(
  state: EarmarkFundState,
  donor: string,
  earmark: BucketKey,
): { state: EarmarkFundState; amount: bigint; reason: RedeemReason } {
  const reason = redeemReason(state, earmark)
  requireRule(reason !== null, 'bucket is not redeemable')
  const bucket = earmark === '' ? state.general : requirePolicy(state, earmark).earmark
  const st = currentStake(bucket, donor)
  const c = st.contributed
  requireRule(c > 0n, 'no contribution to redeem')

  let amount: bigint
  let nextLedger = bucket.ledger
  let nextRefundPool = bucket.refundPool
  let nextRefundLive = bucket.refundLive

  if (reason === 'closed') {
    requireRule(bucket.refundPool > 0n, 'no funds left to redeem')
    amount = mulDiv(c, bucket.refundPool, bucket.refundLive)
    nextRefundPool = bucket.refundPool - amount
    nextRefundLive = bucket.refundLive - c
    if (amount > 0n) {
      nextLedger = {
        ...bucket.ledger,
        claimable: bucket.ledger.claimable - amount,
        paid: bucket.ledger.paid + amount,
      }
    }
  } else {
    requireRule(bucket.ledger.reserved === 0n, 'open holds must finish before an early exit')
    amount = mulDiv(c, bucket.ledger.available, bucket.live)
    requireRule(amount > 0n, 'nothing to redeem right now')
    nextLedger = {
      ...bucket.ledger,
      available: bucket.ledger.available - amount,
      paid: bucket.ledger.paid + amount,
    }
  }

  const nextStakes = { ...bucket.stakes }
  delete nextStakes[donor]
  const nextLiveDonors = bucket.liveDonors - 1

  const nextRedeemed = amount > 0n
    ? { ...bucket.redeemed, [donor]: (bucket.redeemed[donor] ?? 0n) + amount }
    : bucket.redeemed

  const nextBucket: EarmarkBucket = {
    ...bucket,
    ledger: nextLedger,
    stakes: nextStakes,
    live: bucket.live - c,
    liveDonors: nextLiveDonors,
    redeemed: nextRedeemed,
    refunded: bucket.refunded + amount,
    refundPool: nextRefundPool,
    refundLive: nextRefundLive,
  }

  const next: EarmarkFundState = earmark === ''
    ? { ...state, general: nextBucket }
    : {
        ...state,
        policies: {
          ...state.policies,
          [earmark]: { ...requirePolicy(state, earmark), earmark: nextBucket },
        },
      }
  assertEarmarkConserved(next)
  return { state: next, amount, reason }
}

/** Lists historical donors for a bucket in ascending donor order, ignoring stale-epoch live contributions (matching views.gno ListDonors). */
export function listBucketDonors(state: EarmarkFundState, earmark: BucketKey): BucketDonorEntry[] {
  const bucket = earmark === '' ? state.general : requirePolicy(state, earmark).earmark
  const names = Array.from(
    new Set([
      ...Object.keys(bucket.stakes),
      ...Object.keys(bucket.totalContributed),
      ...Object.keys(bucket.redeemed),
    ]),
  ).sort()
  return names.map((donor) => ({
    donor,
    contributed: currentStake(bucket, donor).contributed,
    redeemed: bucket.redeemed[donor] ?? 0n,
  }))
}

/**
 * Builds a donor receipt matching treasury/v5 GetDonor contribution-weighted semantics (§3.11 & release 5 Addendum):
 * - Ignores stale-epoch stakes (skipped when liveContributed and redeemed are both 0).
 * - ShareBps = floor(contributed * 10000 / live).
 * - Estimate reports what Redeem would pay right now (closed: pool formula; retired/exit_window with reserved == 0: pro-rata available; else 0).
 * - Redeemable is reason != null && (closed ? refundPool > 0 : estimate > 0).
 * - Preserves gave / bucketPayeeSpent / spentFromShare for single-donor playground walkthrough receipts.
 */
export function getDonorReceipt(state: EarmarkFundState, donor: string): EarmarkDonorReceipt {
  const buckets = allBuckets(state)
  const stakes: DonorStakeReceipt[] = []

  for (const bucket of buckets) {
    const st = currentStake(bucket, donor)
    const liveContributed = st.contributed
    const redeemedAmt = bucket.redeemed[donor] ?? 0n
    if (liveContributed === 0n && redeemedAmt === 0n) continue

    const gave = bucket.totalContributed[donor] ?? 0n
    const shareBps = liveContributed > 0n && bucket.live > 0n
      ? Number(mulDiv(liveContributed, 10_000n, bucket.live))
      : 0

    const reason = redeemReason(state, bucket.earmark)
    let estimate = 0n
    let redeemable = false
    if (liveContributed > 0n && reason !== null) {
      if (reason === 'closed') {
        if (bucket.refundLive > 0n) {
          estimate = mulDiv(liveContributed, bucket.refundPool, bucket.refundLive)
        }
        redeemable = bucket.refundPool > 0n
      } else if (bucket.ledger.reserved === 0n && bucket.live > 0n) {
        estimate = mulDiv(liveContributed, bucket.ledger.available, bucket.live)
        redeemable = estimate > 0n
      }
    }

    const bucketPayeeSpent = bucket.ledger.paid - bucket.refunded
    const totalGave = Object.values(bucket.totalContributed).reduce((sum, val) => sum + val, 0n)
    const spentFromShare = totalGave > 0n ? mulDiv(gave, bucketPayeeSpent, totalGave) : 0n

    stakes.push({
      earmark: bucket.earmark,
      gave,
      liveContributed,
      shareBps,
      bucketPayeeSpent,
      spentFromShare,
      estimate,
      redeemed: redeemedAmt,
      redeemable,
    })
  }

  return { donor, stakes }
}
