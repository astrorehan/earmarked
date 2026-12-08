import { formatAssetAmount, formatReadableAmount, isTokenAsset, programAssetUnit, programDenom } from '@/lib/assets'
import {
  canOpenProgram,
  findPolicy,
  formatAmount,
  formatBlocksDuration,
  policyInfo,
  programURL,
  type Program,
  type StipendSchedule,
} from '@/lib/budget'
import { parseSignPayload, type SignBatchRequest, type SignGroup, type SignRequest } from '@/lib/sign-link'

export type RawSearchParams = Record<string, string | string[] | undefined>

export type ParsedSignLink =
  | { ok: true; kind: 'single'; request: SignRequest }
  | { ok: true; kind: 'batch'; batch: SignBatchRequest; request: SignRequest }
  | { ok: false; error: string }

/** Converts Next.js page searchParams into URLSearchParams while preserving repeated keys. */
export function searchParamsFromRecord(record: RawSearchParams): URLSearchParams {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      for (const entry of value) params.append(key, entry)
    } else if (value !== undefined) {
      params.append(key, value)
    }
  }
  return params
}

/** Parses Next.js searchParams through the sign-link validator without throwing. */
export function parseSignRecord(record: RawSearchParams): ParsedSignLink {
  const params = searchParamsFromRecord(record)
  if (params.size === 0) {
    return {
      ok: false,
      error: 'This link has no transaction in it. Ask your AI assistant to prepare a sign link, or open a fund in the treasury.',
    }
  }
  try {
    const payload = parseSignPayload(params)
    if (payload.kind === 'batch') {
      return { ok: true, kind: 'batch', batch: payload.batch, request: payload.batch.requests[0] }
    }
    return { ok: true, kind: 'single', request: payload.request }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'This link could not be read.',
    }
  }
}

/** Resolves the asset unit for a multi-message batch (e.g. from CreateProgram or Open). */
export function batchAmountUnit(batch: Pick<SignBatchRequest, 'requests'>): string {
  const create = batch.requests.find((entry) => entry.realm === 'treasury' && entry.call.method === 'CreateProgram')
  if (create) return create.values.asset || 'ugnot'
  const withSend = batch.requests.find((entry) => entry.call.amount !== undefined)
  if (withSend) return withSend.call.denom ?? 'ugnot'
  return 'ugnot'
}

/**
 * Resolves the unit amounts are shown in. A deposit shows the coins the wallet will attach, whatever the
 * fund holds, so a mismatched link can never borrow the fund's unit. Other calls use the fund's asset.
 */
export function signAmountUnit(
  request: Pick<SignRequest, 'call'>,
  program?: Pick<Program, 'release' | 'asset'>,
): string | undefined {
  if (request.call.amount !== undefined) return request.call.denom ?? 'ugnot'
  if (program) return programAssetUnit(program)
  return undefined
}

/**
 * Says why Onyx would refuse a deposit link against the fund as loaded, or undefined when it would not.
 * Mirrors treasury/v5 Open, Fund, fundingProgram and fundingBucket.
 */
export function depositRefusal(
  request: Pick<SignRequest, 'call' | 'values'>,
  program: Program,
  signer?: string,
): string | undefined {
  const { call, values } = request
  if (call.method !== 'Open' && call.method !== 'Fund') return undefined
  const fund = `Fund #${program.id}`
  if (call.method === 'Open') {
    if (program.status === 'active') return `${fund} is already open, so it cannot be opened again.`
    if (program.status !== 'draft') return `${fund} is ${statusLabel(program.status)}, so it cannot be opened again.`
    if (!canOpenProgram(program)) return `${fund} needs at least one team, all registered, before it can open.`
    if (signer && signer !== program.sponsor) return `Only the treasurer of ${fund} can open it.`
  } else {
    if (program.status !== 'active') return `${fund} is not taking deposits right now (${statusLabel(program.status)}).`
    const earmark = values.earmark ?? ''
    if (earmark) {
      const policy = findPolicy(program, earmark)
      if (!policy) return `${fund} has no team called “${earmark}”.`
      if (policy.retired) return `Team “${policyInfo(earmark).title}” is retired and takes no new deposits.`
      if (policy.pendingCapsETA && policy.pendingCapsETA !== '0') {
        return `Team “${policyInfo(earmark).title}” has a queued limit change (from block ${formatAmount(policy.pendingCapsETA)}). Earmarked deposits are refused until the change is applied or canceled.`
      }
    }
  }
  if (program.asset && isTokenAsset(program.asset)) {
    return `${fund} holds a GRC20 token, which this link cannot attach. Deposit from the fund page instead.`
  }
  const denom = programDenom(program)
  const attached = call.denom ?? 'ugnot'
  if (denom !== attached) return `This link attaches ${attached}, but ${fund} only accepts ${denom ?? 'its own asset'}.`
  return undefined
}

function statusLabel(status: Program['status']): string {
  return status.replace(/_/g, ' ')
}

