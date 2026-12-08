import { isBankDenom } from './assets'
import { hasOpenFunding, isNonNegativeInt64, isPolicyLane, isPositiveInt64, realms, SITE_URL, type Release } from './budget'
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
export const SIGN_RELEASES = ['5', '6'] as const satisfies readonly Release[]
export type SignRelease = (typeof SIGN_RELEASES)[number]

export const SIGN_REALMS = ['treasury', 'maintenance', 'reimbursements', 'optimistic', 'escalation', 'deposit', 'openGrants'] as const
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

export const SIGNABLE_METHODS: Record<SignRealm, Record<string, SignMethod>> = {
  treasury: {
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
    SubmitMilestone: { params: submit, group: 'request' },
    Vote: { params: vote, group: 'review' },
    ResolveDeadlock: { params: item, group: 'keeper' },
    CancelMilestone: { params: item, group: 'request' },
  },
  reimbursements: {
    SubmitExpense: { params: submit, group: 'request' },
    Decide: { params: vote, group: 'review' },
    DecidePartial: { params: partial, group: 'review' },
    CancelExpense: { params: item, group: 'request' },
  },
  optimistic: {
    Propose: { params: submit, group: 'request' },
    Veto: { params: ['programID', 'lane', 'itemID', 'reason'], group: 'review' },
    Settle: { params: item, group: 'keeper' },
    CancelProposal: { params: item, group: 'request' },
  },
  escalation: {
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
}

/** Link parameters that are not Gno arguments. */
const RESERVED_PARAMS = new Set(['release', 'realm', 'func', 'send', 'signer'])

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
      if (!isPositiveInt64(value)) throw new Error(`${name} must be a positive whole number.`)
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
    case 'recipient':
    case 'newReviewer':
      if (!isAddress(value)) throw new Error(`${name} must be a g1 address.`)
      return
    case 'refundTo': {
      const err = hasOpenFunding(release) ? validateRefundAddress(value, release) : (!isAddress(value) ? 'refundTo must be a g1 address.' : undefined)
      if (err) throw new Error(err)
      return
    }
    case 'reviewersCSV': {
      const list = value.split(',').map((entry) => entry.trim())
      if (list.length < 1 || list.length > 7 || !list.every(isAddress) || new Set(list).size !== list.length) {
        throw new Error('reviewersCSV must be 1 to 7 distinct g1 addresses separated by commas.')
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
      if (value !== 'true' && value !== 'false') throw new Error('approve must be true or false.')
      return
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
  if (realm === 'openGrants' && func === 'Configure') {
    const reviewerCount = values.reviewersCSV.split(',').length
    const quorum = Number(values.quorum)
    if (quorum < 1 || quorum > reviewerCount) {
      throw new Error(`quorum must be between 1 and the reviewer count (${reviewerCount}).`)
    }
  }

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
      return `Register grc20reg token “${values.regKey}” in the release ${call.release} treasury.`
    case 'Sweep':
      return `Sweep waiting coins into ${bucket(values.earmark)} of ${fund}, or back to ${values.refundTo} if it no longer takes deposits.`
    case 'Return':
      return `Return the deposit address's pro-rata share from ${bucket(values.earmark)} of ${fund} to ${values.refundTo}.`
    case 'Rescue':
      return `Rescue ${values.denom} from the deposit address for ${bucket(values.earmark)} of ${fund} to ${values.refundTo}.`
    case 'Configure':
      return `Configure open grants committee for ${team} in ${fund} (quorum ${values.quorum}, max ${values.maxOpen} open).`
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
    case 'RotateReviewer':
      return `Replace reviewer ${Number(values.index) + 1} (seat index ${values.index}) in ${team} of ${fund} with ${values.newReviewer}.`
    default:
      return `Call ${call.method} on ${call.realm}.`
  }
}
