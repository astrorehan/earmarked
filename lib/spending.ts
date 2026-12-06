import { formatGnot, isPositiveInt64, parseGnotToUgnot, type Policy, type Program, type SpendCheckResult, type SpendConstraint } from './budget'

export const EMERGENCY_RESERVE = 100_000n

export const SPEND_LIMITS = {
  item_cap: { label: 'Per item', error: 'item cap exceeded' },
  period_cap: { label: 'Period budget left', error: 'period cap exceeded' },
  shared_balance: { label: 'Shared funds left', error: 'shared balance exceeded' },
  reserve_floor: { label: 'After reserve floor', error: 'reserve floor protected' },
} as const

export type SpendLimitCopy = Record<SpendConstraint, { label: string; error: string }>

export const PLAIN_SPEND_LIMITS: SpendLimitCopy = {
  item_cap: { label: 'Limit per request', error: 'Exceeds the limit per request.' },
  period_cap: { label: 'Budget per period', error: 'Exceeds this team’s budget per period.' },
  shared_balance: { label: 'Shared fund left', error: 'Not enough funds left in the shared fund.' },
  reserve_floor: { label: 'After emergency reserve', error: 'Emergency reserve is protected for ordinary teams.' },
}

/** Formats a ugnot amount as plain GNOT input text with no commas or unit suffix. */
export function formatGnotInput(ugnot: string): string {
  return formatGnot(ugnot).replace(/ GNOT$/, '').replace(/,/g, '')
}

/** Converts an optional ugnot URL parameter into the initial text for the spending check input. */
export function initialSpendInput(initialAmount: string | null, inGnot: boolean, fallback = '200000'): string {
  const raw = initialAmount ?? fallback
  if (!inGnot) return raw
  return isPositiveInt64(raw) ? formatGnotInput(raw) : raw
}

/** Parses user input (GNOT when inGnot is true, raw integer units otherwise) into a positive int64 ugnot string. */
export function parseSpendInput(input: string, inGnot: boolean): string | null {
  const ugnot = inGnot ? parseGnotToUgnot(input) : input
  return ugnot !== null && isPositiveInt64(ugnot) ? ugnot : null
}

/** Capitalizes a limit error message and ensures a single trailing sentence mark. */
export function spendLimitSentence(error: string): string {
  const capitalized = error[0].toUpperCase() + error.slice(1)
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`
}

type Limit = SpendConstraint

export function evaluateSpend({
  available,
  itemCap,
  periodCap,
  used,
  amount,
  reserveFloor = 0n,
  canBreachFloor = false,
}: {
  available: bigint
  itemCap: bigint
  periodCap: bigint
  used: bigint
  amount: bigint
  reserveFloor?: bigint
  canBreachFloor?: boolean
}) {
  const limits: { key: Limit; room: bigint }[] = [
    { key: 'item_cap', room: itemCap },
    { key: 'period_cap', room: periodCap > used ? periodCap - used : 0n },
    { key: 'shared_balance', room: available },
  ]
  if (reserveFloor > 0n && !canBreachFloor) {
    limits.push({ key: 'reserve_floor', room: available > reserveFloor ? available - reserveFloor : 0n })
  }
  // The first failing check explains a rejection. The smallest limit determines what fits.
  const failure = limits.find((limit) => amount > limit.room)
  const tightest = limits.reduce((lowest, limit) => limit.room < lowest.room ? limit : lowest)
  const poolConstraint: Limit = amount > available ? 'shared_balance' : 'reserve_floor'
  const bindingConstraint = tightest.key === 'reserve_floor' ? poolConstraint : tightest.key
  return {
    limits,
    allowed: amount > 0n && !failure,
    maxAllowed: tightest.room,
    shortfall: amount > tightest.room ? amount - tightest.room : 0n,
    highlight: (failure ?? tightest).key,
    bindingConstraint: failure ? bindingConstraint : null,
  }
}

export type SpendCheck = ReturnType<typeof evaluateSpend>

export function evaluatePolicySpend(program: Program, policy: Policy, amount: bigint) {
  return evaluateSpend({
    amount,
    available: BigInt(program.balance.available),
    itemCap: BigInt(policy.itemCap),
    periodCap: BigInt(policy.periodCap),
    used: BigInt(policy.used),
    reserveFloor: BigInt(program.reserveFloor ?? '0'),
    canBreachFloor: policy.canBreachFloor,
  })
}

export function onChainSpendView(result: SpendCheckResult, protectedPool: boolean, available?: string): SpendCheck {
  const bindingConstraint = result.bindingConstraint || null
  const pool = protectedPool || bindingConstraint === 'reserve_floor' ? 'reserve_floor' : 'shared_balance'
  const limits: SpendCheck['limits'] = [
    { key: 'item_cap', room: BigInt(result.itemRoom) },
    { key: 'period_cap', room: BigInt(result.periodRoom) },
    ...(protectedPool && available !== undefined
      ? [{ key: 'shared_balance' as const, room: BigInt(available) }]
      : []),
    { key: pool, room: BigInt(result.poolRoom) },
  ]
  const tightest = limits.reduce((lowest, limit) => limit.room < lowest.room ? limit : lowest)
  return {
    limits,
    allowed: result.allowed,
    maxAllowed: BigInt(result.maxAllowed),
    shortfall: BigInt(result.shortfall),
    highlight: bindingConstraint ?? tightest.key,
    bindingConstraint,
  }
}
