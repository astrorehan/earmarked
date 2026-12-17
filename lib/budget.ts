import { NETWORKS, type Network } from './network'

export const ADENA_URL = 'https://www.adena.app/'
export const REPO_URL = 'https://github.com/astrorehan/earmarked'
export const SITE_URL = 'https://earmarked.space'
export const DOCS_HOST = 'docs.earmarked.space'
export const DOCS_URL = `https://${DOCS_HOST}`
export const MAX_INT64 = 9_223_372_036_854_775_807n
export const MAX_SCHEDULE_BLOCKS = '2147483647'
export const MAX_POLICIES = 8
export const PAGE_SIZE = 6
/** Recent funds discovered per request. The inbox also checks the currently open fund. */
export const MAX_WALLET_FUNDS = 12

// Releases 1-4 live under the original deployer. Releases 5 and 6 moved to a new deployer and the product name.
// Releases 1-6 run on the Onyx testnet. "mainnet" is release 6's code deployed on Gno.land mainnet under the same paths.
const legacyNamespace = 'gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget'
const earmarkedNamespace = 'gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked'
/** The pure package every earmarked release imports. Releases 5 and 6 share it. */
export const BUDGET_PACKAGE = 'gno.land/p/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/budget/v4'
export const RELEASES = ['1', '2', '3', '4', '5', '6', 'mainnet'] as const
/** Where a fund lives: a release on the Onyx testnet ('1'-'6'), or release 6 on Gno.land mainnet ('mainnet'). */
export type Release = (typeof RELEASES)[number]
export type DynamicRelease = '3' | '4' | '5' | '6' | 'mainnet'
export type MultiAssetRelease = '4' | '5' | '6' | 'mainnet'
/** Releases with earmark buckets, pro-rata Redeem, escalation and the AI agent team. */
export type EarmarkRelease = '5' | '6' | 'mainnet'
/** Release 6 adds plain-transfer deposit addresses (deposit/v6) and open applications (open_grants/v6). */
export type OpenRelease = '6' | 'mainnet'
/** The contract version a release runs: mainnet runs release 6's packages. */
export type Version = Exclude<Release, 'mainnet'>
/** The release on Onyx whose code mainnet runs. */
export const MAINNET_VERSION = '6' satisfies Version
const configuredRelease = process.env.NEXT_PUBLIC_SHARED_BUDGET_RELEASE
/** New funds, the lobby and links without a fund open here. */
export const CURRENT_RELEASE: Release = isRelease(configuredRelease) ? configuredRelease : 'mainnet'
/** The newest release on the testnet, where free test GNOT lets anyone try every feature. */
export const TESTNET_RELEASE = '6' satisfies Version
/**
 * A link that names a fund but no release was made before mainnet, when every fund lived on Onyx release 6. It keeps
 * opening that fund.
 */
export const LEGACY_LINK_RELEASE = '6' satisfies Version

export function versionOf(release: Release): Version {
  return release === 'mainnet' ? MAINNET_VERSION : release
}

export function networkOf(release: Release): Network {
  return release === 'mainnet' ? NETWORKS.mainnet : NETWORKS.testnet
}

/** The chain's own name for short sentences: "Gno.land" for mainnet funds, "Onyx" for testnet funds. */
export function chainName(release: Release) {
  return networkOf(release).short
}

export function isMainnet(release: Release) {
  return release === 'mainnet'
}

/** Short label for a fund's release: "Mainnet" or "Testnet v6". */
export function releaseLabel(release: Release) {
  return release === 'mainnet' ? 'Mainnet' : `Testnet v${release}`
}

/** A compact tag for a fund's release in labels and file names: "mainnet" or "v6". */
export function releaseTag(release: Release) {
  return release === 'mainnet' ? 'mainnet' : `v${release}`
}

/** Where a fund lives, for sentences: "Gno.land mainnet" or "Onyx testnet (release 6)". */
export function releasePlace(release: Release) {
  return release === 'mainnet' ? NETWORKS.mainnet.name : `${NETWORKS.testnet.name} (release ${release})`
}

export function hasDynamicLanes(release: Release): release is DynamicRelease {
  return release === '3' || release === '4' || release === '5' || release === '6' || release === 'mainnet'
}

export function hasMultiAsset(release: Release): release is MultiAssetRelease {
  return release === '4' || release === '5' || release === '6' || release === 'mainnet'
}

export function hasEarmarks(release: Release): release is EarmarkRelease {
  return release === '5' || release === '6' || release === 'mainnet'
}

