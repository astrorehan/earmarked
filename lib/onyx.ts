import { isTokenAsset } from './assets'
import {
  findPolicy,
  hasDynamicLanes,
  hasEarmarks,
  hasMultiAsset,
  isNonNegativeInt64,
  isLane,
  isPolicyLane,
  LANES,
  isPositiveInt64,
  knownPolicyKind,
  networkOf,
  normalizeHash,
  programPolicies,
  realms,
  transactionLink,
  versionOf,
  type ActivityPage,
  type Bucket,
  type Claim,
  type DepositState,
  type DepositView,
  type Directory,
  type DonorEntry,
  type DonorListPage,
  type DonorReceipt,
  type DynamicRelease,
  type EarmarkRelease,
  type Fund,
  type ItemDetails,
  type ItemFilter,
  type ItemStatus,
  type Lane,
  type LanePolicy,
  type Ledger,
  type MultiAssetRelease,
  type OpenRelease,
  type CapBasis,
  type PendingPolicy,
  type PeriodReport,
  type PeriodStatus,
  type Policy,
  type PolicyDetails,
  type PolicyKind,
  type PolicyLane,
  type Program,
  type ProgramRoles,
  type ProgramStatus,
  type ProofAttribute,
  type ProofDetails,
  type ProofEvent,
  type Release,
  type Reservation,
  type SpendCheckResult,
  type Stake,
  type StipendSchedule,
  type StipendStatus,
  type Workspace,
  PAGE_SIZE,
  RELEASES,
  SPEND_CONSTRAINTS,
  STIPEND_SCHEDULE_LIMIT,
  STIPEND_STATUSES,
} from './budget'
import { nodeUrl, readNode } from './node-read'
import { eventTransfers, realmAddress, tokenOrigin } from './transfer-proof'
import type { TokenFundingState } from './wallet'

type Value = {
  T: { '@type': string; value?: string; ID?: string }
  N?: string
  V?: {
    '@type': string
    value?: string
    Fields?: Value[]
    List?: Value[]
    Base?: { List?: Value[] }
    Offset?: string
    Length?: string
  }
}

export class OnyxError extends Error {
  constructor(
    message: string,
    public readonly status = 502,
  ) {
    super(message)
  }
}

class RuntimeScopeError extends OnyxError {}

type AbciQueryReply = {
  result?: { response?: { ResponseBase?: { Error?: { '@type'?: string; value?: unknown } | null; Data?: string | null } } }
}
type StatusReply = { result?: { sync_info?: { latest_block_height?: string | number } } }

const inFlightQueries = new Map<string, Promise<string>>()
const realmsWithoutScopedRuntime = new Set<string>()

/** One ABCI query to the node of the chain the release runs on. Both chains have the same realm paths, so the key
 * that shares a query between callers names the chain too. */
async function queryOnyx(release: Release, path: string, input: string, fresh = false) {
  const network = networkOf(release)
  const key = JSON.stringify([network.id, path, input])
  if (fresh) {
    const previous = inFlightQueries.get(key)
    if (previous) await previous.catch(() => undefined)
  }
  const pending = inFlightQueries.get(key)
  if (pending) return pending

  const request = fetchOnyx(release, path, input).finally(() => inFlightQueries.delete(key))
  inFlightQueries.set(key, request)
  return request
}

async function fetchOnyx(release: Release, path: string, input: string) {
  const network = networkOf(release)
  const url = new URL('/abci_query', nodeUrl(network))
  url.searchParams.set('path', JSON.stringify(path))
  url.searchParams.set('data', `0x${Buffer.from(input, 'utf8').toString('hex')}`)
  const response = await readNode(url)
  if (!response.ok) throw new OnyxError(`${network.short} is temporarily unavailable.`)
  const body = response.body as AbciQueryReply | undefined
  const reply = body?.result?.response?.ResponseBase
  const error = reply?.Error
  const detail = typeof error?.value === 'string' ? error.value : ''
  if (detail.includes('unknown policy lane')) {
    throw new OnyxError('This team does not exist in this fund.', 404)
  }
  if (detail.includes('not found') || error?.['@type'] === '/vm.InvalidPkgPathError') {
    throw new OnyxError(`This record could not be found on ${network.short}.`, 404)
  }
  if (detail.includes('program is not accepting reservations')) {
    throw new OnyxError('This program is closed to new reservations or the policy needs setup.', 409)
  }
  if (detail.includes('name runtime not declared')) {
    throw new RuntimeScopeError(`${network.short} did not expose the chain runtime in this realm.`)
  }
  if (error || !reply?.Data) throw new OnyxError(`${network.short} could not load this record.`)
  return Buffer.from(reply.Data, 'base64').toString('utf8')
}

async function evaluate(release: Release, realm: string, expression: string, fresh = false): Promise<Value[]> {
  const data = await queryOnyx(release, 'vm/qeval_json', `${realm}.${expression}`, fresh)
  const decoded = JSON.parse(data)
  if (!Array.isArray(decoded.results)) throw new OnyxError('The chain returned an unexpected response.')
  return decoded.results
}

function number(value: Value, type = '1024'): string {
  if (value?.T?.value !== type) throw new OnyxError('The chain returned an unexpected number.')
  if (!value.N) return '0'
  // Amino encodes Gno's numeric slot as eight little-endian bytes and omits zero values.
  const bytes = Buffer.from(value.N, 'base64')
  if (bytes.length !== 8) throw new OnyxError('The chain returned an unexpected number.')
  return bytes.readBigInt64LE().toString()
}

function boolean(value: Value) {
  if (value?.T?.value !== '4') throw new OnyxError('The chain returned an unexpected boolean.')
  if (!value.N) return false
  // GnoVM stores booleans in byte 0 of its 8-byte numeric slot; upper bytes can retain prior stack data.
  const bytes = Buffer.from(value.N, 'base64')
  if (bytes.length !== 8) throw new OnyxError('The chain returned an unexpected boolean.')
  return bytes[0] !== 0
}

function string(value: Value): string {
  if (value?.T?.value !== '16' && value?.T?.ID !== '.uverse.address') {
    throw new OnyxError('The chain returned unexpected text.')
  }
  return value.V?.value ?? ''
}

function fields(value: Value, length: number) {
  const entries = value?.V?.Fields
  if (!entries || entries.length !== length)
    throw new OnyxError('The chain returned an unexpected record.')
  return entries
}

function policy(value: Value): Policy {
  const [path, , periodCap, itemCap, registered, used] = fields(value, 6)
  return {
    path: string(path),
    periodCap: number(periodCap),
    itemCap: number(itemCap),
    registered: boolean(registered),
    used: number(used),
  }
}

function policyLane(value: Value, release: Release) {
  const lane = string(value)
  if (!(hasDynamicLanes(release) ? isPolicyLane(lane, release) : isLane(lane))) {
    throw new OnyxError('The chain returned an unexpected spending policy.')
  }
  return lane
}

function bucket(value: Value): Bucket {
  const [earmark, balance, contributed, donors, refunded, lapsed, redeemable] = fields(value, 7)
  return {
    earmark: string(earmark),
    balance: ledger(balance),
    contributed: number(contributed),
    donors: Number(number(donors, '32')),
    refunded: number(refunded),
    lapsed: number(lapsed),
    redeemable: boolean(redeemable),
  }
}

function pendingPolicy(value: Value, release: EarmarkRelease = '5'): PendingPolicy {
  const [lane, path, periodCap, itemCap, canBreachFloor, eta] = fields(value, 6)
  return {
    lane: policyLane(lane, release),
    path: string(path),
    periodCap: number(periodCap),
    itemCap: number(itemCap),
    canBreachFloor: boolean(canBreachFloor),
    eta: number(eta),
  }
}

function v3Policy(value: Value): LanePolicy {
  const [lane, path, address, periodCap, itemCap, canBreachFloor, registered, used] = fields(value, 8)
  return {
    lane: policyLane(lane, '3'),
    path: string(path),
    address: string(address),
    periodCap: number(periodCap),
    itemCap: number(itemCap),
    canBreachFloor: boolean(canBreachFloor),
    registered: boolean(registered),
    used: number(used),
  }
}

function v4Policy(value: Value): LanePolicy {
  const [lane, path, address, periodCap, itemCap, canBreachFloor, registered, used,
    pendingPeriodCap, pendingItemCap, pendingCapsETA] = fields(value, 11)
  return {
    lane: policyLane(lane, '4'),
    path: string(path),
    address: string(address),
    periodCap: number(periodCap),
    itemCap: number(itemCap),
    canBreachFloor: boolean(canBreachFloor),
    registered: boolean(registered),
    used: number(used),
    pendingPeriodCap: number(pendingPeriodCap),
    pendingItemCap: number(pendingItemCap),
    pendingCapsETA: number(pendingCapsETA),
  }
}

function v5Policy(value: Value, release: EarmarkRelease = '5'): LanePolicy {
  const [lane, path, address, periodCap, itemCap, canBreachFloor, registered, used,
    pendingPeriodCap, pendingItemCap, pendingCapsETA, frozen, pendingUnfreezeETA, retired, earmark] = fields(value, 15)
  return {
    lane: policyLane(lane, release),
    path: string(path),
    address: string(address),
    periodCap: number(periodCap),
    itemCap: number(itemCap),
    canBreachFloor: boolean(canBreachFloor),
    registered: boolean(registered),
    used: number(used),
    pendingPeriodCap: number(pendingPeriodCap),
    pendingItemCap: number(pendingItemCap),
    pendingCapsETA: number(pendingCapsETA),
    frozen: boolean(frozen),
    pendingUnfreezeETA: number(pendingUnfreezeETA),
    retired: boolean(retired),
    earmark: bucket(earmark),
  }
}

function ledger(value: Value): Ledger {
  const [funded, available, reserved, claimable, paid] = fields(value, 5)
  return {
    funded: number(funded),
    available: number(available),
    reserved: number(reserved),
    claimable: number(claimable),
    paid: number(paid),
  }
}

