import { isBankDenom, isProgramAsset } from './assets'
import {
  formatAmount,
  formatBlocksDuration,
  hasOpenFunding,
  isNonNegativeInt64,
  isPolicyLane,
  isPolicyRealmPath,
  isPositiveInt64,
  MAX_SCHEDULE_BLOCKS,
  realms,
  releasePlace,
  SITE_URL,
  type Release,
} from './budget'
import { validateRefundAddress } from './deposit'
import { isAddress, type Call } from './wallet'

export { SITE_URL }

/**
 * Sign links hand a prepared, unsigned call from an AI assistant to a person. The person opens
 * the link on Earmarked, reads a summary built from the call itself, and signs with Adena.
 *
 * The link names the realm by kind and every argument by its Gno parameter name, so it stays
 * readable when an assistant copies it and it cannot point at a realm outside Earmarked. The
 * summary never comes from the link text: the sign page rebuilds it from the validated call.
 */

export const SIGN_PATH = '/sign'

/** Only releases whose signatures match the table below. */
export const SIGN_RELEASES = ['5', '6', 'mainnet'] as const satisfies readonly Release[]
export type SignRelease = (typeof SIGN_RELEASES)[number]

export const SIGN_REALMS = ['treasury', 'maintenance', 'reimbursements', 'optimistic', 'escalation', 'deposit', 'openGrants', 'stipends'] as const
export type SignRealm = (typeof SIGN_REALMS)[number]

/**
 * fund: deposits. request: a requester's own request. review: votes and decisions.
 * payout: money leaving to the caller. keeper: duties anyone may perform once they are due.
 * governance: sponsor-side changes that take effect immediately.
 */
export type SignGroup = 'fund' | 'request' | 'review' | 'payout' | 'keeper' | 'governance'

export type SignMethod = {
  /** Gno parameter names after `cur realm`, in order. tests/sign-link.test.ts checks them against contracts/. */
  params: readonly string[]
  group: SignGroup
  /** The call attaches coins (a bank deposit). */
  send?: true
  /** Earliest release that exposes this method. */
  minRelease?: '6'
}

const submit = ['programID', 'lane', 'recipient', 'amount', 'holdBlocks', 'proofDigest', 'memo'] as const
const item = ['programID', 'lane', 'itemID'] as const
const vote = ['programID', 'lane', 'itemID', 'evidence', 'approve'] as const
const partial = ['programID', 'lane', 'itemID', 'evidence', 'amount', 'reason'] as const
const depositParams = ['programID', 'earmark', 'refundTo'] as const
const schedule = ['programID', 'lane', 'scheduleID'] as const