/** Release 6: deposit addresses, open grant applications and grc20reg tokens. */
export function hasOpenFunding(release: Release): release is OpenRelease {
  return release === '6' || release === 'mainnet'
}

type RealmPaths = {
  treasury: string
  maintenance: string
  reimbursements: string
  optimistic?: string
  escalation?: string
  deposit?: string
  openGrants?: string
  stipends?: string
}

export function realms(release: OpenRelease): RealmPaths & { optimistic: string; escalation: string; deposit: string; openGrants: string; stipends: string }
export function realms(release: EarmarkRelease): RealmPaths & { optimistic: string; escalation: string }
export function realms(release: DynamicRelease): RealmPaths & { optimistic: string }
export function realms(release: Release): RealmPaths
export function realms(release: Release): RealmPaths {
  const namespace = hasEarmarks(release) ? earmarkedNamespace : legacyNamespace
  const version = versionOf(release)
  return {
    treasury: `${namespace}/treasury/v${version}`,
    maintenance: `${namespace}/maintenance/v${version}`,
    reimbursements: `${namespace}/reimbursements/v${version}`,
    ...(hasDynamicLanes(release) && { optimistic: `${namespace}/optimistic/v${version}` }),
    ...(hasEarmarks(release) && { escalation: `${namespace}/escalation/v${version}` }),
    ...(hasOpenFunding(release) && {
      deposit: `${namespace}/deposit/v${version}`,
      openGrants: `${namespace}/open_grants/v${version}`,
      // Added to release 6 later, as a new team rule that plugs into treasury/v6 unchanged.
      stipends: `${namespace}/stipends/v${version}`,
    }),
  }
}

export const LANES = ['maintenance', 'reimbursements'] as const
export type Lane = (typeof LANES)[number]
export type PolicyLane = string
export type PolicyKind = Lane | 'optimistic' | 'escalation' | 'open_grants' | 'stipends' | 'custom'
export const POLICIES = {
  maintenance: {
    title: 'Maintenance',
    item: 'Milestone',
    rule: '2 of 3 approvers say yes',
    color: 'violet',
  },
  reimbursements: {
    title: 'Reimbursements',
    item: 'Expense',
    rule: 'The finance approver decides',
    color: 'amber',
  },
} as const

export function knownPolicyKind(release: Release, lane: PolicyLane, path: string): PolicyKind {
  if (!hasDynamicLanes(release)) return isLane(lane) ? lane : 'custom'
  const paths = realms(release)
  if (path === paths.maintenance) return 'maintenance'
  if (path === paths.reimbursements) return 'reimbursements'
  if (release === '4' && path === paths.reimbursements.replace('/v4', '/v5')) return 'reimbursements'
  if (path === paths.optimistic) return 'optimistic'
  if (paths.escalation && path === paths.escalation) return 'escalation'
  if (paths.openGrants && path === paths.openGrants) return 'open_grants'
  if (paths.stipends && path === paths.stipends) return 'stipends'
  return 'custom'
}

export function policyInfo(lane: PolicyLane, kind: PolicyKind = isLane(lane) ? lane : 'custom') {
  const title = lane.replace(/(?:^|[-_])[a-z]/g, (part) => `${part.length > 1 ? ' ' : ''}${part.at(-1)!.toUpperCase()}`)
  if (isLane(kind)) return { ...POLICIES[kind], title }
  if (kind === 'optimistic') {
    return { title, item: 'Proposal', rule: 'Paid unless a guardian blocks it in time', color: 'green' }
  }
  if (kind === 'escalation') {
    return { title, item: 'Request', rule: '3-tier approval by amount', color: 'teal' }
  }
  if (kind === 'open_grants') {
    return {
      title: lane === 'open_grants' ? 'Open grants' : title,
      item: 'Application',
      rule: 'Anyone applies; a review committee decides, and nobody reviews their own',
      color: 'indigo',
    }
  }
  if (kind === 'stipends') {
    return {
      title,
      item: 'Payment',
      rule: 'Approved once, then paid on schedule; anyone can run a due payment',
      color: 'teal',
    }
  }
  return { title, item: 'Reservation', rule: 'Its own custom rule', color: 'slate' }
}

export type Ledger = {
  funded: string
  available: string
  reserved: string
  claimable: string
  paid: string
}

export type Bucket = {
  earmark: string
  balance: Ledger
  contributed: string
  donors: number
  refunded: string
  lapsed: string
  redeemable: boolean
}

