/**
 * Gas and storage-deposit budgets per contract method. Adena signing, gnokey commands, the MCP signer and every
 * signing preview read them from here, so what a page shows is what the wallet signs.
 *
 * The tiers come from the gas each method burned in the release 6 showcase transactions on Gno.land mainnet and
 * Onyx (docs/evidence/mainnet.json and release-6.json), with about 50% headroom, because a call needs more gas as a
 * realm's state grows. Gno.land charges the whole fee whatever a call burns, so the headroom stays near that.
 * Fees are 1.2 ugnot per 1,000 gas: both chains price gas at 1 ugnot per 1,000 (`auth/gasprice`).
 */

export type GasBudget = {
  /** The fee in ugnot. The chain charges all of it. */
  gasFee: number
  gasWanted: number
  /** The most storage deposit the call may lock, as gnokey's `-max-deposit` takes it. */
  maxDeposit: string
}

const FEE_PER_MILLION_GAS = 1_200

/** At most 15.9M gas measured (Fund and Open): creating, funding, closing and paying out. */
const SMALL_METHODS = new Set([
  'CreateProgram', 'AddPolicy', 'Open', 'Fund', 'CloseIssuance', 'FinalizeClose', 'Redeem', 'Withdraw',
  'FreezeLane', 'QueueUnfreezeLane', 'ExecuteUnfreezeLane',
])

/** At most 21.7M gas measured (Veto): votes, reviews, approvals and settling. */
const DECISION_METHODS = new Set([
  'Vote', 'Decide', 'DecidePartial', 'Review', 'ReviewPartial', 'Approve', 'ApprovePartial', 'Reject', 'Veto',
  'Expire', 'Settle', 'ResolveDeadlock', 'RetirePolicy', 'ExecuteAddPolicy', 'ExecuteLimits',
  'ApproveSchedule', 'RejectSchedule', 'StopSchedule',
])

/**
 * Calls that record a decision or move coins out write little state, so their storage deposit is capped lower.
 * The largest measured on mainnet was 20,600 ugnot (a partial decision); Redeem and Return give deposit back.
 */
const LOW_DEPOSIT_METHODS = new Set([
  'Vote', 'Decide', 'DecidePartial', 'Review', 'ReviewPartial', 'Approve', 'ApprovePartial', 'Reject', 'Veto',
  'Withdraw', 'Redeem', 'Return', 'Rescue', 'Expire', 'Settle', 'ResolveDeadlock', 'FreezeLane',
  'QueueUnfreezeLane', 'ExecuteUnfreezeLane', 'RetirePolicy', 'ExecuteLimits', 'ApproveSchedule',
  'RejectSchedule', 'StopSchedule', 'PruneClosed',
])

function gasWantedFor(method: string) {
  if (SMALL_METHODS.has(method)) return 24_000_000
  if (DECISION_METHODS.has(method) || method.startsWith('Cancel')) return 32_000_000
  // A three-tier escalation team measured 43.8M gas.
  if (method === 'Configure') return 64_000_000
  // Requests, proposals, applications, PayDue, Sweep, Return and anything not measured: at most 34.1M measured
  // (an escalation Submit).
  return 48_000_000
}

export function gasForMethod(method: string): GasBudget {
  const gasWanted = gasWantedFor(method)
  return {
    gasFee: (gasWanted / 1_000_000) * FEE_PER_MILLION_GAS,
    gasWanted,
    maxDeposit: LOW_DEPOSIT_METHODS.has(method) || method.startsWith('Cancel') ? '500000ugnot' : '2000000ugnot',
  }
}

/** The storage deposit cap of a budget in ugnot. */
export function maxDepositUgnot({ maxDeposit }: Pick<GasBudget, 'maxDeposit'>): bigint {
  const match = /^([0-9]+)ugnot$/.exec(maxDeposit)
  if (!match) throw new Error(`Unexpected storage deposit cap: ${maxDeposit}`)
  return BigInt(match[1])
}

export type BatchBudget = {
  messageCount: number
  /** The summed fee in ugnot, as signBatch sends it to Adena. */
  gasFeeUgnot: string
  gasWanted: string
  /** The summed storage deposit caps in ugnot. Only what the calls use is locked. */
  maxStorageDepositUgnot: string
}

/** The fee, gas and storage deposit cap of one transaction that carries these calls, exactly as signBatch builds it. */
export function batchBudget(methods: readonly string[]): BatchBudget {
  let gasFee = 0n
  let gasWanted = 0n
  let deposit = 0n
  for (const method of methods) {
    const budget = gasForMethod(method)
    gasFee += BigInt(budget.gasFee)
    gasWanted += BigInt(budget.gasWanted)
    deposit += maxDepositUgnot(budget)
  }
  return {
    messageCount: methods.length,
    gasFeeUgnot: gasFee.toString(),
    gasWanted: gasWanted.toString(),
    maxStorageDepositUgnot: deposit.toString(),
  }
}