function v3Program(value: Value): Program & { policyList: LanePolicy[] } {
  const [
    id, title, sponsor, status, reserveFloor, startHeight, issueEndHeight, issueBlocks, periodBlocks,
    maxHoldBlocks, currentPeriod, closedHeight, closedPeriod, pruned, activeReservations,
    balance, policies,
  ] = fields(value, 17)
  const policyList = sliceValues(policies).map(v3Policy)
  return {
    id: number(id),
    release: '3',
    title: string(title),
    sponsor: string(sponsor),
    status: string(status) as ProgramStatus,
    reserveFloor: number(reserveFloor),
    startHeight: number(startHeight),
    issueEndHeight: number(issueEndHeight),
    issueBlocks: number(issueBlocks),
    periodBlocks: number(periodBlocks),
    maxHoldBlocks: number(maxHoldBlocks),
    period: number(currentPeriod),
    closedHeight: number(closedHeight),
    closedPeriod: number(closedPeriod),
    pruned: boolean(pruned),
    activeReservations: number(activeReservations),
    balance: ledger(balance),
    policies: Object.fromEntries(policyList.map((rule) => [rule.lane, rule])),
    policyList,
  }
}

function v4Program(value: Value): Program & { policyList: LanePolicy[]; currentHeight: string } {
  const [id, title, sponsor, pendingSponsor, status, asset, assetSymbol, assetDecimals,
    reserveFloor, govDelay, pendingFloor, pendingFloorETA, currentHeight, startHeight,
    issueEndHeight, issueClosedHeight, issueBlocks, periodBlocks, maxHoldBlocks,
    currentPeriod, closedHeight, closedPeriod, pruned, activeReservations, balance, policies] = fields(value, 26)
  const policyList = sliceValues(policies).map(v4Policy)
  const nextSponsor = string(pendingSponsor)
  return {
    id: number(id),
    release: '4',
    title: string(title),
    sponsor: string(sponsor),
    ...(nextSponsor && { pendingSponsor: nextSponsor }),
    status: string(status) as ProgramStatus,
    asset: string(asset),
    assetSymbol: string(assetSymbol),
    assetDecimals: Number(number(assetDecimals, '32')),
    govDelay: number(govDelay),
    reserveFloor: number(reserveFloor),
    pendingFloor: number(pendingFloor),
    pendingFloorETA: number(pendingFloorETA),
    currentHeight: number(currentHeight),
    startHeight: number(startHeight),
    issueEndHeight: number(issueEndHeight),
    issueClosedHeight: number(issueClosedHeight),
    issueBlocks: number(issueBlocks),
    periodBlocks: number(periodBlocks),
    maxHoldBlocks: number(maxHoldBlocks),
    period: number(currentPeriod),
    closedHeight: number(closedHeight),
    closedPeriod: number(closedPeriod),
    pruned: boolean(pruned),
    activeReservations: number(activeReservations),
    balance: ledger(balance),
    policies: Object.fromEntries(policyList.map((rule) => [rule.lane, rule])),
    policyList,
  }
}

function v5Program(value: Value, release: EarmarkRelease = '5'): Program & { policyList: LanePolicy[]; currentHeight: string } {
  const [id, title, sponsor, pendingSponsor, status, asset, assetSymbol, assetDecimals,
    reserveFloor, govDelay, pendingFloor, pendingFloorETA, currentHeight, startHeight,
    issueEndHeight, issueClosedHeight, issueBlocks, periodBlocks, maxHoldBlocks,
    currentPeriod, closedHeight, closedPeriod, pruned, activeReservations, balance, policies,
    general, pendingPolicies, unpaidClaims] = fields(value, 29)
  const policyList = sliceValues(policies).map((entry) => v5Policy(entry, release))
  const nextSponsor = string(pendingSponsor)
  return {
    id: number(id),
    release,
    title: string(title),
    sponsor: string(sponsor),
    ...(nextSponsor && { pendingSponsor: nextSponsor }),
    status: string(status) as ProgramStatus,
    asset: string(asset),
    assetSymbol: string(assetSymbol),
    assetDecimals: Number(number(assetDecimals, '32')),
    govDelay: number(govDelay),
    reserveFloor: number(reserveFloor),
    pendingFloor: number(pendingFloor),
    pendingFloorETA: number(pendingFloorETA),
    currentHeight: number(currentHeight),
    startHeight: number(startHeight),
    issueEndHeight: number(issueEndHeight),
    issueClosedHeight: number(issueClosedHeight),
    issueBlocks: number(issueBlocks),
    periodBlocks: number(periodBlocks),
    maxHoldBlocks: number(maxHoldBlocks),
    period: number(currentPeriod),
    closedHeight: number(closedHeight),
    closedPeriod: number(closedPeriod),
    pruned: boolean(pruned),
    activeReservations: number(activeReservations),
    balance: ledger(balance),
    policies: Object.fromEntries(policyList.map((rule) => [rule.lane, rule])),
    policyList,
    general: bucket(general),
    pendingPolicies: sliceValues(pendingPolicies).map((entry) => pendingPolicy(entry, release)),
    unpaidClaims: number(unpaidClaims),
  }
}

function program(value: Value, release: Release): Program {
  if (release === '3') return v3Program(value)
  if (release === '4') {
    const { currentHeight: _, ...summary } = v4Program(value)
    return summary
  }
  if (hasEarmarks(release)) {
    const { currentHeight: _, ...summary } = v5Program(value, release)
    return summary
  }
  const [
    id,
    sponsor,
    status,
    startHeight,
    issueEndHeight,
    periodBlocks,
    maxHoldBlocks,
    period,
    activeReservations,
    balance,
    maintenance,
    reimbursements,
  ] = fields(value, 12)
  return {
    id: number(id),
    release,
    sponsor: string(sponsor),
    status: string(status) as ProgramStatus,
    startHeight: number(startHeight),
    issueEndHeight: number(issueEndHeight),
    periodBlocks: number(periodBlocks),
    maxHoldBlocks: number(maxHoldBlocks),
    period: number(period),
    activeReservations: number(activeReservations),
    balance: ledger(balance),
    policies: { maintenance: policy(maintenance), reimbursements: policy(reimbursements) },
  }
}

function reservation(value: Value, release: Release): Reservation {
  if (hasEarmarks(release)) {
    const [
      id, lane, recipient, amount, status, period, deadline, memo, canExpire, paid,
      requested, fromEarmark, fromGeneral, note,
    ] = fields(value, 14)
    const decisionNote = string(note)
    return {
      id: number(id),
      lane: policyLane(lane, release),
      recipient: string(recipient),
      amount: number(amount),
      status: string(status) as ItemStatus,
      period: number(period),
      deadline: number(deadline),
      memo: string(memo),
      canExpire: boolean(canExpire),
      paid: boolean(paid),
      requested: number(requested),
      fromEarmark: number(fromEarmark),
      fromGeneral: number(fromGeneral),
      ...(decisionNote && { note: decisionNote }),
    }
  }
  const memoRelease = hasDynamicLanes(release)
  const [id, lane, recipient, amount, status, period, deadline, ...rest] = fields(value, memoRelease ? 10 : 9)
  const [canExpire, paid] = memoRelease ? rest.slice(1) : rest
  return {
    id: number(id),
    lane: policyLane(lane, release),
    recipient: string(recipient),
    amount: number(amount),
    status: string(status) as ItemStatus,
    period: number(period),
    deadline: number(deadline),
    ...(memoRelease && { memo: string(rest[0]) }),
    canExpire: boolean(canExpire),
    paid: boolean(paid),
  }
}

function stake(value: Value): Stake {
  const [earmark, contributed, shareBps, estimate, redeemed, redeemable] = fields(value, 6)
  return {
    earmark: string(earmark),
    contributed: number(contributed),
    shareBps: Number(number(shareBps)),
    estimate: number(estimate),
    redeemed: number(redeemed),
    redeemable: boolean(redeemable),
  }
}

function donorEntry(value: Value): DonorEntry {
  const [donor, contributed, redeemed] = fields(value, 3)
  return {
    donor: string(donor),
    contributed: number(contributed),
    redeemed: number(redeemed),
  }
}

function claim(value: Value): Claim | null {
  const [exists, recipient, amount, paid] = fields(value, 4)
  return boolean(exists)
    ? { recipient: string(recipient), amount: number(amount), paid: boolean(paid) }
    : null
}

function sliceValues(value: Value): Value[] {
  // A nil slice (a non-donor's stakes, a Tier 1 request's votes) arrives with its type and no value.
  if (value?.T?.['@type'] === '/gno.SliceType' && value.V === undefined) return []
  const list = value?.V?.Base?.List
  const offset = Number(value?.V?.Offset)
  const length = Number(value?.V?.Length)
  if (
    !list ||
    !Number.isInteger(offset) ||
    !Number.isInteger(length) ||
    offset < 0 ||
    length < 0 ||
    offset + length > list.length
  ) {
    throw new OnyxError('The chain returned an unexpected list.')
  }
  return list.slice(offset, offset + length)
}

function activityPage(value: Value, offset: number, release: Release): ActivityPage {
  const rows = sliceValues(value)
  return {
    items: rows.slice(0, PAGE_SIZE).map((row) => reservation(row, release)),
    next: rows.length > PAGE_SIZE ? offset + PAGE_SIZE : null,
  }
}