export const SIGNABLE_METHODS: Record<SignRealm, Record<string, SignMethod>> = {
  treasury: {
    CreateProgram: {
      params: ['title', 'asset', 'reserveFloor', 'periodBlocks', 'issueBlocks', 'maxHold', 'govDelay'],
      group: 'governance',
      minRelease: '6',
    },
    AddPolicy: {
      params: ['programID', 'lane', 'policyPath', 'periodCap', 'itemCap', 'canBreachFloor'],
      group: 'governance',
      minRelease: '6',
    },
    Open: { params: ['programID'], group: 'fund', send: true },
    Fund: { params: ['programID', 'earmark'], group: 'fund', send: true },
    Withdraw: { params: item, group: 'payout' },
    Redeem: { params: ['programID', 'earmark'], group: 'payout' },
    Expire: { params: item, group: 'keeper' },
    FinalizeClose: { params: ['programID'], group: 'keeper' },
    ExecuteReserveFloor: { params: ['programID'], group: 'governance' },
    ExecutePolicyCaps: { params: ['programID', 'lane'], group: 'governance' },
    ExecuteUnfreezeLane: { params: ['programID', 'lane'], group: 'governance' },
    ExecuteAddPolicy: { params: ['programID', 'lane'], group: 'governance' },
    FreezeLane: { params: ['programID', 'lane'], group: 'governance' },
    RegisterFromRegistry: { params: ['regKey'], group: 'governance', minRelease: '6' },
  },
  maintenance: {
    Configure: { params: ['programID', 'lane', 'coordinator', 'reviewersCSV', 'quorum'], group: 'governance', minRelease: '6' },
    SubmitMilestone: { params: submit, group: 'request' },
    Vote: { params: vote, group: 'review' },
    ResolveDeadlock: { params: item, group: 'keeper' },
    CancelMilestone: { params: item, group: 'request' },
  },
  reimbursements: {
    Configure: { params: ['programID', 'lane', 'clerk', 'financeOfficer'], group: 'governance', minRelease: '6' },
    SubmitExpense: { params: submit, group: 'request' },
    Decide: { params: vote, group: 'review' },
    DecidePartial: { params: partial, group: 'review' },
    CancelExpense: { params: item, group: 'request' },
  },
  optimistic: {
    Configure: { params: ['programID', 'lane', 'proposer', 'guardian1', 'guardian2', 'challengeBlocks'], group: 'governance', minRelease: '6' },
    Propose: { params: submit, group: 'request' },
    Veto: { params: ['programID', 'lane', 'itemID', 'reason'], group: 'review' },
    Settle: { params: item, group: 'keeper' },
    CancelProposal: { params: item, group: 'request' },
  },
  escalation: {
    Configure: {
      params: ['programID', 'lane', 'requester', 'pettyApprover', 'financeOfficer', 'reviewersCSV', 'quorum', 'pettyLimit', 'standardLimit'],
      group: 'governance',
      minRelease: '6',
    },
    Submit: { params: submit, group: 'request' },
    Review: { params: vote, group: 'review' },
    ReviewPartial: { params: partial, group: 'review' },
    Cancel: { params: item, group: 'request' },
    ResolveDeadlock: { params: item, group: 'keeper' },
    ExecuteLimits: { params: ['programID', 'lane'], group: 'governance' },
  },
  deposit: {
    Sweep: { params: depositParams, group: 'keeper', minRelease: '6' },
    Return: { params: depositParams, group: 'keeper', minRelease: '6' },
    Rescue: { params: [...depositParams, 'denom'], group: 'keeper', minRelease: '6' },
  },
  openGrants: {
    Configure: { params: ['programID', 'lane', 'reviewersCSV', 'quorum', 'maxOpen', 'maxHoldBlocks'], group: 'governance', minRelease: '6' },
    Apply: { params: ['programID', 'lane', 'amount', 'holdBlocks', 'proofDigest', 'memo'], group: 'request', minRelease: '6' },
    Approve: { params: ['programID', 'lane', 'itemID', 'evidence'], group: 'review', minRelease: '6' },
    ApprovePartial: { params: partial, group: 'review', minRelease: '6' },
    Reject: { params: ['programID', 'lane', 'itemID', 'evidence', 'reason'], group: 'review', minRelease: '6' },
    ResolveDeadlock: { params: item, group: 'keeper', minRelease: '6' },
    CancelApplication: { params: item, group: 'request', minRelease: '6' },
    RotateReviewer: { params: ['programID', 'lane', 'index', 'newReviewer'], group: 'governance', minRelease: '6' },
  },
  stipends: {
    Configure: { params: ['programID', 'lane', 'approversCSV', 'quorum'], group: 'governance', minRelease: '6' },
    ProposeSchedule: {
      params: ['programID', 'lane', 'recipient', 'amountPerPayment', 'everyBlocks', 'payments', 'memo'],
      group: 'request',
      minRelease: '6',
    },
    ApproveSchedule: { params: schedule, group: 'review', minRelease: '6' },
    RejectSchedule: { params: schedule, group: 'review', minRelease: '6' },
    PayDue: { params: schedule, group: 'keeper', minRelease: '6' },
    StopSchedule: { params: [...schedule, 'reason'], group: 'governance', minRelease: '6' },
  },
}

export const MAX_BATCH_CALLS = 20

/** Link parameters that are not Gno arguments. */
const RESERVED_PARAMS = new Set(['release', 'realm', 'func', 'send', 'signer'])
const BATCH_TOP_LEVEL_PARAMS = new Set(['release', 'count', 'signer'])
const MAX_SCHEDULE = BigInt(MAX_SCHEDULE_BLOCKS)

const MAX_TEXT_BYTES = 80
const hex64 = /^[a-f0-9]{64}$/
const invalidText = /[^\p{L}\p{M}\p{N}\p{P}\p{S} ]|[|\[\]<>]/u

export type SignRequest = {
  call: Call
  realm: SignRealm
  method: SignMethod
  /** Argument values by Gno parameter name. */
  values: Record<string, string>
  /** The account the assistant expects to sign, when it named one. */
  signer?: string
}