export type PendingPolicy = {
  lane: PolicyLane
  path: string
  periodCap: string
  itemCap: string
  canBreachFloor: boolean
  eta: string
}

export type Policy = {
  lane?: PolicyLane
  path: string
  address?: string
  registered: boolean
  periodCap: string
  itemCap: string
  canBreachFloor?: boolean
  used: string
  pendingPeriodCap?: string
  pendingItemCap?: string
  pendingCapsETA?: string
  frozen?: boolean
  pendingUnfreezeETA?: string
  retired?: boolean
  earmark?: Bucket
}

export type LanePolicy = Policy & { lane: PolicyLane }

export type ProgramStatus = 'draft' | 'active' | 'issuance_closed' | 'closed'
export type ItemStatus = 'reserved' | 'approved' | 'rejected' | 'expired' | 'canceled'

export type Program = {
  id: string
  release: Release
  title?: string
  sponsor: string
  pendingSponsor?: string
  sponsorRealm?: string
  status: ProgramStatus
  asset?: string
  assetSymbol?: string
  assetDecimals?: number
  govDelay?: string
  reserveFloor?: string
  pendingFloor?: string
  pendingFloorETA?: string
  startHeight: string
  issueEndHeight: string
  issueClosedHeight?: string
  issueBlocks?: string
  periodBlocks: string
  maxHoldBlocks: string
  period: string
  closedHeight?: string
  closedPeriod?: string
  pruned?: boolean
  activeReservations: string
  balance: Ledger
  policies: Record<PolicyLane, Policy>
  policyList?: LanePolicy[]
  general?: Bucket
  pendingPolicies?: PendingPolicy[]
  unpaidClaims?: string
}

export function programPolicies(program: Program): LanePolicy[] {
  if (program.policyList) return program.policyList
  if (hasDynamicLanes(program.release)) return Object.entries(program.policies).map(([lane, policy]) => ({ ...policy, lane }))
  return LANES.map((lane) => ({ ...program.policies[lane], lane }))
}

export function findPolicy(program: Program, lane: PolicyLane): Policy | undefined {
  if (program.policyList) return program.policyList.find((policy) => policy.lane === lane)
  if (hasDynamicLanes(program.release)) return Object.hasOwn(program.policies, lane) ? program.policies[lane] : undefined
  return isLane(lane) ? program.policies[lane] : undefined
}

export function canOpenProgram(program: Program) {
  const policies = programPolicies(program)
  return program.status === 'draft' && policies.length > 0 && policies.every((policy) => policy.registered)
}

export type Reservation = {
  id: string
  lane: PolicyLane
  recipient: string
  amount: string
  status: ItemStatus
  period: string
  deadline: string
  memo?: string
  canExpire: boolean
  paid: boolean
  requested?: string
  fromEarmark?: string
  fromGeneral?: string
  note?: string
  /** Release 5 optimistic items: the block their guardian review window ends; after it anyone can settle. */
  challengeEnd?: string
}

const STATUS_ORDER: Record<ItemStatus, number> = { reserved: 0, approved: 1, rejected: 2, expired: 3, canceled: 4 }

/** The order of a list of requests: what still needs someone first, then the newest. */
export function compareRequests(a: Reservation, b: Reservation) {
  return STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || Number(a.paid) - Number(b.paid) || Number(BigInt(b.id) - BigInt(a.id))
}

/** True once an open optimistic item's review window has ended and anyone may settle it. */
export function isSettleReady(item: Pick<Reservation, 'status' | 'canExpire' | 'challengeEnd'>, height: string) {
  return Boolean(
    item.status === 'reserved' && !item.canExpire && item.challengeEnd && height !== '0' &&
      BigInt(height) >= BigInt(item.challengeEnd),
  )
}

export type Stake = {
  earmark: string
  contributed: string
  shareBps: number
  estimate: string
  redeemed: string
  redeemable: boolean
}

export type DonorReceipt = {
  donor: string
  stakes: Stake[]
}

export type DonorEntry = {
  donor: string
  contributed: string
  redeemed: string
}

export type DonorListPage = {
  earmark: string
  donors: DonorEntry[]
  next: number | null
}

export type EscalationLimits = {
  pettyLimit: string
  standardLimit: string
  pendingPetty: string
  pendingStandard: string
  pendingETA: string
  /** Who queued the pending change. ExecuteLimits refuses it once the sponsor has changed. */
  pendingBy?: string
}