export async function getWorkspace(release: Release, id: string): Promise<Workspace> {
  const treasury = realms(release).treasury
  if (hasEarmarks(release)) {
    const [summary, reservations] = await evaluate(release, 
      treasury,
      `func() (ProgramView, [][]ReservationView) {
        program := GetProgram(${id})
        pages := make([][]ReservationView, 0, len(program.Policies))
        for _, policy := range program.Policies {
          pages = append(pages, ListReservations(${id}, policy.Lane, 0, ${PAGE_SIZE + 1}))
        }
        return program, pages
      }()`,
    )
    const { currentHeight, ...decoded } = v5Program(summary, release)
    const pages = sliceValues(reservations)
    const activity: Record<PolicyLane, ActivityPage> = Object.fromEntries(decoded.policyList.map(({ lane }, index) => [
      lane, activityPage(pages[index], 0, release),
    ]))
    const optimisticLanes = decoded.policyList.filter((policy) => policy.path === realms(release).optimistic)
    await addChallengeEnds(release, id, optimisticLanes.flatMap(({ lane }) => activity[lane]?.items ?? []))
    return {
      height: isPositiveInt64(currentHeight) ? currentHeight : '0',
      program: decoded,
      refund: null,
      activity,
    }
  }
  if (release === '4') {
    const [summary, refund, reservations] = await evaluate(release, 
      treasury,
      `func() (ProgramView, ClaimView, [][]ReservationView) {
        program := GetProgram(${id})
        pages := make([][]ReservationView, 0, len(program.Policies))
        for _, policy := range program.Policies {
          pages = append(pages, ListReservations(${id}, policy.Lane, 0, ${PAGE_SIZE + 1}))
        }
        return program, GetClaim(${id}, "refund", 0), pages
      }()`,
    )
    const { currentHeight, ...decoded } = v4Program(summary)
    const pages = sliceValues(reservations)
    return {
      height: isPositiveInt64(currentHeight) ? currentHeight : '0',
      program: decoded,
      refund: claim(refund),
      activity: Object.fromEntries(decoded.policyList.map(({ lane }, index) => [
        lane, activityPage(pages[index], 0, release),
      ])),
    }
  }
  if (release === '3') {
    const { values: [summary, refund, reservations], height } = await evaluateWithHeight(release, 
      treasury, 3,
      (height) => `func() (ProgramView, ClaimView, [][]ReservationView, int64) {
        program := GetProgram(${id})
        pages := make([][]ReservationView, 0, len(program.Policies))
        for _, policy := range program.Policies {
          pages = append(pages, ListReservations(${id}, policy.Lane, 0, ${PAGE_SIZE + 1}))
        }
        return program, GetClaim(${id}, "refund", 0), pages, ${height}
      }()`,
    )
    const decoded = v3Program(summary)
    const pages = sliceValues(reservations)
    return {
      height,
      program: decoded,
      refund: claim(refund),
      activity: Object.fromEntries(decoded.policyList.map(({ lane }, index) => [
        lane, activityPage(pages[index], 0, release),
      ])),
    }
  }
  const { values: [summary, refund, maintenance, reimbursements], height } = await evaluateWithHeight(release, 
    treasury, 4,
    (height) => `func() (ProgramView, ClaimView, []ReservationView, []ReservationView, int64) {
      return GetProgram(${id}), GetClaim(${id}, "refund", 0),
        ListReservations(${id}, "maintenance", 0, ${PAGE_SIZE + 1}),
        ListReservations(${id}, "reimbursements", 0, ${PAGE_SIZE + 1}), ${height}
    }()`,
  )
  return {
    height,
    program: program(summary, release),
    refund: claim(refund),
    activity: {
      maintenance: activityPage(maintenance, 0, release),
      reimbursements: activityPage(reimbursements, 0, release),
    },
  }
}

function decodeHeight(value: Value | undefined) {
  const height = value ? number(value) : '0'
  return isPositiveInt64(height) ? height : '0'
}

async function getChainHeight(release: Release, fresh = false) {
  const runtimeHeight = await evaluate(release, 'chain/runtime', 'ChainHeight()', fresh)
    .then(([value]) => decodeHeight(value))
    .catch(() => '0')
  if (runtimeHeight !== '0') return runtimeHeight

  try {
    const response = await readNode(new URL('/status', nodeUrl(networkOf(release))), {}, { timeoutMs: 5_000 })
    if (!response.ok) return '0'
    const body = response.body as StatusReply | undefined
    const height = String(body?.result?.sync_info?.latest_block_height ?? '')
    return isPositiveInt64(height) ? height : '0'
  } catch {
    return '0'
  }
}

async function evaluateWithHeight(
  release: Release,
  realm: string,
  heightIndex: number,
  expression: (height: string) => string,
) {
  const scope = `${networkOf(release).id}:${realm}`
  if (!realmsWithoutScopedRuntime.has(scope)) {
    try {
      const values = await evaluate(release, realm, expression('runtime.ChainHeight()'))
      const height = decodeHeight(values[heightIndex])
      if (height !== '0') return { values, height }
    } catch (error) {
      if (!(error instanceof RuntimeScopeError)) throw error
      realmsWithoutScopedRuntime.add(scope)
    }
  }

  // The node evaluates realm expressions outside the file scope where runtime is imported.
  // Read the VM height on both sides of the state query and retry if a block advanced.
  let height = await getChainHeight(release)
  for (let attempt = 1; ; attempt++) {
    const values = await evaluate(release, realm, expression(height))
    if (height === '0') return { values, height }
    const after = await getChainHeight(release, true)
    if (height === after) return { values, height }
    if (after === '0' || attempt === 3) return { values, height: '0' }
    height = after
  }
}

const filters = {
  pending: 'r.Status == "reserved" && !r.ExpiredAtHeight',
  expiring: 'r.ExpiredAtHeight',
  claimable: 'r.Status == "approved" && !r.Paid',
  paid: 'r.Paid',
  closed: 'r.Status == "rejected" || r.Status == "expired"',
}

/**
 * The treasury view only says an optimistic item is "reserved"; the block its review window ends lives in the
 * optimistic realm. Reads it for every open item in one query that cannot panic: items on lanes of another
 * kind, or unknown items, read 0 and stay unmarked. A failed read leaves every item unmarked.
 */
async function addChallengeEnds(release: EarmarkRelease, id: string, items: Reservation[]) {
  const open = items.filter((item) => item.status === 'reserved' && !item.canExpire)
  const optimistic = realms(release).optimistic
  if (open.length === 0 || !optimistic) return
  try {
    const keys = open.map((item) => JSON.stringify(`${id}/${item.lane}`)).join(', ')
    const ids = open.map((item) => item.id).join(', ')
    const [list] = await evaluate(release, optimistic, `func() []int64 {
      keys, ids := []string{${keys}}, []int64{${ids}}
      ends := make([]int64, len(ids))
      for i := range ids {
        if p, _ := lanes.Get(keys[i]).(*laneConfig); p != nil {
          if q := p.proposal(ids[i]); q != nil {
            ends[i] = q.challengeEnd
          }
        }
      }
      return ends
    }()`)
    sliceValues(list).forEach((value, index) => {
      const end = number(value)
      if (end !== '0' && open[index]) open[index].challengeEnd = end
    })
  } catch {
    // Unknown review windows only soften the wording; the item itself is still right.
  }
}

export async function getActivity(
  release: Release,
  id: string,
  lane: PolicyLane,
  offset: number,
  filter: ItemFilter,
  address?: string,
): Promise<ActivityPage> {
  const page = await readActivity(release, id, lane, offset, filter, address)
  if (hasEarmarks(release)) await addChallengeEnds(release, id, page.items)
  return page
}

async function readActivity(
  release: Release,
  id: string,
  lane: PolicyLane,
  offset: number,
  filter: ItemFilter,
  address?: string,
): Promise<ActivityPage> {
  const treasury = realms(release).treasury
  if (filter === 'review') {
    const policy = findPolicy(await getProgram(release, id), lane)
    if (!policy?.registered || !address) return { items: [], next: null }
    if (hasDynamicLanes(release)) return getDynamicReviewQueue(release, id, lane, policy.path, offset, address)
    if (!isLane(lane)) return { items: [], next: null }
    const { reviewers } = await readLegacyPolicyRoles(release, policy.path, id, lane)
    const index = reviewers.indexOf(address)
    if (index < 0) return { items: [], next: null }

    return collectReviewPage(release, id, lane, offset, address, async (items) => {
      const decisions = items.map(({ id: item }) =>
        lane === 'maintenance'
          ? `GetMilestone(${id}, ${item}).Votes[${index}]`
          : `GetExpense(${id}, ${item}).Decision`,
      )
      const [decisionList] = await evaluate(release, policy.path, `[]string{${decisions.join(', ')}}`)
      return sliceValues(decisionList).map((vote) => string(vote) === '')
    })
  }
  if (filter !== 'all') {
    const { items, next } = await scanFilteredActivity(release, id, lane, offset, filter, address)
    return { items, next }
  }
  const [page] = await evaluate(release, 
    treasury,
    `ListReservations(${id}, "${lane}", ${offset}, ${PAGE_SIZE + 1})`,
  )
  return activityPage(page, offset, release)
}

async function scanFilteredActivity(
  release: Release, id: string, lane: PolicyLane, offset: number,
  filter: Exclude<ItemFilter, 'all' | 'review'>, address?: string,
) {
  const condition =
    filter === 'mine'
      ? `r.Status == "approved" && !r.Paid && string(r.Recipient) == ${JSON.stringify(address ?? '')}`
      : filter === 'closed' && hasDynamicLanes(release)
        ? `${filters.closed} || r.Status == "canceled"`
        : filters[filter]
  const [page, next, positions] = await evaluate(release, 
    realms(release).treasury,
    `func() ([]ReservationView, int64, []int64) {
      rows := []ReservationView{}
      positions := []int64{}
      cursor := int64(${offset})
      for i := 0; i < 25; i++ {
        batch := ListReservations(${id}, "${lane}", int(cursor), 20)
        for _, r := range batch {
          if ${condition} {
            if len(rows) == ${PAGE_SIZE} { return rows, cursor, positions }
            rows = append(rows, r)
            positions = append(positions, cursor)
          }
          cursor++
        }
        if len(batch) < 20 { return rows, -1, positions }
      }
      return rows, cursor, positions
    }()`,
  )
  const cursor = Number(number(next))
  return {
    items: sliceValues(page).map((row) => reservation(row, release)),
    next: cursor < 0 ? null : cursor,
    positions: sliceValues(positions).map((position) => Number(number(position))),
  }
}

async function collectReviewPage(
  release: Release, id: string, lane: PolicyLane, offset: number, reviewer: string | undefined,
  check: (items: Reservation[]) => Promise<boolean[]>,
): Promise<ActivityPage> {
  const items: Reservation[] = []
  let next: number | null = offset
  for (let page = 0; page < 5 && next !== null; page++) {
    const pending = await scanFilteredActivity(release, id, lane, next, 'pending')
    const candidates = pending.items
      .map((item, index) => ({ item, position: pending.positions[index] }))
      .filter(({ item }) => item.recipient !== reviewer)
    if (candidates.length > 0) {
      const eligible = await check(candidates.map(({ item }) => item))
      for (const [index, { item, position }] of candidates.entries()) {
        if (!eligible[index]) continue
        if (items.length === PAGE_SIZE) return { items, next: position }
        items.push(item)
      }
    }
    next = pending.next
    if (items.length === PAGE_SIZE) break
  }
  return { items, next }
}

export async function getProgram(release: Release, id: string) {
  const [summary] = await evaluate(release, realms(release).treasury, `GetProgram(${id})`)
  return program(summary, release)
}