export type SignBatchRequest = {
  release: SignRelease
  requests: SignRequest[]
  calls: Call[]
  /** The account the assistant expects to sign, when it named one. */
  signer?: string
}

export type SignPayload =
  | { kind: 'single'; request: SignRequest }
  | { kind: 'batch'; batch: SignBatchRequest }

function isSignRelease(value: string | null): value is SignRelease {
  return (SIGN_RELEASES as readonly string[]).includes(value ?? '')
}

function isSignRealm(value: string | null): value is SignRealm {
  return (SIGN_REALMS as readonly string[]).includes(value ?? '')
}

function realmPath(release: SignRelease, realm: SignRealm): string | undefined {
  return realms(release)[realm]
}

/** The realm kind of a full path, when it is one of this release's Earmarked realms. */
export function signRealmOf(release: Release, path: string): SignRealm | undefined {
  if (!isSignRelease(release)) return undefined
  return SIGN_REALMS.find((realm) => realmPath(release, realm) === path)
}

function checkText(name: string, value: string) {
  if (new TextEncoder().encode(value).length > MAX_TEXT_BYTES) {
    throw new Error(`${name} can be at most ${MAX_TEXT_BYTES} bytes.`)
  }
  if (invalidText.test(value)) {
    throw new Error(`${name} must be one line of text without |, [, ], < or >.`)
  }
}

/** Throws a message a person can act on when a value cannot be the named Gno argument. */
function checkValue(name: string, value: string, release: SignRelease, method: string) {
  switch (name) {
    case 'programID':
    case 'itemID':
    case 'amount':
    case 'holdBlocks':
    case 'maxHoldBlocks':
    case 'periodCap':
    case 'itemCap':
    case 'pettyLimit':
    case 'standardLimit':
    case 'scheduleID':
    case 'amountPerPayment':
    case 'payments':
      if (!isPositiveInt64(value)) throw new Error(`${name} must be a positive whole number.`)
      return
    case 'everyBlocks':
      if (!isPositiveInt64(value) || BigInt(value) > MAX_SCHEDULE) {
        throw new Error(`everyBlocks must be a positive block count up to ${MAX_SCHEDULE_BLOCKS}.`)
      }
      return
    case 'periodBlocks':
    case 'issueBlocks':
    case 'maxHold':
      if (!isPositiveInt64(value) || BigInt(value) > MAX_SCHEDULE) {
        throw new Error(`${name} must be a positive block count up to ${MAX_SCHEDULE_BLOCKS}.`)
      }
      return
    case 'govDelay':
      if (!isNonNegativeInt64(value) || BigInt(value) > MAX_SCHEDULE) {
        throw new Error(`govDelay must be between 0 and ${MAX_SCHEDULE_BLOCKS} blocks.`)
      }
      return
    case 'reserveFloor':
      if (!isNonNegativeInt64(value)) throw new Error('reserveFloor must be a non-negative whole number.')
      return
    case 'challengeBlocks':
      if (!isPositiveInt64(value) || BigInt(value) < 2n) {
        throw new Error('challengeBlocks must be at least 2 blocks.')
      }
      return
    case 'quorum':
      if (!isPositiveInt64(value) || BigInt(value) > 7n) throw new Error('quorum must be a whole number from 1 to 7.')
      return
    case 'maxOpen':
      if (!isPositiveInt64(value) || BigInt(value) > 50n) throw new Error('maxOpen must be a whole number from 1 to 50.')
      return
    case 'index':
      if (!isNonNegativeInt64(value) || BigInt(value) > 6n) throw new Error('index must be a reviewer seat from 0 to 6.')
      return
    case 'lane':
      if (!isPolicyLane(value, release)) throw new Error('lane must be a team name.')
      return
    case 'earmark':
      if (value !== '' && !isPolicyLane(value, release)) throw new Error('earmark must be a team name, or empty for the general fund.')
      return
    case 'policyPath': {
      const targetRealm = signRealmOf(release, value)
      if (!isPolicyRealmPath(value) || !targetRealm || targetRealm === 'treasury' || targetRealm === 'deposit') {
        throw new Error('policyPath must be a built-in Earmarked team realm for this release.')
      }
      return
    }
    case 'asset':
      if (value !== '' && !isProgramAsset(value)) {
        throw new Error('asset must be empty, a native bank coin denom, or a registered grc20:<key> token.')
      }
      return
    case 'recipient':
    case 'newReviewer':
    case 'coordinator':
    case 'clerk':
    case 'financeOfficer':
    case 'requester':
    case 'pettyApprover':
    case 'proposer':
    case 'guardian1':
    case 'guardian2':
      if (!isAddress(value)) throw new Error(`${name} must be a g1 address.`)
      return
    case 'refundTo': {
      const err = hasOpenFunding(release) ? validateRefundAddress(value, release) : (!isAddress(value) ? 'refundTo must be a g1 address.' : undefined)
      if (err) throw new Error(err)
      return
    }
    case 'approversCSV':
    case 'reviewersCSV': {
      const list = value.split(',').map((entry) => entry.trim())
      if (list.length < 1 || list.length > 7 || !list.every(isAddress) || new Set(list).size !== list.length) {
        throw new Error(`${name} must be 1 to 7 distinct g1 addresses separated by commas.`)
      }
      return
    }
    case 'denom':
      if (!isBankDenom(value) || value.startsWith('grc20:')) {
        throw new Error('denom must be a native bank coin denomination.')
      }
      return
    case 'regKey':
      if (!value || value.length > 256 || !/^[a-zA-Z0-9_./:-]+$/.test(value) || !value.includes('.')) {
        throw new Error('regKey must be a grc20reg token key, like gno.land/r/gnoland/wugnot.wugnot.')
      }
      return
    case 'proofDigest':
    case 'evidence':
      if (!hex64.test(value)) throw new Error(`${name} must be 64 lowercase hex characters.`)
      return
    case 'approve':
    case 'canBreachFloor':
      if (value !== 'true' && value !== 'false') throw new Error(`${name} must be true or false.`)
      return
    case 'title':
    case 'memo':
    case 'reason':
      checkText(name, value)
      return
    default:
      throw new Error(`${method} has a parameter this page does not know: ${name}.`)
  }
}