/** Formats raw integer units using the fund's asset when known. */
export function formatSignAmount(raw: string, unit?: string): string {
  if (unit) return formatReadableAmount(raw, unit)
  return `${formatAmount(raw)} raw units`
}

/** Formats attached coins as a readable amount alongside raw denom units when helpful. */
export function formatAttachedCoins(call: Pick<SignRequest['call'], 'amount' | 'denom'>): string {
  if (call.amount === undefined) return 'None'
  const denom = call.denom ?? 'ugnot'
  if (denom === 'ugnot') {
    return `${formatReadableAmount(call.amount, denom)} (${formatAssetAmount(call.amount, denom)})`
  }
  return formatAssetAmount(call.amount, denom)
}

const ARGUMENT_LABELS: Record<string, string> = {
  programID: 'Fund',
  title: 'Fund name',
  asset: 'Asset',
  reserveFloor: 'Reserve floor',
  periodBlocks: 'Budget period',
  issueBlocks: 'Takes requests for',
  maxHold: 'Longest review window',
  govDelay: 'Safety delay',
  lane: 'Team',
  policyPath: 'Team rules realm',
  periodCap: 'Budget per period',
  itemCap: 'Limit per request',
  canBreachFloor: 'Can use reserve floor',
  earmark: 'Earmark',
  itemID: 'Request',
  recipient: 'Payee',
  refundTo: 'Refund address',
  denom: 'Coin denomination',
  regKey: 'grc20reg token key',
  coordinator: 'Coordinator',
  clerk: 'Requester',
  financeOfficer: 'Finance approver',
  requester: 'Requester',
  pettyApprover: 'Tier 1 approver',
  proposer: 'Proposer',
  guardian1: 'First guardian',
  guardian2: 'Second guardian',
  challengeBlocks: 'Review window',
  pettyLimit: 'Tier 1 limit',
  standardLimit: 'Tier 2 limit',
  reviewersCSV: 'Reviewers',
  quorum: 'Approvals needed',
  maxOpen: 'Max open applications',
  maxHoldBlocks: 'Max review window',
  index: 'Reviewer seat',
  newReviewer: 'New reviewer',
  amount: 'Amount',
  holdBlocks: 'Hold duration',
  proofDigest: 'Receipt fingerprint',
  evidence: 'Receipt fingerprint',
  approve: 'Decision',
  scheduleID: 'Schedule',
  amountPerPayment: 'Each payment',
  everyBlocks: 'Paid every',
  payments: 'Number of payments',
  memo: 'Memo',
  reason: 'Reason',
}

export function signArgumentLabel(name: string): string {
  return ARGUMENT_LABELS[name] ?? name
}

export function isMonospaceArgument(name: string): boolean {
  return (
    name === 'recipient' ||
    name === 'refundTo' ||
    name === 'newReviewer' ||
    name === 'coordinator' ||
    name === 'clerk' ||
    name === 'financeOfficer' ||
    name === 'requester' ||
    name === 'pettyApprover' ||
    name === 'proposer' ||
    name === 'guardian1' ||
    name === 'guardian2' ||
    name === 'reviewersCSV' ||
    name === 'policyPath' ||
    name === 'regKey' ||
    name === 'denom' ||
    name === 'proofDigest' ||
    name === 'evidence'
  )
}

export function formatSignArgumentValue(name: string, value: string, unit?: string): string {
  switch (name) {
    case 'programID':
      return `Fund #${value}`
    case 'asset':
      return value === '' || value === 'ugnot' ? 'GNOT' : value
    case 'lane':
      return `${policyInfo(value).title} (${value})`
    case 'earmark':
      return value ? `${policyInfo(value).title} (${value})` : 'General fund'
    case 'itemID':
      return `Request #${value}`
    case 'scheduleID':
      return `Schedule #${value}`
    case 'payments':
      return value === '1' ? '1 payment' : `${formatAmount(value)} payments`
    case 'amount':
    case 'amountPerPayment':
    case 'reserveFloor':
    case 'periodCap':
    case 'itemCap':
    case 'pettyLimit':
    case 'standardLimit':
      if (unit === 'ugnot') {
        return `${formatReadableAmount(value, unit)} (${formatAssetAmount(value, unit)})`
      }
      return formatSignAmount(value, unit)
    case 'holdBlocks':
    case 'maxHoldBlocks':
    case 'periodBlocks':
    case 'issueBlocks':
    case 'maxHold':
    case 'everyBlocks':
    case 'challengeBlocks': {
      const approx = formatBlocksDuration(value)
      return approx ? `${formatAmount(value)} blocks (${approx})` : `${formatAmount(value)} blocks`
    }
    case 'govDelay': {
      if (value === '0') return 'No delay (0 blocks)'
      const approx = formatBlocksDuration(value)
      return approx ? `${formatAmount(value)} blocks (${approx})` : `${formatAmount(value)} blocks`
    }
    case 'approve':
      return value === 'true' ? 'Approve' : 'Reject'
    case 'canBreachFloor':
      return value === 'true' ? 'Yes' : 'No'
    case 'title':
    case 'memo':
    case 'reason':
      return value || 'None'
    default:
      return value
  }
}