/** GetProgram plus the block height the read ran at, or '0' when the release does not report one. */
export async function getProgramAtHeight(release: Release, id: string): Promise<{ program: Program; height: string }> {
  const [summary] = await evaluate(release, realms(release).treasury, `GetProgram(${id})`)
  if (release === '4' || hasEarmarks(release)) {
    const { currentHeight, ...decoded } = release === '4' ? v4Program(summary) : v5Program(summary, release)
    return { program: decoded, height: isPositiveInt64(currentHeight) ? currentHeight : '0' }
  }
  return { program: program(summary, release), height: '0' }
}

export async function getLatestProgram(release: Release) {
  const [id] = await evaluate(release, realms(release).treasury, 'LatestProgramID()')
  return { id: number(id) }
}

export async function getDirectory(release: Release, before?: string): Promise<Directory> {
  let expression: string
  if (hasDynamicLanes(release)) {
    let offset = '0'
    if (before !== undefined) {
      // Program IDs are contiguous. Compute the cursor against the height of the list query.
      const lastExcluded = BigInt(before) - 1n
      const { id: latest } = await getLatestProgram(release)
      if (BigInt(latest) >= lastExcluded) offset = `int(LatestProgramID() - ${lastExcluded})`
    }
    expression = `ListPrograms(${offset}, ${PAGE_SIZE + 1})`
  } else {
    expression = `func() []ProgramView {
    results := []ProgramView{}
    latest := LatestProgramID()
    ${before ? `if latest >= ${before} { latest = ${before} - 1 }` : ''}
    for id := latest; id > 0 && len(results) < ${PAGE_SIZE + 1}; id-- {
      results = append(results, GetProgram(id))
    }
    return results
  }()`
  }
  const [data] = await evaluate(release, realms(release).treasury, expression)
  const items = sliceValues(data)
  const programs = items.slice(0, PAGE_SIZE).map((record) => {
    const { id, sponsor, status, balance, title, pruned, asset, assetSymbol, assetDecimals } = program(record, release)
    return {
      id, release, sponsor, status, balance, title, pruned,
      ...(asset && { asset, assetSymbol, assetDecimals }),
    }
  })
  return { programs, next: items.length > PAGE_SIZE ? programs.at(-1)!.id : null }
}

function periodReport(
  { startHeight, periodBlocks, currentPeriod, pruned, height }:
    { startHeight: string; periodBlocks: string; currentPeriod: string; pruned: boolean; height: string },
  period: string,
  rows: { lane: PolicyLane; used: string; periodCap: string }[],
  capBasis: CapBasis,
): PeriodReport {
  const future = BigInt(period) > BigInt(currentPeriod)
  const status: PeriodStatus = future
    ? 'future'
    : pruned
      ? 'pruned'
      : rows.some(({ used }) => used !== '0') ? 'recorded' : 'empty'
  const known = status === 'recorded' || status === 'empty'
  const start = BigInt(startHeight) + BigInt(period) * BigInt(periodBlocks)
  return {
    period,
    currentPeriod,
    startHeight: start.toString(),
    endHeight: (start + BigInt(periodBlocks)).toString(),
    ...(height !== '0' && { height }),
    status,
    lanes: rows.map(({ lane, used, periodCap }) => ({ lane, ...(known && { used }), periodCap, capBasis })),
  }
}

/**
 * Reads a period's usage together with the program fields that say whether that usage is known.
 * Caps are reported as fixed for v1-v3, which cannot change caps. v4 caps start as current; the
 * route replaces them with the cap history from the index when it can.
 */
export async function getPeriodUsage(release: Release, id: string, period: string): Promise<PeriodReport> {
  if (hasDynamicLanes(release)) {
    const { values, height } = await evaluateWithHeight(release, realms(release).treasury, 5, (source) =>
      `func() (int64, int64, int64, bool, []LaneUsageView, int64) {
        p := GetProgram(${id})
        return p.StartHeight, p.PeriodBlocks, p.CurrentPeriod, p.Pruned, GetPeriodUsage(${id}, ${period}), int64(${source})
      }()`,
    )
    if (values.length !== 6) throw new OnyxError('The chain returned an unexpected period report.')
    const [startHeight, periodBlocks, currentPeriod, pruned, usage] = values
    const rows = sliceValues(usage).map((entry) => {
      const [lane, used, periodCap] = fields(entry, 3)
      return { lane: policyLane(lane, release), used: number(used), periodCap: number(periodCap) }
    })
    return periodReport({
      startHeight: number(startHeight), periodBlocks: number(periodBlocks), currentPeriod: number(currentPeriod),
      pruned: boolean(pruned), height,
    }, period, rows, hasMultiAsset(release) ? 'current' : 'fixed')
  }
  const summary = await getProgram(release, id)
  const future = BigInt(period) > BigInt(summary.period)
  const [maintenance, reimbursements] = future
    ? []
    : await evaluate(release, realms(release).treasury, `GetPeriodUsage(${id}, ${period})`)
  const rows = LANES.map((lane, index) => ({
    lane,
    used: future ? '0' : number([maintenance, reimbursements][index]),
    periodCap: summary.policies[lane].periodCap,
  }))
  return periodReport({
    startHeight: summary.startHeight, periodBlocks: summary.periodBlocks, currentPeriod: summary.period,
    pruned: false, height: '0',
  }, period, rows, 'fixed')
}

export async function getSpendCheck(
  release: DynamicRelease, id: string, lane: PolicyLane, amount: string,
): Promise<SpendCheckResult> {
  // One evaluation returns the verdict with the balance and period it used, so a top-up or
  // period rollover between separate reads cannot pair a verdict with different state.
  // v3's SpendCheck has no Available field, so it reads the same ledger from GetProgram.
  if (hasEarmarks(release)) {
    const { values, height } = await evaluateWithHeight(release, realms(release).treasury, 13, (source) =>
      `func() (bool, int64, int64, int64, int64, string, int64, int64, int64, int64, int64, int64, int64, int64) {
        c := CheckSpend(${id}, "${lane}", ${amount})
        p := GetProgram(${id})
        return c.Allowed, c.Amount, c.Available, c.MaxAllowed, c.Shortfall, c.BindingConstraint,
          c.ItemRoom, c.PeriodRoom, c.PoolRoom, c.EarmarkRoom, c.GeneralRoom, c.ElsewhereEarmarked,
          p.CurrentPeriod, int64(${source})
      }()`,
    )
    if (values.length !== 14) throw new OnyxError('The chain returned an unexpected spending check.')
    const [
      allowed, requested, available, maxAllowed, shortfall, binding,
      itemRoom, periodRoom, poolRoom, earmarkRoom, generalRoom, elsewhereEarmarked, period,
    ] = values
    const constraint = string(binding)
    const bindingConstraint = constraint === '' ? '' : SPEND_CONSTRAINTS.find((key) => key === constraint)
    if (bindingConstraint === undefined) throw new OnyxError('The chain returned an unexpected spending constraint.')
    return {
      allowed: boolean(allowed),
      amount: number(requested),
      available: number(available),
      maxAllowed: number(maxAllowed),
      shortfall: number(shortfall),
      bindingConstraint,
      itemRoom: number(itemRoom),
      periodRoom: number(periodRoom),
      poolRoom: number(poolRoom),
      earmarkRoom: number(earmarkRoom),
      generalRoom: number(generalRoom),
      elsewhereEarmarked: number(elsewhereEarmarked),
      period: number(period),
      ...(height !== '0' && { height }),
    }
  }
  const availableField = release === '4' ? 'c.Available' : 'p.Balance.Available'
  const { values, height } = await evaluateWithHeight(release, realms(release).treasury, 10, (source) =>
    `func() (bool, int64, int64, int64, int64, string, int64, int64, int64, int64, int64) {
      c := CheckSpend(${id}, "${lane}", ${amount})
      p := GetProgram(${id})
      return c.Allowed, c.Amount, ${availableField}, c.MaxAllowed, c.Shortfall, c.BindingConstraint,
        c.ItemRoom, c.PeriodRoom, c.PoolRoom, p.CurrentPeriod, int64(${source})
    }()`,
  )
  if (values.length !== 11) throw new OnyxError('The chain returned an unexpected spending check.')
  const [allowed, requested, available, maxAllowed, shortfall, binding, itemRoom, periodRoom, poolRoom, period] = values
  const constraint = string(binding)
  const bindingConstraint = constraint === '' ? '' : SPEND_CONSTRAINTS.find((key) => key === constraint)
  if (bindingConstraint === undefined) throw new OnyxError('The chain returned an unexpected spending constraint.')
  return {
    allowed: boolean(allowed),
    amount: number(requested),
    available: number(available),
    maxAllowed: number(maxAllowed),
    shortfall: number(shortfall),
    bindingConstraint,
    itemRoom: number(itemRoom),
    periodRoom: number(periodRoom),
    poolRoom: number(poolRoom),
    period: number(period),
    ...(height !== '0' && { height }),
  }
}

export const DONOR_PAGE_SIZE = 10

export async function getDonor(id: string, donor: string, release: EarmarkRelease): Promise<DonorReceipt> {
  const [result] = await evaluate(release, realms(release).treasury, `GetDonor(${id}, address(${JSON.stringify(donor)}))`)
  const [address, stakes] = fields(result, 2)
  return {
    donor: string(address),
    stakes: sliceValues(stakes).map(stake),
  }
}

export async function getDonors(id: string, earmark: string, offset: number, release: EarmarkRelease): Promise<DonorListPage> {
  const [result] = await evaluate(release, 
    realms(release).treasury,
    `ListDonors(${id}, ${JSON.stringify(earmark)}, ${offset}, ${DONOR_PAGE_SIZE + 1})`,
  )
  const rows = sliceValues(result)
  return {
    earmark,
    donors: rows.slice(0, DONOR_PAGE_SIZE).map(donorEntry),
    next: rows.length > DONOR_PAGE_SIZE ? offset + DONOR_PAGE_SIZE : null,
  }
}

export async function getExposure(id: string, lane: PolicyLane, recipient: string, release: EarmarkRelease): Promise<{ exposure: string }> {
  const policy = findPolicy(await getProgram(release, id), lane)
  if (!policy) throw new OnyxError('This spending policy does not exist.', 404)
  if (!policy.registered) throw new OnyxError('This policy is still awaiting setup.', 404)
  const kind = await dynamicPolicyKind(release, policy.path, lane)
  if (kind !== 'escalation') throw new OnyxError('Exposure only applies to escalation policies.', 400)
  const [value] = await evaluate(release, 
    policy.path,
    `GetExposure(${id}, ${JSON.stringify(lane)}, address(${JSON.stringify(recipient)}))`,
  )
  return { exposure: number(value) }
}