export type Claim = Pick<Reservation, 'recipient' | 'amount' | 'paid'>

export type PolicyDetails = {
  submitter: string
  reviewers: string[]
  quorum?: number
  kind?: PolicyKind
  challengeBlocks?: string
  guardians?: string[]
  pettyApprover?: string
  financeOfficer?: string
  limits?: EscalationLimits
  /** Open grants (v6): maximum open applications allowed in this lane at once (1..50). */
  maxOpen?: number
  /** Open grants (v6): maximum review window in blocks an application may request. */
  maxHoldBlocks?: string
  /** Open grants (v6): currently open application item IDs. */
  openApplications?: string[]
  /** Stipends (v6): the newest recurring payment schedules, newest first. */
  schedules?: StipendSchedule[]
  /** Stipends (v6): how many schedules this team has ever had. */
  scheduleCount?: string
  /** Stipends (v6): the schedule records were cleared after the fund closed. */
  schedulesPruned?: boolean
}

export const STIPEND_STATUSES = ['pending', 'active', 'completed', 'stopped', 'rejected'] as const
export type StipendStatus = typeof STIPEND_STATUSES[number]

/** One recurring payment schedule on stipends/v6, as GetSchedule reports it. */
export type StipendSchedule = {
  id: string
  proposer: string
  recipient: string
  /** Amount of each payment, in the fund's asset units. */
  amount: string
  everyBlocks: string
  totalPayments: string
  paidCount: string
  approvedHeight: string
  /** Block at which the next payment can run; 0 once the schedule is closed. */
  nextDueHeight: string
  dueNow: boolean
  status: StipendStatus
  memo: string
  /** One entry per approver seat: '', 'approved' or 'rejected'. */
  votes: string[]
  voters: string[]
  stoppedBy: string
  stopReason: string
  lastItemId: string
  paidItems: string[]
}

/** Most schedules the app reads per stipends team (newest first). */
export const STIPEND_SCHEDULE_LIMIT = 25
export type ProgramRoles = Partial<Record<PolicyLane, PolicyDetails>>

export function policyApprovers(roles?: PolicyDetails): string[] {
  if (!roles) return []
  const list = [
    ...(roles.guardians ?? roles.reviewers),
    ...(roles.pettyApprover ? [roles.pettyApprover] : []),
    ...(roles.financeOfficer ? [roles.financeOfficer] : []),
  ]
  return [...new Set(list.filter(Boolean))]
}

export type ItemDetails = {
  evidence: string
  submittedBy?: string
  applicant?: string
  votes: string[]
  voters?: string[]
  amounts?: string[]
  reasons?: string[]
  challengeEnd?: string
  vetoedBy?: string
  vetoReason?: string
  settled?: boolean
  approvedAmount?: string
  reason?: string
  tier?: number
  exposure?: string
  financeVote?: string
  financeVoter?: string
}

/** One request with everything that was decided about it. */
export type RequestDetails = ItemDetails & { reservation: Reservation }

export type DepositState = 'fund' | 'wait' | 'refund'

export type DepositView = {
  address: string
  subpath: string
  asset: string
  waiting: string
  state: DepositState
  reason: string
  contributed: string
  redeemed: string
  redeemable: boolean
}

export const SPEND_CONSTRAINTS = [
  'item_cap',
  'period_cap',
  'shared_balance',
  'reserve_floor',
  'earmarked_elsewhere',
  'lane_frozen',
  'lane_retired',
  'exit_window',
] as const
export type SpendConstraint = (typeof SPEND_CONSTRAINTS)[number]
export type SpendCheckResult = {
  allowed: boolean
  amount: string
  available?: string
  maxAllowed: string
  shortfall: string
  bindingConstraint: SpendConstraint | ''
  itemRoom: string
  periodRoom: string
  poolRoom: string
  earmarkRoom?: string
  generalRoom?: string
  elsewhereEarmarked?: string
  /** Program period that CheckSpend evaluated, read in the same evaluation. */
  period?: string
  /** Block height of the evaluation, omitted when Onyx could not confirm it. */
  height?: string
}
export const ITEM_FILTERS = [
  'all',
  'pending',
  'review',
  'expiring',
  'claimable',
  'mine',
  'paid',
  'closed',
] as const
export type ItemFilter = (typeof ITEM_FILTERS)[number]
export type ActivityPage = { items: Reservation[]; next: number | null }
export type Workspace = {
  height: string
  program: Program
  refund: Claim | null
  activity: Record<PolicyLane, ActivityPage>
}
/** A fund with the people of every team that is set up, so one answer can draw a whole fund page. */
export type Fund = Workspace & { roles: ProgramRoles; rolesError?: string }