function checkSend(value: string): { amount: string; denom: string } {
  const match = /^(\d+)([a-z/][a-z0-9/:._-]*)$/.exec(value)
  if (!match || !isPositiveInt64(match[1]) || !isBankDenom(match[2]) || match[2].startsWith('grc20:')) {
    throw new Error('send must be a positive amount of a bank coin, like 1000000ugnot.')
  }
  return { amount: match[1], denom: match[2] }
}

function validateMethodInvariants(realm: SignRealm, func: string, values: Record<string, string>) {
  if (realm === 'treasury' && func === 'AddPolicy') {
    if (BigInt(values.itemCap) > BigInt(values.periodCap)) {
      throw new Error('itemCap cannot exceed periodCap.')
    }
    return
  }
  if (realm === 'openGrants' && func === 'Configure') {
    const reviewerCount = values.reviewersCSV.split(',').length
    const quorum = Number(values.quorum)
    if (quorum < 1 || quorum > reviewerCount) {
      throw new Error(`quorum must be between 1 and the reviewer count (${reviewerCount}).`)
    }
    return
  }
  if (realm === 'stipends' && func === 'Configure') {
    const approverCount = values.approversCSV.split(',').length
    const quorum = Number(values.quorum)
    if (quorum < 1 || quorum > approverCount) {
      throw new Error(`quorum must be between 1 and the approver count (${approverCount}).`)
    }
    return
  }
  if (realm === 'maintenance' && func === 'Configure') {
    const reviewers = values.reviewersCSV.split(',').map((entry) => entry.trim())
    const quorum = Number(values.quorum)
    if (reviewers.length < 2 || reviewers.length > 7 || quorum < 2 || quorum > reviewers.length) {
      throw new Error(`maintenance requires 2 to 7 reviewers and quorum between 2 and ${Math.max(2, reviewers.length)}.`)
    }
    if (reviewers.includes(values.coordinator)) {
      throw new Error('coordinator cannot also be a reviewer.')
    }
    return
  }
  if (realm === 'reimbursements' && func === 'Configure') {
    if (values.clerk === values.financeOfficer) {
      throw new Error('clerk and financeOfficer must be distinct.')
    }
    return
  }
  if (realm === 'optimistic' && func === 'Configure') {
    if (new Set([values.proposer, values.guardian1, values.guardian2]).size !== 3) {
      throw new Error('proposer, guardian1, and guardian2 must be distinct.')
    }
    return
  }
  if (realm === 'escalation' && func === 'Configure') {
    const reviewers = values.reviewersCSV.split(',').map((entry) => entry.trim())
    const quorum = Number(values.quorum)
    if (reviewers.length < 2 || reviewers.length > 7 || quorum < 2 || quorum > reviewers.length) {
      throw new Error(`escalation requires 2 to 7 reviewers and quorum between 2 and ${Math.max(2, reviewers.length)}.`)
    }
    if (
      values.requester === values.pettyApprover ||
      values.requester === values.financeOfficer ||
      values.pettyApprover === values.financeOfficer ||
      reviewers.includes(values.requester) ||
      reviewers.includes(values.financeOfficer)
    ) {
      throw new Error('escalation roles must follow the contract separation rules.')
    }
    if (BigInt(values.pettyLimit) >= BigInt(values.standardLimit)) {
      throw new Error('standardLimit must be larger than pettyLimit.')
    }
  }
}