const DEPOSIT_STATES = new Set<DepositState>(['fund', 'wait', 'refund'])

function depositView(value: Value): DepositView {
  const [address, subpath, asset, waiting, stateValue, reason, contributed, redeemed, redeemable] = fields(value, 9)
  const state = string(stateValue) as DepositState
  if (!DEPOSIT_STATES.has(state)) throw new OnyxError('The chain returned an unexpected deposit state.')
  return {
    address: string(address),
    subpath: string(subpath),
    asset: string(asset),
    waiting: number(waiting),
    state,
    reason: string(reason),
    contributed: number(contributed),
    redeemed: number(redeemed),
    redeemable: boolean(redeemable),
  }
}

export async function getDeposit(
  id: string,
  earmark: string,
  refundTo: string,
  release: OpenRelease,
): Promise<DepositView> {
  const [result] = await evaluate(release, 
    realms(release).deposit,
    `GetDeposit(${id}, ${JSON.stringify(earmark)}, address(${JSON.stringify(refundTo)}))`,
  )
  return depositView(result)
}

export async function getDepositAddressOnChain(
  id: string,
  earmark: string,
  refundTo: string,
  release: OpenRelease,
): Promise<string> {
  const [result] = await evaluate(release, 
    realms(release).deposit,
    `DepositAddress(${id}, ${JSON.stringify(earmark)}, address(${JSON.stringify(refundTo)}))`,
  )
  return string(result)
}

export async function getOpenApplications(
  id: string,
  lane: PolicyLane,
  release: OpenRelease,
): Promise<string[]> {
  const policy = findPolicy(await getProgram(release, id), lane)
  if (!policy) throw new OnyxError('This spending policy does not exist.', 404)
  if (!policy.registered) throw new OnyxError('This policy is still awaiting setup.', 404)
  const kind = await dynamicPolicyKind(release, policy.path, lane)
  if (kind !== 'open_grants') throw new OnyxError('Open applications only apply to open grants teams.', 400)
  const [result] = await evaluate(release, policy.path, `OpenApplications(${id}, ${JSON.stringify(lane)})`)
  return sliceValues(result).map((value) => number(value))
}

export async function getOpenApplicationOf(
  id: string,
  lane: PolicyLane,
  applicant: string,
  release: OpenRelease,
): Promise<string> {
  const policy = findPolicy(await getProgram(release, id), lane)
  if (!policy) throw new OnyxError('This spending policy does not exist.', 404)
  if (!policy.registered) throw new OnyxError('This policy is still awaiting setup.', 404)
  const kind = await dynamicPolicyKind(release, policy.path, lane)
  if (kind !== 'open_grants') throw new OnyxError('Open applications only apply to open grants teams.', 400)
  const [result] = await evaluate(release, 
    policy.path,
    `OpenApplicationOf(${id}, ${JSON.stringify(lane)}, address(${JSON.stringify(applicant)}))`,
  )
  return number(result)
}

export async function getWalletBalance(address: string, release: Release) {
  const value: unknown = JSON.parse(await queryOnyx(release, `bank/balances/${address}`, ''))
  const coin =
    typeof value === 'string'
      ? value.split(',').find((entry) => /^\d+ugnot$/.test(entry))
      : undefined
  return { balance: coin?.slice(0, -5) ?? '0' }
}

type RealmFunction = { FuncName: string; Params?: unknown[] }

async function realmFunctions(release: Release, path: string): Promise<RealmFunction[]> {
  const functions = JSON.parse(await queryOnyx(release, 'vm/qfuncs', path))
  if (!Array.isArray(functions)) throw new OnyxError('The chain could not read this policy interface.')
  return functions
}

export async function getTokenFunding(id: string, owner: string, release: MultiAssetRelease): Promise<TokenFundingState> {
  const treasury = realms(release).treasury
  const spender = realmAddress(treasury)
  const [assetValue, idValue, allowanceValue] = await evaluate(release, treasury, `func() (string, string, int64) {
    asset := GetProgram(${id}).Asset
    if len(asset) <= 6 || asset[:6] != "grc20:" { return asset, "", 0 }
    token := GetRegisteredToken(asset[6:])
    if token == nil { return asset, "", 0 }
    return asset, token.ID(), token.Allowance(address("${owner}"), address("${spender}"))
  }()`, true)
  const asset = string(assetValue)
  if (!isTokenAsset(asset)) throw new OnyxError('This program accepts bank coins.', 400)
  const origin = tokenOrigin(string(idValue))
  if (!origin) throw new OnyxError('The chain could not identify the registered token.')
  const allowance = number(allowanceValue)
  const functions = origin.subpath ? [] : await realmFunctions(release, origin.realm).catch(() => [])
  // GRC20 publishes a ledger, so the issuer must expose its own approval entry point.
  const approvalMethod = (['Approve', 'Allow'] as const).find((method) => functions.some((fn) => {
    if (fn.FuncName !== method || fn.Params?.length !== 3) return false
    const [realm, address, amount] = fn.Params.map((param) => record(param)?.Type)
    return typeof realm === 'string' && (realm === 'realm' || realm.includes('PkgPath func() string')) &&
      (address === 'string' || address === '.uverse.address' || address === 'address') && amount === 'int64'
  }))
  return { asset, allowance, spender, tokenRealm: origin.realm, approvalMethod }
}

function hasFunctions(functions: RealmFunction[], required: [string, number][]) {
  return required.every(([name, count]) =>
    functions.some((fn) => fn.FuncName === name && fn.Params?.length === count),
  )
}

export async function checkPolicyAdapter(path: string, lane: PolicyLane, release: Release) {
  const expected = realms(release)
  const laneRelease = hasDynamicLanes(release)
  if (laneRelease ? knownPolicyKind(release, lane, path) !== 'custom' : isLane(lane) && path === expected[lane]) return
  if (RELEASES.some((version) => Object.values(realms(version)).includes(path))) {
    throw new OnyxError('Choose the matching policy for this treasury version.', 400)
  }
  const metadata = JSON.parse(await queryOnyx(release, 'vm/qpkgmeta_json', path))
  if (metadata?.status !== 'live') throw new OnyxError(`This policy is not active on ${networkOf(release).short}.`, 400)
  if (laneRelease) return
  const maintenance = lane === 'maintenance'
  const required: [string, number][] = [
    ['Configure', maintenance ? 6 : 4],
    [maintenance ? 'SubmitMilestone' : 'SubmitExpense', 7],
    [maintenance ? 'Vote' : 'Decide', 5],
    ['GetRoles', 1],
    [maintenance ? 'GetMilestone' : 'GetExpense', 2],
  ]
  if (!hasFunctions(await realmFunctions(release, path), required))
    throw new OnyxError('This realm does not expose the expected policy interface.', 400)
}

type TransactionReply = {
  error?: unknown
  result?: {
    tx_result?: {
      ResponseBase?: {
        Error?: { value?: string } | null
        Events?: { type: string; pkg_path: string; attrs: { key: string; value: string }[] }[] | null
      }
    }
  }
}

async function readTransaction(hash: string, release: Release) {
  const network = networkOf(release)
  const response = await readNode(`${nodeUrl(network)}/tx?hash=0x${hash}`)
  if (!response.ok || !response.body) throw new OnyxError(`${network.short} is temporarily unavailable.`)
  return response.body as TransactionReply
}

/** The releases on the same chain as this one: a ProgramCreated event names a realm path, which both chains share. */
function releasesOnChainOf(release: Release) {
  const network = networkOf(release)
  return RELEASES.filter((version) => networkOf(version) === network)
}

export async function getTransaction(hash: string, chainOf: Release) {
  const body = await readTransaction(hash, chainOf)
  const receipt = body.result?.tx_result?.ResponseBase
  if (!receipt) return { status: 'submitted', id: null }
  if (receipt.Error)
    return {
      status: 'rejected',
      id: null,
      error: receipt.Error.value ?? `${networkOf(chainOf).short} rejected the transaction.`,
    }
  const candidates = releasesOnChainOf(chainOf)
  const event = (receipt.Events ?? []).find(
    (item) =>
      item.type === 'ProgramCreated' &&
      candidates.some((release) => item.pkg_path === realms(release).treasury),
  )
  const release = candidates.find((version) => event?.pkg_path === realms(version).treasury)
  return {
    status: 'confirmed',
    id: event?.attrs?.find((attribute) => attribute.key === 'program')?.value ?? null,
    release,
  }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function textValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
}

function decodeAttributes(value: unknown, abci: boolean): ProofAttribute[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    const attr = record(entry)
    const key = textValue(attr?.key)
    const text = textValue(attr?.value)
    if (!key || text === undefined) return []
    if (abci) {
      // Older ABCI attribute arrays carry base64 bytes. Gno's attrs are already text.
      const bytes = Buffer.from(key, 'base64')
      const decoded = bytes.toString('utf8')
      if (bytes.toString('base64') === key && /^[a-zA-Z][\w.:-]*$/.test(decoded)) {
        return [{ key: decoded, value: Buffer.from(text, 'base64').toString('utf8') }]
      }
    }
    return [{ key, value: text }]
  })
}

function decodeEvents(value: unknown): ProofEvent[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    const event = record(entry)
    if (!event) return []
    const type = textValue(event.type) ?? textValue(event['@type'])
    if (!type) return []
    const attrs = event.attrs ?? event.attributes
    const nativeAttrs = () => Object.entries(event).flatMap(([key, value]) => {
      const text = textValue(value)
      return text === undefined || ['@type', 'type', 'pkg_path'].includes(key)
        ? []
        : [{ key, value: text }]
    })
    return [{
      type,
      pkg_path: textValue(event.pkg_path),
      attrs: attrs ? decodeAttributes(attrs, !event.attrs) : nativeAttrs(),
    }]
  })
}