export type ProgramSummary = Pick<
  Program,
  'id' | 'release' | 'title' | 'status' | 'sponsor' | 'balance' | 'pruned' | 'asset' | 'assetSymbol' | 'assetDecimals'
>
export type Directory = { programs: ProgramSummary[]; next: string | null }
export type Cursor = { height: number; index: number }
export type WalletPrograms = { ids: string[]; next: Cursor | null }
/**
 * What a period report can say about usage.
 * - recorded: at least one lane charged usage to the period.
 * - empty: the period exists and no lane charged usage to it.
 * - future: the program has not reached the period yet.
 * - pruned: PruneClosed cleared the usage records, so usage is unknown (Onyx reads it as zero).
 */
export type PeriodStatus = 'recorded' | 'empty' | 'future' | 'pruned'
/**
 * Which cap a lane row reports.
 * - fixed: the release cannot change caps after a lane is added, so the current cap applied all period.
 * - applied: the cap history shows one cap for the whole period; periodCap is that cap.
 * - changed: the cap changed during the period; periodCap applied at its start and capChanges lists the rest.
 * - current: the cap history is unavailable, so periodCap is the lane's current cap.
 */
export type CapBasis = 'fixed' | 'applied' | 'changed' | 'current'
export type CapChange = { height: string; periodCap: string }
export type LaneUsage = {
  lane: PolicyLane
  /** Omitted when the status is future or pruned. */
  used?: string
  periodCap: string
  capBasis: CapBasis
  capChanges?: CapChange[]
}
/** A lane cap set by PolicyAdded or PolicyCapsUpdated, in chain order. */
export type CapEvent = { height: number; index: number; lane: string; periodCap: string }

/**
 * Resolves the cap that governed one lane during [startHeight, endHeight) from the program's cap
 * history. An update in the period's first block counts as a change, because transactions earlier
 * in that block used the previous cap. A history whose last cap differs from the lane's current
 * cap is incomplete, so the row keeps the current cap.
 */
export function resolvePeriodCap(
  row: LaneUsage, events: CapEvent[], startHeight: string, endHeight: string,
): LaneUsage {
  const history = events.filter(({ lane }) => lane === row.lane)
  if (history.at(-1)?.periodCap !== row.periodCap) return { ...row, capBasis: 'current' }
  const start = Number(startHeight)
  const end = Number(endHeight)
  const before = history.filter(({ height }) => height < start).at(-1)
  const during = history.filter(({ height }) => height >= start && height < end)
  const initial = before ?? during.shift()
  if (!initial) return { ...row, capBasis: 'current' }
  const changes = during
    .filter(({ periodCap }, index) => periodCap !== (index ? during[index - 1].periodCap : initial.periodCap))
    .map(({ height, periodCap }) => ({ height: String(height), periodCap }))
  const { capChanges: _, ...rest } = row
  return changes.length
    ? { ...rest, periodCap: initial.periodCap, capBasis: 'changed', capChanges: changes }
    : { ...rest, periodCap: initial.periodCap, capBasis: 'applied' }
}

export type PeriodReport = {
  period: string
  currentPeriod: string
  /** First block of the period and the first block after it. */
  startHeight: string
  endHeight: string
  /** Block of the usage read, omitted when Onyx could not confirm it. */
  height?: string
  status: PeriodStatus
  lanes: LaneUsage[]
}
export type HistoryEvent = {
  type: string
  lane?: PolicyLane
  item?: string
  amount?: string
  period?: string
  actor?: string
  recipient?: string
  decision?: string
  earmark?: string
  requested?: string
  released?: string
  memo?: string
  note?: string
  reason?: string
  tier?: string
  exposure?: string
  asset?: string
}
export type HistoryTransaction = Cursor & { hash: string; events: HistoryEvent[] }
export type HistoryPage = {
  transactions: HistoryTransaction[]
  next: Cursor | null
  indexedHeight: number
}

export type ProofAttribute = { key: string; value: string }
export type ProofEvent = { type: string; pkg_path?: string; attrs: ProofAttribute[] }
export type ProofTransfer = {
  amount: string
  denom?: string
  sender?: string
  recipient?: string
  source: 'bank' | 'grc20' | 'ledger'
}
export type ProofDetails = {
  hash: string
  height: string
  status: 'success' | 'error'
  error?: string
  events: ProofEvent[]
  transfers: ProofTransfer[]
  rawRpcUrl: string
}