export function requiresSpendCheck(request: Pick<SignRequest, 'method' | 'values'>): boolean {
  return (
    request.method.group === 'request' &&
    request.values.amount !== undefined &&
    request.values.lane !== undefined
  )
}

const GROUP_LABELS: Record<SignGroup, string> = {
  fund: 'Deposit',
  request: 'Request',
  review: 'Review',
  payout: 'Payout',
  keeper: 'Keeper',
  governance: 'Governance',
}

export function signGroupLabel(group: SignGroup): string {
  return GROUP_LABELS[group]
}

export type SignGroupNote = {
  tone: 'neutral' | 'info' | 'warning'
  text: string
  requestHref?: string
  requestLabel?: string
}

export function signGroupNote(request: SignRequest): SignGroupNote {
  const { method, values, call } = request
  if (request.realm === 'stipends' && values.programID && values.lane) {
    const teamHref = `/treasury/teams/${encodeURIComponent(values.lane)}?${new URLSearchParams({ program: values.programID, release: call.release })}`
    const teamLink = { requestHref: teamHref, requestLabel: 'Open the stipends team' }
    switch (call.method) {
      case 'ProposeSchedule':
        return {
          tone: 'neutral',
          text: 'Proposing moves no money. The approvers vote once; after that each payment comes due on its own block. Nobody votes on a schedule that pays them.',
          ...teamLink,
        }
      case 'ApproveSchedule':
      case 'RejectSchedule':
        return {
          tone: 'warning',
          text: 'Check the payee, the amount and how many payments below: one vote covers every payment in the schedule.',
          ...teamLink,
        }
      case 'StopSchedule':
        return {
          tone: 'warning',
          text: 'Stopping takes effect as soon as it is signed: no further payments run. Payments already run stay with the payee.',
          ...teamLink,
        }
    }
  }
  switch (method.group) {
    case 'keeper':
      if (request.realm === 'deposit' && call.method === 'Return') {
        return {
          tone: 'info',
          text: 'Anyone can do this once the fund is closed or the team is retired. During an exit window, only the refund address can.',
        }
      }
      return {
        tone: 'info',
        text: "Anyone can do this once it's due.",
      }
    case 'governance':
      return {
        tone: 'warning',
        text: 'Caution: governance changes take effect on-chain immediately once signed. Check the fund and team carefully before continuing.',
      }
    case 'review': {
      const requestHref =
        values.lane && values.itemID
          ? programURL(call.release, values.programID, { lane: values.lane, id: values.itemID })
          : undefined
      return {
        tone: 'warning',
        text: 'Check the request and its receipt evidence first before signing your decision.',
        requestHref,
        requestLabel: values.itemID ? `Inspect request #${values.itemID} in workspace` : undefined,
      }
    }
    case 'payout':
      return {
        tone: 'neutral',
        text: 'Approved or refundable funds go directly to your connected address once confirmed.',
      }
    case 'fund':
      return {
        tone: 'neutral',
        text: 'Your wallet sends the attached coins directly into this fund on Onyx.',
      }
    case 'request':
      return values.amount !== undefined
        ? {
            tone: 'neutral',
            text: 'Submitting reserves this amount in the fund while the team reviews the request.',
          }
        : {
            tone: 'neutral',
            text: 'Canceling releases the reserved hold back to the fund.',
          }
  }
}

/**
 * Says why Onyx would refuse a stipends call on this schedule right now, mirroring stipends/v6, so the sign page can
 * hold the button instead of letting Adena submit a transaction that is bound to fail.
 */
export function stipendScheduleRefusal(
  method: string,
  schedule: StipendSchedule | undefined,
  height?: string,
): string | undefined {
  if (!schedule) return undefined
  const label = `Schedule #${schedule.id}`
  switch (method) {
    case 'PayDue': {
      if (schedule.status === 'pending') return `${label} is not approved yet, so it has no payment to run.`
      if (schedule.status !== 'active') return `${label} is ${schedule.status}, so it has no payment left to run.`
      if (schedule.dueNow) return undefined
      const next = BigInt(schedule.nextDueHeight)
      const wait = height && /^\d+$/.test(height) && next > BigInt(height) ? (next - BigInt(height)).toString() : undefined
      const approx = wait ? formatBlocksDuration(wait) : ''
      return `Payment ${BigInt(schedule.paidCount) + 1n} of ${schedule.totalPayments} is not due until block ${formatAmount(schedule.nextDueHeight)}` +
        (wait ? `, ${formatAmount(wait)} blocks from now${approx ? ` (${approx})` : ''}` : '') +
        '. Onyx refuses it until then.'
    }
    case 'ApproveSchedule':
    case 'RejectSchedule':
      return schedule.status === 'pending' ? undefined : `${label} is ${schedule.status}, so it no longer takes votes.`
    case 'StopSchedule':
      return schedule.status === 'pending' || schedule.status === 'active'
        ? undefined
        : `${label} is already ${schedule.status}.`
    default:
      return undefined
  }
}