/**
 * Builds the sign link for a prepared call. Returns undefined when the call is not one a person can
 * sign on the sign page (another release, a realm outside Earmarked, or a method left out on purpose).
 */
export function buildSignUrl(call: Call, options: { signer?: string; base?: string } = {}): string | undefined {
  const release = call.release
  if (!isSignRelease(release)) return undefined
  const realm = signRealmOf(release, call.realm)
  if (!realm) return undefined
  const method = Object.hasOwn(SIGNABLE_METHODS[realm], call.method) ? SIGNABLE_METHODS[realm][call.method] : undefined
  if (!method || method.params.length !== call.args.length) return undefined
  if (method.minRelease === '6' && !hasOpenFunding(release)) return undefined
  if (Boolean(method.send) !== (call.amount !== undefined)) return undefined

  const params = new URLSearchParams({ release, realm, func: call.method })
  method.params.forEach((name, index) => params.append(name, call.args[index]))
  if (call.amount !== undefined) params.append('send', `${call.amount}${call.denom ?? 'ugnot'}`)
  if (options.signer && isAddress(options.signer)) params.append('signer', options.signer)
  try {
    parseSignParams(params)
  } catch {
    return undefined
  }
  return `${(options.base ?? SITE_URL).replace(/\/+$/, '')}${SIGN_PATH}?${params}`
}

/**
 * Builds a sign link for an atomic multi-message batch of Earmarked calls (2 to MAX_BATCH_CALLS).
 * For a single call, delegates to buildSignUrl. Every call is validated through parseSignBatchParams.
 */
export function buildBatchSignUrl(calls: readonly Call[], options: { signer?: string; base?: string } = {}): string | undefined {
  if (calls.length === 0 || calls.length > MAX_BATCH_CALLS) return undefined
  if (calls.length === 1) return buildSignUrl(calls[0], options)

  const release = calls[0].release
  if (!isSignRelease(release)) return undefined

  const params = new URLSearchParams({ release, count: String(calls.length) })
  for (let index = 0; index < calls.length; index++) {
    const call = calls[index]
    if (call.release !== release) return undefined
    const realm = signRealmOf(release, call.realm)
    if (!realm) return undefined
    const method = Object.hasOwn(SIGNABLE_METHODS[realm], call.method) ? SIGNABLE_METHODS[realm][call.method] : undefined
    if (!method || method.params.length !== call.args.length) return undefined
    if (method.minRelease === '6' && !hasOpenFunding(release)) return undefined
    if (Boolean(method.send) !== (call.amount !== undefined)) return undefined

    const prefix = `c${index}.`
    params.append(`${prefix}realm`, realm)
    params.append(`${prefix}func`, call.method)
    method.params.forEach((name, argIndex) => params.append(`${prefix}${name}`, call.args[argIndex]))
    if (call.amount !== undefined) params.append(`${prefix}send`, `${call.amount}${call.denom ?? 'ugnot'}`)
  }
  if (options.signer && isAddress(options.signer)) params.append('signer', options.signer)

  try {
    parseSignBatchParams(params)
  } catch {
    return undefined
  }
  return `${(options.base ?? SITE_URL).replace(/\/+$/, '')}${SIGN_PATH}?${params}`
}

