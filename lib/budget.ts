export const CHAIN_ID = 'onyx-1'
export const RPC_URL = 'https://rpc.onyx.testnets.gno.land'
export const EXPLORER_URL = 'https://onyx.testnets.gno.land'
export const ADENA_URL = 'https://www.adena.app/'
export const FAUCET_URL = 'https://faucet.gno.land/'
export const MAX_INT64 = 9_223_372_036_854_775_807n
export const MAX_SCHEDULE_BLOCKS = '2147483647'
export const PAGE_SIZE = 6

const namespace = 'gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget'
export const RELEASES = ['1', '2'] as const
export type Release = (typeof RELEASES)[number]
export const CURRENT_RELEASE: Release =
  process.env.NEXT_PUBLIC_SHARED_BUDGET_RELEASE === '1' ? '1' : '2'

export function realms(release: Release) {
  return {
    treasury: `${namespace}/treasury/v${release}`,
    maintenance: `${namespace}/maintenance/v${release}`,
    reimbursements: `${namespace}/reimbursements/v${release}`,
  }
}

export const LANES = ['maintenance', 'reimbursements'] as const
export type Lane = (typeof LANES)[number]
export const POLICIES = {
  maintenance: {
    title: 'Maintenance',
    item: 'Milestone',
    rule: '2 of 3 reviewer votes',
    color: 'violet',
  },
  reimbursements: {
    title: 'Reimbursements',
    item: 'Expense',
    rule: 'Finance officer approval',
    color: 'amber',
  },
} as const

export type Ledger = {
  funded: string
  available: string
  reserved: string
  claimable: string
  paid: string
}

export type Policy = {
  path: string
  registered: boolean
  periodCap: string
  itemCap: string
  used: string
}

export type ProgramStatus = 'draft' | 'active' | 'issuance_closed' | 'closed'
export type ItemStatus = 'reserved' | 'approved' | 'rejected' | 'expired'

export type Program = {
  id: string
  release: Release
  sponsor: string
  status: ProgramStatus
  startHeight: string
  issueEndHeight: string
  periodBlocks: string
  maxHoldBlocks: string
  period: string
  activeReservations: string
  balance: Ledger
  policies: Record<Lane, Policy>
}

export type Reservation = {
  id: string
  lane: Lane
  recipient: string
  amount: string
  status: ItemStatus
  period: string
  deadline: string
  canExpire: boolean
  paid: boolean
}

export type Claim = Pick<Reservation, 'recipient' | 'amount' | 'paid'>

export type PolicyDetails = {
  submitter: string
  reviewers: string[]
}

export type ItemDetails = { evidence: string; votes: string[] }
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
  activity: Record<Lane, ActivityPage>
}

export type ProgramSummary = Pick<Program, 'id' | 'release' | 'status' | 'sponsor' | 'balance'>
export type Directory = { programs: ProgramSummary[]; next: string | null }
export type Cursor = { height: number; index: number }
export type WalletPrograms = { ids: string[]; next: Cursor | null }
export type PeriodUsage = Record<Lane, string>
export type HistoryEvent = {
  type: string
  lane?: Lane | 'refund'
  item?: string
  amount?: string
  period?: string
  actor?: string
  decision?: string
}
export type HistoryTransaction = Cursor & { hash: string; events: HistoryEvent[] }
export type HistoryPage = {
  transactions: HistoryTransaction[]
  next: Cursor | null
  indexedHeight: number
}

export const AMOUNT_STATES = {
  available: { label: 'Available', color: 'green' },
  reserved: { label: 'Reserved', color: 'violet' },
  claimable: { label: 'Claimable', color: 'amber' },
  paid: { label: 'Paid', color: 'slate' },
} as const

export const STATUS_LABELS: Record<ProgramStatus | ItemStatus, string> = {
  draft: 'Draft',
  active: 'Active',
  issuance_closed: 'Issuance closed',
  closed: 'Closed',
  reserved: 'Reserved',
  approved: 'Approved',
  rejected: 'Rejected',
  expired: 'Expired',
}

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
  reimbursements: '300000',
  reimbursementItemCap: '300000',
  reimbursementPeriodCap: '500000',
  fundingTx: 'c8820dd5b37a303036d3bfdbb5de58695059d8f991c51177f95200ad39381c39',
  maintenanceHoldTx: '7d0105a0ee7ae30fd00bd0f81b2626a0c2c0e337c617ef0c5f6f1653ba26e829',
  reserveTx: '4334e8a7ede6d75dc4bebe05075755fa27a171d95375aac83cd17b35347d6626',
  payoutTx: '86eee10acbef572a56eccbe2c26b25aa6d98c4786bb515b762a231df6b90744f',
} as const

export type DemoExpense = '200000' | '100000'

export function spendingCheckURL(amount: DemoExpense) {
  const { program, release, block } = DEMO
  return `/?${new URLSearchParams({ program, release, block, amount })}#live`
}

const numberFormat = new Intl.NumberFormat('en-US')

export function formatAmount(value: string) {
  return numberFormat.format(BigInt(value))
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
  return value === '1' || value === '2'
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

export function isItemFilter(value: string): value is ItemFilter {
  return ITEM_FILTERS.some((filter) => filter === value)
}

export function programURL(
  release: Release,
  program: string,
  item?: Pick<Reservation, 'lane' | 'id'>,
) {
  const params = new URLSearchParams({ program })
  if (release === '2') params.set('release', release)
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

export function explorerPath(realm: string, suffix?: string) {
  return `${EXPLORER_URL}${realm.slice('gno.land'.length)}${suffix ? `:${suffix}` : ''}`
}

export function transactionLink(hash: string) {
  return `${RPC_URL}/tx?hash=0x${hash}`
}