export const AMOUNT_STATES = {
  available: { label: 'Free to spend', color: 'green' },
  reserved: { label: 'Waiting for approval', color: 'violet' },
  claimable: { label: 'Ready to collect', color: 'amber' },
  paid: { label: 'Paid out', color: 'slate' },
} as const

export const STATUS_LABELS: Record<ProgramStatus | ItemStatus, string> = {
  draft: 'Draft',
  active: 'Active',
  issuance_closed: 'Not taking requests',
  closed: 'Closed',
  reserved: 'Reserved',
  approved: 'Approved',
  rejected: 'Rejected',
  expired: 'Expired',
  canceled: 'Canceled',
}

/**
 * The funds the Earmarked team runs, as `release:id`. Anyone can open a fund on the same realms and share a link
 * to it, so the app vouches only for these and labels every other fund a community fund. Each sponsor was checked
 * on chain: on Onyx the legacy deployer for versions 2-4 and the showcase sponsor for versions 5 and 6, and on
 * mainnet the same showcase sponsor (docs/evidence/mainnet.json).
 */
const OFFICIAL_FUNDS: ReadonlySet<string> = new Set([
  '2:1', '3:1', '3:2', '4:1', '5:1', '5:2', '5:3', '6:1', '6:2', '6:3', '6:4', '6:5', '6:6', '6:7',
  'mainnet:1', 'mainnet:2', 'mainnet:3', 'mainnet:4', 'mainnet:5',
])

export function isOfficialFund(release: Release, id: string) {
  return OFFICIAL_FUNDS.has(`${release}:${id}`)
}

type Showcases = Record<'live' | 'settled' | 'grants' | 'stipends' | 'govdao', { release: Release; program: string }>

/**
 * The showcases on Gno.land mainnet, run with real GNOT (docs/evidence/mainnet.json): Fund #1 takes requests through
 * judging, Fund #2 is an open micro-grants pool anyone can apply to, Fund #3 pays recurring stipends with a payment
 * due for anyone to run, Fund #4 ran its whole life and settled, and Fund #5 returned its unspent earmark to the
 * GovDAO treasury.
 */
export const SHOWCASES = {
  live: { release: 'mainnet', program: '1' },
  grants: { release: 'mainnet', program: '2' },
  stipends: { release: 'mainnet', program: '3' },
  settled: { release: 'mainnet', program: '4' },
  govdao: { release: 'mainnet', program: '5' },
} as const satisfies Showcases

/**
 * The same stories on the Onyx testnet, where they ran first (docs/evidence/release-6.json): Fund #3 still takes
 * requests, Fund #1 settled, Fund #4 is the grants pool, Fund #5 the GovDAO return and Fund #6 pays stipends. Release
 * 5 stays live as the fallback, with the same fund numbers.
 */
export const TESTNET_SHOWCASES = {
  live: { release: '6', program: '3' },
  settled: { release: '6', program: '1' },
  grants: { release: '6', program: '4' },
  stipends: { release: '6', program: '6' },
  govdao: { release: '6', program: '5' },
} as const satisfies Showcases

export function showcasesFor(release: Release): Showcases {
  return isMainnet(release) ? SHOWCASES : TESTNET_SHOWCASES
}

/** The fund a link without a fund number opens: the release's live showcase, or Fund #1 for an older release. */
export function defaultProgramFor(release: Release): string {
  // Onyx 5 has its own live fallback at #3. Its Fund #1 is settled.
  if (release === '5') return '3'
  const { live } = showcasesFor(release)
  return live.release === release ? live.program : '1'
}

/** The fund a link without a fund number opens in the current release. */
export const DEFAULT_PROGRAM: string = defaultProgramFor(CURRENT_RELEASE)

