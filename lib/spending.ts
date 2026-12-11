import { formatGnot, hasEarmarks, isExitWindowOpen, isPositiveInt64, parseGnotToUgnot, programPolicies, type Policy, type Program, type SpendCheckResult, type SpendConstraint } from './budget'

export const EMERGENCY_RESERVE = 100_000n

export const SPEND_LIMITS = {
  item_cap: { label: 'Per item', error: 'item cap exceeded' },
  period_cap: { label: 'Period budget left', error: 'period cap exceeded' },
  shared_balance: { label: 'Shared funds left', error: 'shared balance exceeded' },
  reserve_floor: { label: 'After reserve floor', error: 'reserve floor protected' },
  earmarked_elsewhere: { label: 'Available for this team', error: 'funds are earmarked for another lane' },
  lane_frozen: { label: 'Team status', error: 'lane is frozen' },
  lane_retired: { label: 'Team status', error: 'lane is retired' },
  exit_window: { label: 'Team status', error: 'lane is in its exit window' },
} as const

export type SpendLimitCopy = Record<SpendConstraint, { label: string; error: string }>

export const PLAIN_SPEND_LIMITS: SpendLimitCopy = {
  item_cap: { label: 'Limit per request', error: 'Exceeds the limit per request.' },
  period_cap: { label: 'Budget per period', error: 'Exceeds this team’s budget per period.' },
  shared_balance: { label: 'Shared fund left', error: 'Not enough funds left in the shared fund.' },
  reserve_floor: { label: 'After emergency reserve', error: 'Emergency reserve is protected for ordinary teams.' },
  earmarked_elsewhere: { label: 'Available for this team', error: 'The fund has the money, but it is earmarked for other teams.' },
  lane_frozen: { label: 'Team status', error: 'This team is frozen and cannot take new requests right now.' },
  lane_retired: { label: 'Team status', error: 'This team is retired and no longer accepts new requests.' },
  exit_window: { label: 'Team status', error: 'This team is paused while a limit change is queued. New requests wait until someone applies the change or the treasurer cancels it. Earmark donors can take their share back meanwhile.' },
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

export type SpendCheck = ReturnType<typeof evaluateSpend> & {
  earmarkRoom?: bigint
  generalRoom?: bigint
  elsewhereEarmarked?: bigint
}

export function evaluatePolicySpend(program: Program, policy: Policy, amount: bigint): SpendCheck {
  if (hasEarmarks(program.release)) {
    const itemCap = BigInt(policy.itemCap)
    const periodCap = BigInt(policy.periodCap)
    const used = BigInt(policy.used)
    const periodRoom = periodCap > used ? periodCap - used : 0n
    const earmarkRoom = BigInt(policy.earmark?.balance.available ?? '0')
    const generalAvailable = BigInt(program.general?.balance.available ?? program.balance.available)
    const reserveFloor = BigInt(program.reserveFloor ?? '0')
    const generalRoom = policy.canBreachFloor
      ? generalAvailable
      : generalAvailable > reserveFloor ? generalAvailable - reserveFloor : 0n
    const elsewhereEarmarked = programPolicies(program)
      .filter((entry) => entry.lane !== policy.lane)
      .reduce((sum, entry) => sum + BigInt(entry.earmark?.balance.available ?? '0'), 0n)
    const poolRoom = earmarkRoom + generalRoom
    const rawAvailable = earmarkRoom + generalAvailable

    const exitWindow = isExitWindowOpen(policy, program.status)
    if (policy.retired || policy.frozen || exitWindow) {
      const constraint: Limit = policy.retired
        ? 'lane_retired'
        : policy.frozen
          ? 'lane_frozen'
          : 'exit_window'
      return {
        limits: [
          { key: 'item_cap', room: itemCap },
          { key: 'period_cap', room: periodRoom },
          { key: constraint, room: 0n },
        ],
        allowed: false,
        maxAllowed: 0n,
        shortfall: amount,
        highlight: constraint,
        bindingConstraint: constraint,
        earmarkRoom,
        generalRoom,
        elsewhereEarmarked,
      }
    }

    const protectedPool = reserveFloor > 0n && !policy.canBreachFloor
    const poolKey: Limit = protectedPool ? 'reserve_floor' : elsewhereEarmarked > 0n ? 'earmarked_elsewhere' : 'shared_balance'
    const limits: { key: Limit; room: bigint }[] = [
      { key: 'item_cap', room: itemCap },
      { key: 'period_cap', room: periodRoom },
      ...(protectedPool ? [{ key: (elsewhereEarmarked > 0n ? 'earmarked_elsewhere' : 'shared_balance') as Limit, room: rawAvailable }] : []),
      { key: poolKey, room: poolRoom },
    ]
    const maxAllowed = [itemCap, periodRoom, poolRoom].reduce((low, val) => val < low ? val : low)
    let binding: Limit | null = null
    if (amount > maxAllowed) {
      if (maxAllowed === itemCap) binding = 'item_cap'
      else if (maxAllowed === periodRoom) binding = 'period_cap'
      else if (amount <= rawAvailable) binding = 'reserve_floor'
      else if (amount - rawAvailable <= elsewhereEarmarked) binding = 'earmarked_elsewhere'
      else binding = 'shared_balance'
    }
    const tightest = limits.reduce((lowest, limit) => limit.room < lowest.room ? limit : lowest)
    return {
      limits,
      allowed: amount > 0n && binding === null,
      maxAllowed,
      shortfall: amount > maxAllowed ? amount - maxAllowed : 0n,
      highlight: binding ?? tightest.key,
      bindingConstraint: binding,
      earmarkRoom,
      generalRoom,
      elsewhereEarmarked,
    }
  }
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

/** The page's own answer under the names Onyx gives its limits, so they stay put when Onyx confirms it. */
export function estimatedSpendView(check: SpendCheck): SpendCheck {
  if (check.bindingConstraint === 'earmarked_elsewhere') return check
  const named = (key: Limit): Limit => (key === 'earmarked_elsewhere' ? 'shared_balance' : key)
  return {
    ...check,
    limits: check.limits.map(({ key, room }) => ({ key: named(key), room })),
    highlight: named(check.highlight),
  }
}

export function onChainSpendView(result: SpendCheckResult, protectedPool: boolean, available?: string): SpendCheck {
  const bindingConstraint = result.bindingConstraint || null
  const earmarkFields = result.earmarkRoom !== undefined && result.generalRoom !== undefined
    ? {
        earmarkRoom: BigInt(result.earmarkRoom),
        generalRoom: BigInt(result.generalRoom),
        elsewhereEarmarked: BigInt(result.elsewhereEarmarked ?? '0'),
      }
    : {}
  if (bindingConstraint === 'lane_frozen' || bindingConstraint === 'lane_retired' || bindingConstraint === 'exit_window') {
    return {
      limits: [
        { key: 'item_cap', room: BigInt(result.itemRoom) },
        { key: 'period_cap', room: BigInt(result.periodRoom) },
        { key: bindingConstraint, room: 0n },
      ],
      allowed: false,
      maxAllowed: BigInt(result.maxAllowed),
      shortfall: BigInt(result.shortfall),
      highlight: bindingConstraint,
      bindingConstraint,
      ...earmarkFields,
    }
  }
  const pool: Limit = protectedPool || bindingConstraint === 'reserve_floor'
    ? 'reserve_floor'
    : bindingConstraint === 'earmarked_elsewhere'
      ? 'earmarked_elsewhere'
      : 'shared_balance'
  const preFloorKey: Limit = bindingConstraint === 'earmarked_elsewhere' ? 'earmarked_elsewhere' : 'shared_balance'
  const limits: SpendCheck['limits'] = [
    { key: 'item_cap', room: BigInt(result.itemRoom) },
    { key: 'period_cap', room: BigInt(result.periodRoom) },
    ...(protectedPool && available !== undefined
      ? [{ key: preFloorKey, room: BigInt(available) }]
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
    ...earmarkFields,
  }
}