/** Validates sign link parameters and rebuilds the call. Throws a message a person can act on. */
export function parseSignParams(params: URLSearchParams): SignRequest {
  const release = params.get('release')
  if (!isSignRelease(release)) {
    throw new Error(`This link is for a release the sign page does not support. Supported: ${SIGN_RELEASES.join(', ')}.`)
  }
  const realm = params.get('realm')
  if (!isSignRealm(realm)) throw new Error('This link does not name an Earmarked realm.')
  const resolvedRealm = realmPath(release, realm)
  if (!resolvedRealm) throw new Error(`Realm ${realm} is not available on release ${release}.`)
  const func = params.get('func') ?? ''
  const method = Object.hasOwn(SIGNABLE_METHODS[realm], func) ? SIGNABLE_METHODS[realm][func] : undefined
  if (!method || (method.minRelease === '6' && !hasOpenFunding(release))) {
    throw new Error(`${func || 'This action'} cannot be signed from a link. Open the fund in Earmarked instead.`)
  }

  for (const key of new Set(params.keys())) {
    if (params.getAll(key).length > 1) throw new Error(`The link repeats ${key}.`)
    if (!RESERVED_PARAMS.has(key) && !method.params.includes(key)) throw new Error(`The link has an unexpected value: ${key}.`)
  }

  const values: Record<string, string> = {}
  for (const name of method.params) {
    const value = params.get(name)
    if (value === null) throw new Error(`The link is missing ${name}.`)
    checkValue(name, value, release, func)
    values[name] = value
  }
  validateMethodInvariants(realm, func, values)

  const sendValue = params.get('send')
  if (method.send && sendValue === null) throw new Error(`${func} needs a deposit amount (send).`)
  if (!method.send && sendValue !== null) throw new Error(`${func} cannot attach coins.`)
  const send = sendValue === null ? undefined : checkSend(sendValue)

  const signerValue = params.get('signer')
  if (signerValue !== null && !isAddress(signerValue)) throw new Error('signer must be a g1 address.')

  const call: Call = {
    realm: resolvedRealm,
    method: func,
    args: method.params.map((name) => values[name]),
    ...(send && { amount: send.amount, denom: send.denom }),
    release,
    ...(values.programID !== undefined && { program: values.programID }),
  }
  return { call, realm, method, values, ...(signerValue !== null && { signer: signerValue }) }
}

/** Validates a multi-message batch sign link and rebuilds every call through parseSignParams. */
export function parseSignBatchParams(params: URLSearchParams): SignBatchRequest {
  const release = params.get('release')
  if (!isSignRelease(release)) {
    throw new Error(`This link is for a release the sign page does not support. Supported: ${SIGN_RELEASES.join(', ')}.`)
  }
  const rawCount = params.get('count') ?? ''
  if (!/^[1-9][0-9]*$/.test(rawCount)) {
    throw new Error(`Batch links must set count between 2 and ${MAX_BATCH_CALLS}.`)
  }
  const count = Number(rawCount)
  if (count < 2 || count > MAX_BATCH_CALLS) {
    throw new Error(`Batch links must include between 2 and ${MAX_BATCH_CALLS} messages.`)
  }

  const signerValue = params.get('signer')
  if (signerValue !== null && !isAddress(signerValue)) throw new Error('signer must be a g1 address.')

  const buckets = Array.from({ length: count }, () => new URLSearchParams({ release }))
  for (const key of new Set(params.keys())) {
    if (params.getAll(key).length > 1) throw new Error(`The link repeats ${key}.`)
    if (BATCH_TOP_LEVEL_PARAMS.has(key)) continue
    const match = /^c(0|[1-9][0-9]*)\.([A-Za-z0-9_]+)$/.exec(key)
    if (!match) throw new Error(`The link has an unexpected value: ${key}.`)
    const index = Number(match[1])
    const subKey = match[2]
    if (index < 0 || index >= count) throw new Error(`Message index c${index} is out of range for count ${count}.`)
    if (subKey === 'release' || subKey === 'signer') {
      throw new Error(`Message c${index} cannot override ${subKey}.`)
    }
    buckets[index].append(subKey, params.get(key)!)
  }

  const requests = buckets.map((subParams, index) => {
    try {
      return parseSignParams(subParams)
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'invalid call'
      throw new Error(`Message ${index + 1}: ${detail}`)
    }
  })

  return {
    release,
    requests,
    calls: requests.map((request) => request.call),
    ...(signerValue !== null && { signer: signerValue }),
  }
}

/** Parses either a single-call or multi-message batch sign link. */
export function parseSignPayload(params: URLSearchParams): SignPayload {
  if (params.has('count')) {
    return { kind: 'batch', batch: parseSignBatchParams(params) }
  }
  return { kind: 'single', request: parseSignParams(params) }
}