export async function getProof(hash: string, release: Release): Promise<ProofDetails> {
  const network = networkOf(release)
  const programAssetForProof = async (path: string, program: string) => {
    const [asset] = await evaluate(release, path, `GetProgram(${program}).Asset`)
    return string(asset)
  }
  const tokenIdForProof = async (path: string, asset: string) => {
    const [id] = await evaluate(release, path, `GetTokenMetadata(${JSON.stringify(asset.slice(6))}).ID`)
    const token = string(id)
    return tokenOrigin(token) ? token : undefined
  }
  const body = await readTransaction(hash, release)
  const tx = record(body.result)
  const height = textValue(tx?.height)
  const result = record(tx?.tx_result)
  if (!result || !isPositiveInt64(height)) {
    const problem = record(body.error)
    if (/not found|could not find tx/i.test(`${problem?.message ?? ''} ${problem?.data ?? ''}`)) {
      throw new OnyxError(`This transaction could not be found on ${network.short}.`, 404)
    }
    throw new OnyxError(`${network.short} could not return a transaction receipt.`)
  }
  const receipt = record(result.ResponseBase)
  const rpcError = receipt?.Error ?? result.error
  const code = textValue(result.code ?? result.Code)
  const failed = Boolean(rpcError || (code && code !== '0'))
  const events = decodeEvents(receipt?.Events ?? result.events)
  return {
    hash,
    height,
    status: failed ? 'error' : 'success',
    error: failed
      ? textValue(record(rpcError)?.value) || textValue(rpcError) ||
        textValue(receipt?.Log ?? result.log) || `${network.short} rejected the transaction.`
      : undefined,
    events,
    transfers: failed ? [] : await eventTransfers(events, programAssetForProof, tokenIdForProof),
    rawRpcUrl: transactionLink(hash, release),
  }
}

export async function getPolicyDetails(
  release: Release,
  id: string,
  lane: PolicyLane,
): Promise<PolicyDetails> {
  const policy = findPolicy(await getProgram(release, id), lane)
  if (!policy) throw new OnyxError('This spending policy does not exist.', 404)
  return readPolicyDetails(release, id, lane, policy)
}

async function readPolicyDetails(
  release: Release,
  id: string,
  lane: PolicyLane,
  policy: Pick<Policy, 'path' | 'registered'>,
): Promise<PolicyDetails> {
  if (hasDynamicLanes(release)) {
    const kind = await dynamicPolicyKind(release, policy.path, lane)
    if (!policy.registered || kind === 'custom') return { kind, submitter: '', reviewers: [] }
    return readDynamicPolicyRoles(release, policy.path, id, lane, kind)
  }
  if (!policy.registered) throw new OnyxError('This policy is still awaiting setup.', 404)
  if (!isLane(lane)) throw new OnyxError('This legacy policy lane is invalid.', 400)
  return readLegacyPolicyRoles(release, policy.path, id, lane)
}

type TeamRule = Pick<LanePolicy, 'lane' | 'path' | 'registered'>

const MAX_KNOWN_TEAM_RULES = 200
const knownTeamRules = new Map<string, TeamRule[]>()

async function readRoles(release: Release, id: string, rules: TeamRule[]) {
  const ready = rules.filter(({ registered }) => registered)
  const answers = await Promise.allSettled(
    ready.map((rule) => readPolicyDetails(release, id, rule.lane, rule)),
  )
  const roles: ProgramRoles = Object.create(null)
  let rolesError: string | undefined
  for (const [index, answer] of answers.entries()) {
    if (answer.status === 'fulfilled') roles[ready[index].lane] = answer.value
    else rolesError ??= answer.reason instanceof OnyxError ? answer.reason.message : `${networkOf(release).short} is temporarily unavailable. Try again.`
  }
  return { roles, ...(rolesError && { rolesError }) }
}

/**
 * Reads a fund and its teams' people together. Which realm rules a team rarely changes, so when this process has seen
 * the fund before it asks for the people at the same time as the fund, and only asks again if the teams did change.
 */
export async function getFund(release: Release, id: string): Promise<Fund> {
  const key = `${release}:${id}`
  const expected = knownTeamRules.get(key)
  const early = expected && readRoles(release, id, expected)
  const workspace = await getWorkspace(release, id)
  const rules = programPolicies(workspace.program).map(({ lane, path, registered }) => ({ lane, path, registered }))
  knownTeamRules.delete(key)
  knownTeamRules.set(key, rules)
  if (knownTeamRules.size > MAX_KNOWN_TEAM_RULES) knownTeamRules.delete(knownTeamRules.keys().next().value!)
  const unchanged = expected && JSON.stringify(expected) === JSON.stringify(rules)
  return { ...workspace, ...(await (early && unchanged ? early : readRoles(release, id, rules))) }
}

async function readLegacyPolicyRoles(release: Release, path: string, id: string, lane: Lane): Promise<PolicyDetails> {
  if (lane === 'maintenance') {
    const [submitter, ...reviewers] = await evaluate(release, 
      path,
      `func() (address, address, address, address) { r := GetRoles(${id}); return r.Coordinator, r.Reviewers[0], r.Reviewers[1], r.Reviewers[2] }()`,
    )
    return { submitter: string(submitter), reviewers: reviewers.map(string) }
  }
  const [submitter, reviewer] = await evaluate(release, 
    path,
    `func() (address, address) { r := GetRoles(${id}); return r.Clerk, r.FinanceOfficer }()`,
  )
  return { submitter: string(submitter), reviewers: [string(reviewer)] }
}

type ManagedPolicyKind = Exclude<PolicyKind, 'custom'>
export const dynamicPolicyFunctions = {
  '3': {
    maintenance: [
      ['Configure', 7], ['SubmitMilestone', 7], ['Vote', 5], ['CancelMilestone', 3],
      ['RotateReviewer', 4], ['GetRoles', 1], ['GetMilestone', 2],
    ],
    reimbursements: [
      ['Configure', 5], ['SubmitExpense', 7], ['Decide', 5], ['CancelExpense', 3],
      ['RotateRoles', 4], ['GetRoles', 1], ['GetExpense', 2],
    ],
    optimistic: [
      ['Configure', 7], ['Propose', 7], ['Veto', 4], ['Settle', 3], ['CancelProposal', 3],
      ['RotateGuardian', 4], ['GetConfig', 1], ['GetProposal', 2],
    ],
  },
  '4': {
    maintenance: [
      ['Configure', 6], ['SubmitMilestone', 8], ['Vote', 6], ['CancelMilestone', 4],
      ['RotateReviewer', 5], ['GetRoles', 2], ['GetMilestone', 3],
    ],
    reimbursements: [
      ['Configure', 5], ['SubmitExpense', 8], ['Decide', 6], ['CancelExpense', 4],
      ['RotateRoles', 5], ['GetRoles', 2], ['GetExpense', 3],
    ],
    optimistic: [
      ['Configure', 7], ['Propose', 8], ['Veto', 5], ['Settle', 4], ['CancelProposal', 4],
      ['RotateGuardian', 5], ['GetConfig', 2], ['GetProposal', 3],
    ],
  },
  '5': {
    maintenance: [
      ['Configure', 6], ['SubmitMilestone', 8], ['Vote', 6], ['CancelMilestone', 4],
      ['RotateReviewer', 5], ['GetRoles', 2], ['GetMilestone', 3],
    ],
    reimbursements: [
      ['Configure', 5], ['SubmitExpense', 8], ['Decide', 6], ['DecidePartial', 7], ['CancelExpense', 4],
      ['RotateRoles', 5], ['GetRoles', 2], ['GetExpense', 3],
    ],
    optimistic: [
      ['Configure', 7], ['Propose', 8], ['Veto', 5], ['Settle', 4], ['CancelProposal', 4],
      ['RotateGuardian', 5], ['GetConfig', 2], ['GetProposal', 3],
    ],
    escalation: [
      ['Configure', 10], ['Submit', 8], ['Review', 6], ['ReviewPartial', 7], ['Cancel', 4],
      ['ResolveDeadlock', 4], ['RotateRoles', 8], ['QueueLimits', 5],
      ['GetRoles', 2], ['GetLimits', 2], ['GetRequest', 3], ['GetExposure', 3],
    ],
  },
} as Record<DynamicRelease, Partial<Record<ManagedPolicyKind, [string, number][]>>>
// Release 6 keeps every release 5 policy interface and adds open_grants/v6.
dynamicPolicyFunctions['6'] = {
  ...dynamicPolicyFunctions['5'],
  open_grants: [
    ['Configure', 7], ['Apply', 7], ['Approve', 5], ['ApprovePartial', 7], ['Reject', 6],
    ['ResolveDeadlock', 4], ['CancelApplication', 4], ['RotateReviewer', 5], ['PruneClosed', 3],
    ['GetCommittee', 2], ['GetApplication', 3], ['OpenApplications', 2], ['OpenApplicationOf', 3],
  ],
  stipends: [
    ['Configure', 5], ['ProposeSchedule', 8], ['ApproveSchedule', 4], ['RejectSchedule', 4],
    ['PayDue', 4], ['StopSchedule', 5], ['PruneClosed', 3],
    ['GetConfig', 2], ['GetSchedule', 3], ['DueSchedules', 2],
  ],
}

async function dynamicPolicyKind(release: DynamicRelease, path: string, lane: PolicyLane): Promise<PolicyKind> {
  const kind = knownPolicyKind(release, lane, path)
  if (kind !== 'custom') return kind
  const functions = await realmFunctions(release, path).catch(() => [])
  const signatures = dynamicPolicyFunctions[versionOf(release) as Exclude<DynamicRelease, 'mainnet'>]
  const kinds = Object.keys(signatures) as ManagedPolicyKind[]
  return kinds.find((candidate) => {
    const required = signatures[candidate]
    return required ? hasFunctions(functions, required) : false
  }) ?? 'custom'
}

function roleViewSpec(release: DynamicRelease, kind: Exclude<ManagedPolicyKind, 'escalation' | 'open_grants' | 'stipends'>) {
  if (kind === 'maintenance' && hasMultiAsset(release)) {
    return {
      method: 'GetRoles',
      shape: 'struct { Lane string; Coordinator address; Reviewers []address; Quorum int }',
      projection: 'r.Lane, r.Coordinator, r.Reviewers, r.Quorum',
      size: 4,
    }
  }
  if (kind === 'maintenance') {
    return {
      method: 'GetRoles',
      shape: 'struct { Lane string; Coordinator address; Reviewers [3]address }',
      projection: 'r.Lane, r.Coordinator, [3]address{r.Reviewers[0], r.Reviewers[1], r.Reviewers[2]}',
      size: 3,
    }
  }
  if (kind === 'reimbursements') {
    return {
      method: 'GetRoles',
      shape: 'struct { Lane string; Clerk address; FinanceOfficer address }',
      projection: 'r.Lane, r.Clerk, r.FinanceOfficer',
      size: 3,
    }
  }
  return {
    method: 'GetConfig',
    shape: 'struct { Lane string; Proposer address; Guardians [2]address; ChallengeBlocks int64 }',
    projection: 'r.Lane, r.Proposer, [2]address{r.Guardians[0], r.Guardians[1]}, r.ChallengeBlocks',
    size: 4,
  }
}