export const DEMO = {
  program: '1',
  release: '2',
  block: '1468630',
  balance: {
    funded: '1000000',
    available: '100000',
    reserved: '900000',
    claimable: '0',
    paid: '0',
  },
  maintenance: '600000',
  maintenanceItemCap: '600000',
  maintenancePeriodCap: '800000',
  reimbursements: '300000',
  reimbursementItemCap: '300000',
  reimbursementPeriodCap: '500000',
  fundingTx: 'c8820dd5b37a303036d3bfdbb5de58695059d8f991c51177f95200ad39381c39',
  maintenanceHoldTx: '7d0105a0ee7ae30fd00bd0f81b2626a0c2c0e337c617ef0c5f6f1653ba26e829',
  reserveTx: '4334e8a7ede6d75dc4bebe05075755fa27a171d95375aac83cd17b35347d6626',
  firstVoteTx: '348a5253b169cdd4f85f72af53b61f806334485d22fa746d0091b61be18aabee',
  quorumTx: '94cacd4b4ba151149f80d8e0e849c69324283e499b097b13e877104a5b8c394d',
  expenseDecisionTx: 'c0757c4392c6292ab6370ed0668e50c8cc38e68d497c18a14d2564097200558d',
  expensePayoutTx: '686c6ecc39747b81e07feffe3574432d0ab210250faefb0246cce97ba704b5d5',
  refundTx: '625265f51906ae01267e0e93c4d24afee25c8b0a0ae61a989743572b7601dd3d',
  payoutTx: '86eee10acbef572a56eccbe2c26b25aa6d98c4786bb515b762a231df6b90744f',
} as const

export const V3_DEMO = {
  program: '1',
  release: '3',
  title: 'Gno Core Q4 Shared Grant',
  reserveFloor: '100000',
  openTx: 'd9970ad9fec7f1c6a986b032bfcec0aa5256fe585519d87d4c9dbf9ce2e00088',
  milestoneHoldTx: 'f18755a2582f1721dd04c555508c8c4283e09fb23fe81b86ea2dbac9aa7208b0',
  firstVoteTx: 'fad9383a53f7bb1c34c93170acdae4140a25570acd6c52434462040ebb9b2147',
  expenseHoldTx: '9e36ad7b2294533681f2bb5dc3ce1acfdb18210927c376e1451f855af95f67df',
  expenseDecisionTx: 'a934280a4d1829e4bbc4b70a02035f6034c69405efea638297b4303b75e9e0e0',
  expensePayoutTx: 'f7a824d89ccb0297d45355b4b1efee8ba50f97d86e979f485d9d2b506fd6fd1e',
  program2: '2',
  deadlockTx: 'a4650a5a519b4a9444fe66f03525df7b303895de3fd2dc1c1b16ebf78d1720e4',
  vetoTx: 'c78bb482a04bd6247165e167bab32c41ceee060296508a36cebed1c090a3bbcb',
  settleTx: '4998242eb292a35cb0f4069ec88538e4b756f77c06280e0f19bb62506c3141d7',
  pruneTx: '0012baadaa51ed465e24c53600bc367e83c608ea98cc57f389fe85469ba2715e',
} as const

/** The keys a recorded check reads from its link. */
export const RECORDED_CHECK_KEYS = ['amount', 'lane', 'reserve', 'program', 'release', 'block'] as const

export function spendingCheckURL(amount: string, lane: Lane = 'reimbursements', protect = false) {
  const { program, release, block } = DEMO
  const params = new URLSearchParams({ program, release, block, amount })
  if (lane !== 'reimbursements') params.set('lane', lane)
  if (protect) params.set('reserve', '1')
  return `/check?${params}`
}

const numberFormat = new Intl.NumberFormat('en-US')

export function formatAmount(value: string) {
  return numberFormat.format(BigInt(value))
}

export function formatGnot(value: string) {
  const signed = BigInt(value)
  const amount = signed < 0n ? -signed : signed
  const whole = numberFormat.format(amount / 1_000_000n)
  const fraction = (amount % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '').padEnd(2, '0')
  return `${signed < 0n ? '−' : ''}${whole}.${fraction} GNOT`
}