/**
 * A plain-English summary of a validated request. `amount` formats raw asset units; pass the
 * fund's asset formatter when it is known.
 */
export function describeSignRequest(
  { call, values }: Pick<SignRequest, 'call' | 'values'>,
  amount: (raw: string) => string = (raw) => `${raw} raw units`,
): string {
  const fund = `Fund #${values.programID}`
  const team = values.lane !== undefined ? `team “${values.lane}”` : ''
  const request = `request #${values.itemID} in ${team} of ${fund}`
  const deposit = call.amount !== undefined ? amount(call.amount) : ''
  const note = (label: string, text: string | undefined) => (text ? ` ${label}: “${text}”.` : '')
  const bucket = (earmark: string | undefined) => (earmark ? `team “${earmark}”` : 'the general fund')

  switch (call.method) {
    case 'CreateProgram':
      return `Create fund${values.title ? ` “${values.title}”` : ''} with a ${amount(values.reserveFloor)} reserve floor.`
    case 'AddPolicy':
      return `Add ${team} to ${fund} (up to ${amount(values.itemCap)} per request, ${amount(values.periodCap)} per period${values.canBreachFloor === 'true' ? ', may use reserve floor' : ''}).`
    case 'Open':
      return `Open ${fund} with a first deposit of ${deposit}.`
    case 'Fund':
      return `Deposit ${deposit} into ${fund}, ${values.earmark ? `earmarked for team “${values.earmark}”` : 'general fund'}.`
    case 'Withdraw':
      return `Withdraw the approved payout for ${request}.`
    case 'Redeem':
      return `Take your donor refund from ${bucket(values.earmark)} of ${fund}.`
    case 'Expire':
      return `Expire ${request} after its deadline, so its hold is released.`
    case 'FinalizeClose':
      return `Finalize the close of ${fund}.`
    case 'ExecuteReserveFloor':
      return `Apply the queued reserve floor change in ${fund}.`
    case 'ExecutePolicyCaps':
      return `Apply the queued limit change for ${team} in ${fund}.`
    case 'ExecuteUnfreezeLane':
      return `Unfreeze ${team} in ${fund} now that its waiting period has passed.`
    case 'ExecuteAddPolicy':
      return `Add the queued ${team} to ${fund}.`
    case 'FreezeLane':
      return `Freeze ${team} in ${fund}. It cannot spend until it is unfrozen.`
    case 'SubmitMilestone':
    case 'SubmitExpense':
    case 'Propose':
    case 'Submit':
      return `Ask ${team} of ${fund} to pay ${amount(values.amount)} to ${values.recipient}, holding it for up to ${values.holdBlocks} blocks.${note('Memo', values.memo)}`
    case 'Vote':
    case 'Decide':
    case 'Review':
      return `${values.approve === 'true' ? 'Approve' : 'Reject'} ${request}.`
    case 'DecidePartial':
    case 'ReviewPartial':
      return `Approve ${amount(values.amount)} of ${request}.${note('Reason', values.reason)}`
    case 'Veto':
      return `Veto ${request}.${note('Reason', values.reason)}`
    case 'Settle':
      return `Settle ${request} now that its challenge window passed without a veto.`
    case 'ResolveDeadlock':
      return `Resolve the deadlocked ${request}.`
    case 'CancelMilestone':
    case 'CancelExpense':
    case 'CancelProposal':
    case 'Cancel':
      return `Cancel ${request}.`
    case 'ExecuteLimits':
      return `Apply the queued approval limits for ${team} in ${fund}.`
    case 'RegisterFromRegistry':
      return `Register grc20reg token “${values.regKey}” in the ${releasePlace(call.release)} treasury.`
    case 'Sweep':
      return `Sweep waiting coins into ${bucket(values.earmark)} of ${fund}, or back to ${values.refundTo} if it no longer takes deposits.`
    case 'Return':
      return `Return the deposit address's pro-rata share from ${bucket(values.earmark)} of ${fund} to ${values.refundTo}.`
    case 'Rescue':
      return `Rescue ${values.denom} from the deposit address for ${bucket(values.earmark)} of ${fund} to ${values.refundTo}.`
    case 'Configure': {
      if (values.approversCSV !== undefined) {
        const count = values.approversCSV.split(',').length
        return `Configure stipends team “${values.lane}” in ${fund} (${values.quorum} of ${count} approvers agree to each schedule).`
      }
      if (values.maxOpen !== undefined) {
        return `Configure open grants committee for ${team} in ${fund} (quorum ${values.quorum}, max ${values.maxOpen} open).`
      }
      if (values.clerk !== undefined) {
        return `Configure reimbursements team “${values.lane}” in ${fund} (finance approver decides expenses).`
      }
      if (values.coordinator !== undefined) {
        const count = values.reviewersCSV.split(',').length
        return `Configure maintenance team “${values.lane}” in ${fund} (${values.quorum} of ${count} reviewers).`
      }
      if (values.pettyApprover !== undefined) {
        const count = values.reviewersCSV.split(',').length
        return `Configure 3-tier operations team “${values.lane}” in ${fund} (limits ${amount(values.pettyLimit)} / ${amount(values.standardLimit)}, ${values.quorum} of ${count} reviewers).`
      }
      if (values.proposer !== undefined) {
        return `Configure guarded team “${values.lane}” in ${fund} (2 guardians, ${values.challengeBlocks}-block review window).`
      }
      return `Configure ${team} in ${fund}.`
    }
    case 'Apply':
      return `Apply to ${team} of ${fund} for ${amount(values.amount)} with a ${values.holdBlocks}-block review window.${note('Memo', values.memo)}`
    case 'Approve':
      return `Approve grant application #${values.itemID} in ${team} of ${fund}.`
    case 'ApprovePartial':
      return `Approve ${amount(values.amount)} of grant application #${values.itemID} in ${team} of ${fund}.${note('Reason', values.reason)}`
    case 'Reject':
      return `Reject grant application #${values.itemID} in ${team} of ${fund}.${note('Reason', values.reason)}`
    case 'CancelApplication':
      return `Cancel grant application #${values.itemID} in ${team} of ${fund}.`
    case 'ProposeSchedule':
    {
      const approx = formatBlocksDuration(values.everyBlocks, call.release)
      const every = `${formatAmount(values.everyBlocks)} blocks${approx ? ` (${approx})` : ''}`
      const times = values.payments === '1' ? 'once' : `${values.payments} times`
      return `Propose paying ${values.recipient} ${amount(values.amountPerPayment)} every ${every}, ${times}, from ${team} of ${fund}.${note('Memo', values.memo)}`
    }
    case 'ApproveSchedule':
      return `Approve recurring payment schedule #${values.scheduleID} in ${team} of ${fund}.`
    case 'RejectSchedule':
      return `Reject recurring payment schedule #${values.scheduleID} in ${team} of ${fund}.`
    case 'PayDue':
      return `Run the next payment on schedule #${values.scheduleID} in ${team} of ${fund}. Anyone may do this once it is due; the payee then withdraws it.`
    case 'StopSchedule':
      return `Stop schedule #${values.scheduleID} in ${team} of ${fund} so no further payments run.${note('Reason', values.reason)}`
    case 'RotateReviewer':
      return `Replace reviewer ${Number(values.index) + 1} (seat index ${values.index}) in ${team} of ${fund} with ${values.newReviewer}.`
    default:
      return `Call ${call.method} on ${call.realm}.`
  }
}

/** A plain-English headline for a multi-message batch sign link. */
export function describeSignBatch(
  batch: Pick<SignBatchRequest, 'requests'>,
  amount: (raw: string) => string = (raw) => `${raw} raw units`,
): string {
  const first = batch.requests[0]
  if (first?.realm === 'treasury' && first.call.method === 'CreateProgram') {
    const title = first.values.title ? `“${first.values.title}”` : 'a new fund'
    const addedTeams = batch.requests.filter((entry) => entry.realm === 'treasury' && entry.call.method === 'AddPolicy')
    const openReq = batch.requests.find((entry) => entry.realm === 'treasury' && entry.call.method === 'Open')
    const predictedId = addedTeams[0]?.values.programID ?? openReq?.values.programID
    const idLabel = predictedId ? ` (Fund #${predictedId})` : ''
    const teamWord = addedTeams.length === 1 ? '1 team' : `${addedTeams.length} teams`
    if (openReq && openReq.call.amount !== undefined) {
      return `Create and open ${title}${idLabel} with ${teamWord} and ${amount(openReq.call.amount)} in one signature.`
    }
    return `Create ${title}${idLabel} with ${teamWord} in one signature.`
  }
  return `Sign ${batch.requests.length} Earmarked actions in one transaction.`
}