function arrayStrings(value: Value, length: number) {
  const list = value?.V?.List
  if (!list || list.length !== length) throw new OnyxError('The chain returned an unexpected array.')
  return list.map(string)
}

function stipendSchedule(value: Value): StipendSchedule {
  const [
    , id, proposer, recipient, amount, everyBlocks, totalPayments, paidCount, approvedHeight, nextDueHeight,
    dueNow, status, memo, votes, voters, stoppedBy, stopReason, lastItemId, paidItems,
  ] = fields(value, 19)
  const state = string(status) as StipendStatus
  if (!STIPEND_STATUSES.includes(state)) throw new OnyxError('The chain returned an unexpected schedule status.')
  return {
    id: number(id),
    proposer: string(proposer),
    recipient: string(recipient),
    amount: number(amount),
    everyBlocks: number(everyBlocks),
    totalPayments: number(totalPayments),
    paidCount: number(paidCount),
    approvedHeight: number(approvedHeight),
    nextDueHeight: number(nextDueHeight),
    dueNow: boolean(dueNow),
    status: state,
    memo: string(memo),
    votes: sliceValues(votes).map(string),
    voters: sliceValues(voters).map(string),
    stoppedBy: string(stoppedBy),
    stopReason: string(stopReason),
    lastItemId: number(lastItemId),
    paidItems: sliceValues(paidItems).map((item) => number(item)),
  }
}

async function readStipendsDetails(
  release: DynamicRelease, path: string, id: string, lane: PolicyLane,
): Promise<PolicyDetails> {
  const configShape = 'struct { Lane string; Approvers []address; Quorum int }'
  const callArgs = `${id}, ${JSON.stringify(lane)}`
  // The schedule counter has no getter; qeval runs inside the package, so read it from the lane.
  const [configData, countData, prunedData, schedulesData] = await evaluate(release, path, `func() (${configShape}, int64, bool, []ScheduleView) {
    c := GetConfig(${callArgs})
    p := mustLane(${callArgs})
    out := []ScheduleView{}
    if p.schedules == nil {
      return ${configShape}{c.Lane, c.Approvers, c.Quorum}, p.lastScheduleID, true, out
    }
    for i := p.lastScheduleID; i >= 1 && len(out) < ${STIPEND_SCHEDULE_LIMIT}; i-- {
      v := GetSchedule(${callArgs}, i)
      if v.Pruned {
        return ${configShape}{c.Lane, c.Approvers, c.Quorum}, p.lastScheduleID, true, []ScheduleView{}
      }
      out = append(out, v)
    }
    return ${configShape}{c.Lane, c.Approvers, c.Quorum}, p.lastScheduleID, false, out
  }()`)
  const [configuredLane, approvers, quorum] = fields(configData, 3)
  if (policyLane(configuredLane, release) !== lane) throw new OnyxError('The chain returned an unexpected policy lane.')
  return {
    kind: 'stipends',
    submitter: '',
    reviewers: sliceValues(approvers).map(string),
    quorum: Number(number(quorum, '32')),
    scheduleCount: number(countData),
    schedulesPruned: boolean(prunedData),
    schedules: sliceValues(schedulesData).map(stipendSchedule),
  }
}

/** One stipends schedule straight from the chain, including ones older than the newest STIPEND_SCHEDULE_LIMIT. */
export async function getStipendSchedule(
  release: OpenRelease, id: string, lane: PolicyLane, scheduleId: string,
): Promise<StipendSchedule> {
  const policy = findPolicy(await getProgram(release, id), lane)
  if (!policy) throw new OnyxError('This team does not exist.', 404)
  if (!policy.registered) throw new OnyxError('This team is still awaiting setup.', 404)
  const kind = await dynamicPolicyKind(release, policy.path, lane)
  if (kind !== 'stipends') throw new OnyxError('Schedules only apply to stipends teams.', 400)
  const [lastData] = await evaluate(release, policy.path, `mustLane(${id}, ${JSON.stringify(lane)}).lastScheduleID`)
  if (BigInt(scheduleId) > BigInt(number(lastData))) throw new OnyxError(`Schedule #${scheduleId} does not exist.`, 404)
  const [result] = await evaluate(release, policy.path, `GetSchedule(${id}, ${JSON.stringify(lane)}, ${scheduleId})`)
  if (boolean(fields(result, 19)[0])) throw new OnyxError('Schedule records were cleared after the fund closed.', 404)
  return stipendSchedule(result)
}

async function readDynamicPolicyRoles(
  release: DynamicRelease, path: string, id: string, lane: PolicyLane, kind: ManagedPolicyKind,
): Promise<PolicyDetails> {
  if (kind === 'stipends') return readStipendsDetails(release, path, id, lane)
  if (kind === 'open_grants') {
    const committeeShape = 'struct { Lane string; Reviewers []address; Quorum int; MaxOpen int; MaxHoldBlocks int64 }'
    const callArgs = `${id}, ${JSON.stringify(lane)}`
    const [committeeData, openAppsData] = await evaluate(release, path, `func() (${committeeShape}, []int64) {
      c := GetCommittee(${callArgs})
      return ${committeeShape}{c.Lane, c.Reviewers, c.Quorum, c.MaxOpen, c.MaxHoldBlocks}, OpenApplications(${callArgs})
    }()`)
    const [configuredLane, reviewers, quorum, maxOpen, maxHoldBlocks] = fields(committeeData, 5)
    if (policyLane(configuredLane, release) !== lane) throw new OnyxError('The chain returned an unexpected policy lane.')
    return {
      kind,
      submitter: '',
      reviewers: sliceValues(reviewers).map(string),
      quorum: Number(number(quorum, '32')),
      maxOpen: Number(number(maxOpen, '32')),
      maxHoldBlocks: number(maxHoldBlocks),
      openApplications: openAppsData !== undefined ? sliceValues(openAppsData).map((value) => number(value)) : [],
    }
  }
  if (kind === 'escalation') {
    const rolesShape = 'struct { Lane string; Requester address; PettyApprover address; FinanceOfficer address; Reviewers []address; Quorum int }'
    const limitsShape = 'struct { PettyLimit int64; StandardLimit int64; PendingPetty int64; PendingStandard int64; PendingETA int64 }'
    const callArgs = `${id}, ${JSON.stringify(lane)}`
    // pendingBy has no getter; qeval runs inside the package, so read it from the lane directly.
    const [rolesData, limitsData, pendingByData] = await evaluate(release, path, `func() (${rolesShape}, ${limitsShape}, address) {
      r := GetRoles(${callArgs})
      l := GetLimits(${callArgs})
      return ${rolesShape}{r.Lane, r.Requester, r.PettyApprover, r.FinanceOfficer, r.Reviewers, r.Quorum},
        ${limitsShape}{l.PettyLimit, l.StandardLimit, l.PendingPetty, l.PendingStandard, l.PendingETA},
        mustLane(${callArgs}).pendingBy
    }()`)
    const [configuredLane, requester, pettyApprover, financeOfficer, reviewers, quorum] = fields(rolesData, 6)
    if (policyLane(configuredLane, release) !== lane) throw new OnyxError('The chain returned an unexpected policy lane.')
    const [pettyLimit, standardLimit, pendingPetty, pendingStandard, pendingETA] = fields(limitsData, 5)
    return {
      kind,
      submitter: string(requester),
      pettyApprover: string(pettyApprover),
      financeOfficer: string(financeOfficer),
      reviewers: sliceValues(reviewers).map(string),
      quorum: Number(number(quorum, '32')),
      limits: {
        pettyLimit: number(pettyLimit),
        standardLimit: number(standardLimit),
        pendingPetty: number(pendingPetty),
        pendingStandard: number(pendingStandard),
        pendingETA: number(pendingETA),
        ...(pendingByData !== undefined && { pendingBy: string(pendingByData) }),
      },
    }
  }
  // Stored role structs can be returned as Amino references. Copy them in the query.
  const { method, shape, projection, size } = roleViewSpec(release, kind)
  const callArgs = hasMultiAsset(release) ? `${id}, ${JSON.stringify(lane)}` : id
  const [data] = await evaluate(release, path, `func() ${shape} {
    r := ${method}(${callArgs})
    return ${shape}{${projection}}
  }()`)
  const [configuredLane, submitter, role, extra] = fields(data, size)
  if (policyLane(configuredLane, release) !== lane) throw new OnyxError('The chain returned an unexpected policy lane.')
  if (kind === 'optimistic') {
    return {
      kind, submitter: string(submitter), reviewers: [], guardians: arrayStrings(role, 2),
      challengeBlocks: number(extra),
    }
  }
  if (kind === 'maintenance' && hasMultiAsset(release)) {
    return {
      kind, submitter: string(submitter), reviewers: sliceValues(role).map(string),
      quorum: Number(number(extra, '32')),
    }
  }
  const reviewers = kind === 'maintenance' ? arrayStrings(role, 3) : [string(role)]
  return { kind, submitter: string(submitter), reviewers }
}

export async function getItemDetails(
  release: Release,
  id: string,
  lane: PolicyLane,
  item: string,
): Promise<ItemDetails & { reservation: Reservation }> {
  const policy = findPolicy(await getProgram(release, id), lane)
  if (!policy) throw new OnyxError('This spending policy does not exist.', 404)
  const { path, registered } = policy
  if (!registered) throw new OnyxError('This policy is still awaiting setup.', 404)
  if (hasDynamicLanes(release)) {
    return readDynamicItemDetails(release, path, id, lane, item, await dynamicPolicyKind(release, path, lane))
  }
  if (!isLane(lane)) throw new OnyxError('This legacy policy lane is invalid.', 400)
  const method = lane === 'maintenance' ? 'GetMilestone' : 'GetExpense'
  const [result] = await evaluate(release, path, `${method}(${id}, ${item})`)
  const [evidence, decision, record] = fields(result, 3)
  const votes = lane === 'maintenance' ? decision.V?.List?.map(string) : [string(decision)]
  if (!votes) throw new OnyxError('The chain returned unexpected votes.')
  return { evidence: string(evidence), votes, reservation: reservation(record, release) }
}