export function parseGnotToUgnot(input: string): string | null {
  const value = input.trim()
  if (!/^[0-9]+(?:\.[0-9]{1,6})?$/.test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  return `${whole}${fraction.padEnd(6, '0')}`.replace(/^0+(?=\d)/, '')
}

/**
 * A typed amount with a comma is refused, never guessed: "0,10" is a tenth in much of the world and ten in the rest,
 * and reading it the wrong way moves a hundred times the money.
 */
export const AMOUNT_COMMA_MESSAGE = 'Use a dot for decimals and no commas, like 0.1 or 1500.'

/** A typed amount without its spaces, or null when it holds a comma (see AMOUNT_COMMA_MESSAGE). */
export function compactAmount(input: string): string | null {
  return input.includes(',') ? null : input.replace(/\s/g, '')
}

/** The measured seconds per block of the chain a release runs on. */
export function secondsPerBlock(release: Release) {
  return networkOf(release).secondsPerBlock
}

/** Whole blocks covering a duration in seconds at the release's chain pace, rounded up. */
export function blocksForSeconds(seconds: number, release: Release): string {
  return Math.max(1, Math.ceil(seconds / secondsPerBlock(release))).toString()
}

export function formatBlocksDuration(blocks: string, release: Release): string {
  if (!isNonNegativeInt64(blocks)) return ''
  const seconds = Number(blocks) * secondsPerBlock(release)
  if (seconds < 60) return `~${Math.round(seconds)} sec`
  if (seconds < 3_600) return `~${Math.round(seconds / 60)} min`
  if (seconds < 86_400) return `~${(seconds / 3_600).toFixed(1)} hours`
  return `~${(seconds / 86_400).toFixed(1)} days`
}

export function percentageOf(part: string, total: string) {
  const divisor = BigInt(total)
  if (divisor === 0n) return 0
  return Math.min(100, Number((BigInt(part) * 10_000n) / divisor) / 100)
}

export function shortenAddress(address: string) {
  return `${address.slice(0, 8)}…${address.slice(-5)}`
}

export function isPositiveInt64(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= MAX_INT64
}

export function isNonNegativeInt64(value: unknown): value is string {
  return value === '0' || isPositiveInt64(value)
}

export function isRelease(value: unknown): value is Release {
  return RELEASES.some((release) => release === value)
}

export function isRealmPath(value: string) {
  return (
    value.length <= 256 &&
    /^gno\.land\/r\/(?:[a-z][a-z0-9]*(?:_[a-z0-9]+)*\/){2,}v(?:0|[1-9][0-9]{0,18})$/.test(value) &&
    BigInt(value.split('/').at(-1)!.slice(1)) <= MAX_INT64
  )
}

export function isLane(value: unknown): value is Lane {
  return value === 'maintenance' || value === 'reimbursements'
}

const V5_RESERVED_LANES = new Set(['refund', 'period', 'check', 'donor', 'earmark', 'general', 'page'])

export function isPolicyLane(value: unknown, release?: Release): value is PolicyLane {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9_-]{0,31}$/.test(value)) return false
  if (release && hasEarmarks(release)) return !V5_RESERVED_LANES.has(value)
  return value !== 'refund' && value !== 'period' && value !== 'check'
}

/** True while an active fund's team has a queued limit change (from QueuePolicyCaps until executed or canceled). */
export function isExitWindowOpen(policy: Pick<Policy, 'pendingCapsETA'>, status: ProgramStatus = 'active') {
  return Boolean(status === 'active' && policy.pendingCapsETA && policy.pendingCapsETA !== '0')
}

export function isPolicyRealmPath(value: string) {
  const version = /^v(?:0|[1-9][0-9]*)$/
  const segments = value.slice('gno.land/r/'.length).split('/')
  return value.length <= 256 && value.startsWith('gno.land/r/') && segments.length >= 2 &&
    segments.every((part) => /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/.test(part)) &&
    version.test(segments.at(-1)!) && !version.test(segments.at(-2)!)
}

export function isItemFilter(value: string): value is ItemFilter {
  return ITEM_FILTERS.some((filter) => filter === value)
}

export function programURL(
  release: Release,
  program: string,
  item?: Pick<Reservation, 'lane' | 'id'>,
) {
  const params = new URLSearchParams({ program, release })
  if (item) {
    params.set('lane', item.lane)
    params.set('item', item.id)
  }
  return `/treasury?${params}`
}

export function normalizeHash(hash: unknown) {
  if (typeof hash !== 'string') return undefined
  const hex = hash.replace(/^0x/i, '')
  if (/^[a-f\d]{64}$/i.test(hex)) return hex.toLowerCase()
  if (!/^[a-z\d+/]{43}=$/i.test(hash)) return undefined
  return Array.from(atob(hash), (byte) => byte.charCodeAt(0).toString(16).padStart(2, '0')).join('')
}

/** The realm's page on gnoweb of the chain the release runs on. */
export function explorerPath(release: Release, realm: string, suffix?: string) {
  return `${networkOf(release).explorerUrl}${realm.slice('gno.land'.length)}${suffix ? `:${suffix}` : ''}`
}

/** The node's own receipt for a transaction on the chain the release runs on. */
export function transactionLink(hash: string, release: Release) {
  return `${networkOf(release).rpcUrl}/tx?hash=0x${hash}`
}