const dynamicItemViews: Record<Exclude<ManagedPolicyKind, 'stipends'>, string> = {
  maintenance: 'GetMilestone',
  reimbursements: 'GetExpense',
  optimistic: 'GetProposal',
  escalation: 'GetRequest',
  open_grants: 'GetApplication',
}

async function readDynamicItemDetails(
  release: DynamicRelease, path: string, id: string, lane: PolicyLane, item: string, kind: PolicyKind,
): Promise<ItemDetails & { reservation: Reservation }> {
  // Stipend payments are reserved and approved in one PayDue call, so the treasury record is the whole story.
  if (kind === 'custom' || kind === 'stipends') {
    const [data] = await evaluate(release, realms(release).treasury, `GetReservation(${id}, "${lane}", ${item})`)
    return { evidence: '', votes: [], reservation: reservation(data, release) }
  }
  const method = dynamicItemViews[kind]
  const callArgs = hasMultiAsset(release) ? `${id}, ${JSON.stringify(lane)}, ${item}` : `${id}, ${item}`
  if (hasMultiAsset(release) && kind === 'escalation') {
    const laneArg = JSON.stringify(lane)
    let results: Value[]
    try {
      // submittedBy and financeVoter are not on RequestView; qeval runs inside the package.
      results = await evaluate(release, 
        path,
        `func() (RequestView, address, address) {
          r := ${method}(${callArgs})
          if r.Pruned {
            return r, "", ""
          }
          req := mustLane(${id}, ${laneArg}).mustRequest(${item})
          return r, req.submittedBy, req.financeVoter
        }()`,
      )
      if (results[0]?.V?.Fields?.length !== 10) {
        results = await evaluate(release, path, `${method}(${callArgs})`)
      }
    } catch (error) {
      if (
        (error instanceof OnyxError && error.status === 404) ||
        (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError'))
      ) {
        throw error
      }
      results = await evaluate(release, path, `${method}(${callArgs})`)
    }
    const [result, submittedByData, financeVoterData] = results
    const [pruned, evidence, tier, exposure, financeVote, approvedAmount, reason, votes, voters, entry] = fields(result, 10)
    if (boolean(pruned)) throw new OnyxError('This request was pruned after the program closed.', 404)
    const note = string(reason)
    const partial = number(approvedAmount)
    const submitter = submittedByData !== undefined ? string(submittedByData) : ''
    const finVoter = financeVoterData !== undefined ? string(financeVoterData) : ''
    return {
      evidence: string(evidence),
      ...(submitter && { submittedBy: submitter }),
      tier: Number(number(tier, '32')),
      exposure: number(exposure),
      financeVote: string(financeVote),
      ...(finVoter && { financeVoter: finVoter }),
      ...(partial !== '0' && { approvedAmount: partial }),
      ...(note && { reason: note }),
      votes: sliceValues(votes).map(string),
      voters: sliceValues(voters).map(string),
      reservation: reservation(entry, release),
    }
  }
  const [result] = await evaluate(release, path, `${method}(${callArgs})`)
  if (hasMultiAsset(release)) {
    if (kind === 'open_grants') {
      const [pruned, evidence, applicant, votes, voters, amounts, reasons, entry] = fields(result, 8)
      if (boolean(pruned)) throw new OnyxError('This application was pruned after the program closed.', 404)
      const applicantAddress = string(applicant)
      return {
        evidence: string(evidence),
        applicant: applicantAddress,
        ...(applicantAddress && { submittedBy: applicantAddress }),
        votes: sliceValues(votes).map(string),
        voters: sliceValues(voters).map(string),
        amounts: sliceValues(amounts).map((value) => number(value)),
        reasons: sliceValues(reasons).map(string),
        reservation: reservation(entry, release),
      }
    }
    if (kind === 'optimistic') {
      const [pruned, evidence, challengeEnd, vetoedBy, vetoReason, settled, entry] = fields(result, 7)
      if (boolean(pruned)) throw new OnyxError('This proposal was pruned after the program closed.', 404)
      return {
        evidence: string(evidence),
        votes: [],
        challengeEnd: number(challengeEnd),
        vetoedBy: string(vetoedBy),
        vetoReason: string(vetoReason),
        settled: boolean(settled),
        reservation: reservation(entry, release),
      }
    }
    if (kind === 'maintenance') {
      const [evidence, votes, voters, entry, pruned] = fields(result, 5)
      if (boolean(pruned)) throw new OnyxError('This milestone was pruned after the program closed.', 404)
      return {
        evidence: string(evidence),
        votes: sliceValues(votes).map(string),
        voters: sliceValues(voters).map(string),
        reservation: reservation(entry, release),
      }
    }
    const entries = result?.V?.Fields
    if (!entries || (hasEarmarks(release) ? entries.length !== 7 : (entries.length !== 4 && entries.length !== 5))) {
      throw new OnyxError('The chain returned an unexpected record.')
    }
    const [pruned, evidence, decision, entry, submittedBy, approvedAmount, reason] = entries
    if (boolean(pruned)) throw new OnyxError('This expense was pruned after the program closed.', 404)
    const clerk = submittedBy ? string(submittedBy) : ''
    const partial = approvedAmount ? number(approvedAmount) : '0'
    const note = reason ? string(reason) : ''
    return {
      evidence: string(evidence),
      ...(clerk && { submittedBy: clerk }),
      ...(partial !== '0' && { approvedAmount: partial }),
      ...(note && { reason: note }),
      votes: [string(decision)],
      reservation: reservation(entry, release),
    }
  }
  if (kind === 'optimistic') {
    const [evidence, challengeEnd, vetoedBy, vetoReason, settled, entry] = fields(result, 6)
    return {
      evidence: string(evidence),
      votes: [],
      challengeEnd: number(challengeEnd),
      vetoedBy: string(vetoedBy),
      vetoReason: string(vetoReason),
      settled: boolean(settled),
      reservation: reservation(entry, release),
    }
  }
  if (kind === 'maintenance') {
    const [evidence, votes, voters, entry] = fields(result, 4)
    return {
      evidence: string(evidence), votes: arrayStrings(votes, 3), voters: arrayStrings(voters, 3),
      reservation: reservation(entry, release),
    }
  }
  const [evidence, decision, entry] = fields(result, 3)
  return { evidence: string(evidence), votes: [string(decision)], reservation: reservation(entry, release) }
}

async function getDynamicReviewQueue(
  release: DynamicRelease, id: string, lane: PolicyLane, path: string, offset: number, address: string,
): Promise<ActivityPage> {
  const kind = await dynamicPolicyKind(release, path, lane)
  // Stipend payments are approved as they are reserved; schedule votes are read from the team itself.
  if (kind === 'custom' || kind === 'stipends') return { items: [], next: null }
  const roles = await readDynamicPolicyRoles(release, path, id, lane, kind)
  if (kind === 'escalation') {
    const isPetty = roles.pettyApprover === address
    const isFinance = roles.financeOfficer === address
    const reviewerIndex = roles.reviewers.indexOf(address)
    if (!isPetty && !isFinance && reviewerIndex < 0) return { items: [], next: null }
    return collectReviewPage(release, id, lane, offset, address, async (items) => {
      const conditions = items.map(({ id: item }) => {
        const view = `${dynamicItemViews.escalation}(${id}, ${JSON.stringify(lane)}, ${item})`
        const checks: string[] = []
        if (isPetty) checks.push('r.Tier == 1')
        if (isFinance) checks.push('(r.Tier == 2 || (r.Tier == 3 && r.FinanceVote == ""))')
        if (reviewerIndex >= 0) {
          const unvoted = Array.from(
            { length: roles.reviewers.length },
            (_, seat) => `string(r.Voters[${seat}]) != ${JSON.stringify(address)}`,
          )
          checks.push(`(r.Tier == 3 && r.Votes[${reviewerIndex}] == "" && ${unvoted.join(' && ')})`)
        }
        return `func() bool { r := ${view}; return ${checks.join(' || ')} }()`
      })
      const [eligible] = await evaluate(release, path, `[]bool{${conditions.join(', ')}}`)
      return sliceValues(eligible).map(boolean)
    })
  }
  const index = (roles.guardians ?? roles.reviewers).indexOf(address)
  if (index < 0) return { items: [], next: null }
  const checksSubmitter = (hasEarmarks(release) && kind === 'reimbursements') ||
    (release === '4' && kind === 'reimbursements' && path === realms('4').reimbursements.replace('/v4', '/v5'))

  return collectReviewPage(release, id, lane, offset, kind === 'optimistic' ? undefined : address, async (items) => {
    const conditions = items.map(({ id: item }) => {
      const view = hasMultiAsset(release)
        ? `${dynamicItemViews[kind]}(${id}, ${JSON.stringify(lane)}, ${item})`
        : `${dynamicItemViews[kind]}(${id}, ${item})`
      if (kind === 'optimistic') return `${view}.ChallengeEnd > height`
      if (kind === 'reimbursements') {
        return checksSubmitter
          ? `func() bool { e := ${view}; return e.Decision == "" && string(e.SubmittedBy) != ${JSON.stringify(address)} }()`
          : `${view}.Decision == ""`
      }
      const unvoted = Array.from(
        { length: roles.reviewers.length },
        (_, seat) => `string(m.Voters[${seat}]) != ${JSON.stringify(address)}`,
      )
      return `func() bool { m := ${view}; return m.Votes[${index}] == "" && ${unvoted.join(' && ')} }()`
    })
    const matches = `[]bool{${conditions.join(', ')}}`
    if (kind === 'optimistic') {
      const { values: [eligible], height } = await evaluateWithHeight(release, path, 1, (source) =>
        `func() ([]bool, int64) { height := int64(${source}); return ${matches}, height }()`,
      )
      if (height === '0') throw new OnyxError('The chain could not confirm the current block height.')
      return sliceValues(eligible).map(boolean)
    }
    const [eligible] = await evaluate(release, path, matches)
    return sliceValues(eligible).map(boolean)
  })
}
