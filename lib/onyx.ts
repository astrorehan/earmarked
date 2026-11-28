import {
  isNonNegativeInt64,
  isLane,
  isPositiveInt64,
  normalizeHash,
  realms,
  type ActivityPage,
  type Claim,
  type Directory,
  type ItemDetails,
  type ItemFilter,
  type ItemStatus,
  type Lane,
  type Policy,
  type PolicyDetails,
  type Program,
  type ProgramStatus,
  type Release,
  type Reservation,
  type Workspace,
  PAGE_SIZE,
  RELEASES,
  RPC_URL,
} from './budget'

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

async function queryOnyx(path: string, input: string) {
  const url = new URL('/abci_query', RPC_URL)
  url.searchParams.set('path', JSON.stringify(path))
  url.searchParams.set('data', `0x${Buffer.from(input, 'utf8').toString('hex')}`)
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new OnyxError('Onyx is temporarily unavailable.')
  const body = await response.json()
  const query = body.result?.response
  const reply = query?.ResponseBase
  if (reply?.Error?.value?.includes('not found')) {
    throw new OnyxError('This record could not be found on Onyx.', 404)
  }
  if (reply?.Error || !reply?.Data) throw new OnyxError('Onyx could not load this record.')
  return Buffer.from(reply.Data, 'base64').toString('utf8')
}

async function evaluate(realm: string, expression: string): Promise<Value[]> {
  const data = await queryOnyx('vm/qeval_json', `${realm}.${expression}`)
  const decoded = JSON.parse(data)
  if (!Array.isArray(decoded.results)) throw new OnyxError('Onyx returned an unexpected response.')
  return decoded.results
}

function number(value: Value, type = '1024'): string {
  if (value?.T?.value !== type) throw new OnyxError('Onyx returned an unexpected number.')
  if (!value.N) return '0'
  // Amino encodes Gno's numeric slot as eight little-endian bytes and omits zero values.
  const bytes = Buffer.from(value.N, 'base64')
  if (bytes.length !== 8) throw new OnyxError('Onyx returned an unexpected number.')
  return bytes.readBigInt64LE().toString()
}

function boolean(value: Value) {
  return number(value, '4') === '1'
}

function string(value: Value): string {
  if (value?.T?.value !== '16' && value?.T?.ID !== '.uverse.address') {
    throw new OnyxError('Onyx returned unexpected text.')
  }
  return value.V?.value ?? ''
}

function fields(value: Value, length: number) {
  const entries = value?.V?.Fields
  if (!entries || entries.length !== length)
    throw new OnyxError('Onyx returned an unexpected record.')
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

function program(value: Value, release: Release): Program {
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
    ledger,
    maintenance,
    reimbursements,
  ] = fields(value, 12)
  const [funded, available, reserved, claimable, paid] = fields(ledger, 5)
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
    balance: {
      funded: number(funded),
      available: number(available),
      reserved: number(reserved),
      claimable: number(claimable),
      paid: number(paid),
    },
    policies: { maintenance: policy(maintenance), reimbursements: policy(reimbursements) },
  }
}

function reservation(value: Value): Reservation {
  const [id, laneValue, recipient, amount, status, period, deadline, canExpire, paid] = fields(
    value,
    9,
  )
  const lane = string(laneValue)
  if (!isLane(lane)) throw new OnyxError('Onyx returned an unexpected spending policy.')
  return {
    id: number(id),
    lane,
    recipient: string(recipient),
    amount: number(amount),
    status: string(status) as ItemStatus,
    period: number(period),
    deadline: number(deadline),
    canExpire: boolean(canExpire),
    paid: boolean(paid),
  }
}

function claim(value: Value): Claim | null {
  const [exists, recipient, amount, paid] = fields(value, 4)
  return boolean(exists)
    ? { recipient: string(recipient), amount: number(amount), paid: boolean(paid) }
    : null
}

function sliceValues(value: Value): Value[] {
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
    throw new OnyxError('Onyx returned an unexpected list.')
  }
  return list.slice(offset, offset + length)
}

function activityPage(value: Value, offset: number): ActivityPage {
  const rows = sliceValues(value)
  return {
    items: rows.slice(0, PAGE_SIZE).map(reservation),
    next: rows.length > PAGE_SIZE ? offset + PAGE_SIZE : null,
  }
}

export async function getWorkspace(release: Release, id: string): Promise<Workspace> {
  const [[summary, refund, maintenance, reimbursements], height] = await Promise.all([
    evaluate(
      realms(release).treasury,
      `func() (ProgramView, ClaimView, []ReservationView, []ReservationView) { return GetProgram(${id}), GetClaim(${id}, "refund", 0), ListReservations(${id}, "maintenance", 0, ${PAGE_SIZE + 1}), ListReservations(${id}, "reimbursements", 0, ${PAGE_SIZE + 1}) }()`,
    ),
    getChainHeight().catch(() => '0'),
  ])
  return {
    height,
    program: program(summary, release),
    refund: claim(refund),
    activity: {
      maintenance: activityPage(maintenance, 0),
      reimbursements: activityPage(reimbursements, 0),
    },
  }
}

async function getChainHeight() {
  const response = await fetch(new URL('/status', RPC_URL), {
    cache: 'no-store',
    signal: AbortSignal.timeout(5_000),
  })
  if (!response.ok) return '0'
  const body = await response.json()
  const height = String(body.result?.sync_info?.latest_block_height ?? '')
  return isPositiveInt64(height) ? height : '0'
}

const filters = {
  pending: 'r.Status == "reserved" && !r.ExpiredAtHeight',
  expiring: 'r.ExpiredAtHeight',
  claimable: 'r.Status == "approved" && !r.Paid',
  paid: 'r.Paid',
  closed: 'r.Status == "rejected" || r.Status == "expired"',
}

export async function getActivity(
  release: Release,
  id: string,
  lane: Lane,
  offset: number,
  filter: ItemFilter,
  address?: string,
): Promise<ActivityPage> {
  const treasury = realms(release).treasury
  if (filter === 'review') {
    const policy = (await getProgram(release, id)).policies[lane]
    if (!policy.registered || !address) return { items: [], next: null }
    const { reviewers } = await readPolicyRoles(policy.path, id, lane)
    const index = reviewers.indexOf(address)
    if (index < 0) return { items: [], next: null }

    const pending = await getActivity(release, id, lane, offset, 'pending')
    const items = pending.items.filter((item) => item.recipient !== address)
    if (items.length === 0) return { ...pending, items }

    const decisions = items.map(({ id: item }) =>
      lane === 'maintenance'
        ? `GetMilestone(${id}, ${item}).Votes[${index}]`
        : `GetExpense(${id}, ${item}).Decision`,
    )
    const [decisionList] = await evaluate(policy.path, `[]string{${decisions.join(', ')}}`)
    const votes = sliceValues(decisionList).map(string)
    return { ...pending, items: items.filter((_, i) => votes[i] === '') }
  }
  if (filter !== 'all') {
    const condition =
      filter === 'mine'
        ? `r.Status == "approved" && !r.Paid && string(r.Recipient) == ${JSON.stringify(address)}`
        : filters[filter]
    const [page, next] = await evaluate(
      treasury,
      `func() ([]ReservationView, int64) {
      rows := []ReservationView{}
      cursor := int64(${offset})
      for i := 0; i < 5; i++ {
        batch := ListReservations(${id}, "${lane}", int(cursor), 20)
        for _, r := range batch {
          if ${condition} {
            if len(rows) == ${PAGE_SIZE} { return rows, cursor }
            rows = append(rows, r)
          }
          cursor++
        }
        if len(batch) < 20 { return rows, -1 }
      }
      return rows, cursor
    }()`,
    )
    const cursor = Number(number(next))
    return { items: sliceValues(page).map(reservation), next: cursor < 0 ? null : cursor }
  }
  const [page] = await evaluate(
    treasury,
    `ListReservations(${id}, "${lane}", ${offset}, ${PAGE_SIZE + 1})`,
  )
  return activityPage(page, offset)
}

export async function getProgram(release: Release, id: string) {
  const [summary] = await evaluate(realms(release).treasury, `GetProgram(${id})`)
  return program(summary, release)
}

export async function getLatestProgram(release: Release) {
  const [id] = await evaluate(realms(release).treasury, 'LatestProgramID()')
  return { id: number(id) }
}

export async function getDirectory(release: Release, before?: string): Promise<Directory> {
  const [data] = await evaluate(
    realms(release).treasury,
    `func() []ProgramView {
    results := []ProgramView{}
    latest := LatestProgramID()
    ${before ? `if latest >= ${before} { latest = ${before} - 1 }` : ''}
    for id := latest; id > 0 && len(results) < ${PAGE_SIZE + 1}; id-- {
      results = append(results, GetProgram(id))
    }
    return results
  }()`,
  )
  const items = sliceValues(data)
  const programs = items.slice(0, PAGE_SIZE).map((record) => {
    const { id, sponsor, status, balance } = program(record, release)
    return { id, release, sponsor, status, balance }
  })
  return { programs, next: items.length > PAGE_SIZE ? programs.at(-1)!.id : null }
}

export async function getPeriodUsage(release: Release, id: string, period: string) {
  const [maintenance, reimbursements] = await evaluate(
    realms(release).treasury,
    `func() (int64, int64) {
      if ${period} > GetProgram(${id}).CurrentPeriod { panic("period not found") }
      return GetPeriodUsage(${id}, ${period})
    }()`,
  )
  return { maintenance: number(maintenance), reimbursements: number(reimbursements) }
}

export async function getWalletBalance(address: string) {
  const value: unknown = JSON.parse(await queryOnyx(`bank/balances/${address}`, ''))
  const coin =
    typeof value === 'string'
      ? value.split(',').find((entry) => /^\d+ugnot$/.test(entry))
      : undefined
  return { balance: coin?.slice(0, -5) ?? '0' }
}

export async function checkPolicyAdapter(path: string, lane: Lane, release: Release) {
  const expected = realms(release)
  if (path === expected[lane]) return
  if (RELEASES.some((version) => Object.values(realms(version)).includes(path))) {
    throw new OnyxError('Choose the matching policy for this treasury version.', 400)
  }
  const metadata = JSON.parse(await queryOnyx('vm/qpkgmeta_json', path))
  if (metadata?.status !== 'live') throw new OnyxError('This policy is not active on Onyx.', 400)
  const functions = JSON.parse(await queryOnyx('vm/qfuncs', path))
  if (!Array.isArray(functions)) throw new OnyxError('Onyx could not read this policy interface.')
  const maintenance = lane === 'maintenance'
  const required: [string, number][] = [
    ['Configure', maintenance ? 6 : 4],
    [maintenance ? 'SubmitMilestone' : 'SubmitExpense', 7],
    [maintenance ? 'Vote' : 'Decide', 5],
    ['GetRoles', 1],
    [maintenance ? 'GetMilestone' : 'GetExpense', 2],
  ]
  if (
    !required.every(([name, count]) =>
      functions.some((fn) => fn.FuncName === name && fn.Params?.length === count),
    )
  )
    throw new OnyxError('This realm does not expose the expected policy interface.', 400)
}

export async function getTransaction(hash: string) {
  const url = new URL('/tx', RPC_URL)
  url.searchParams.set('hash', `0x${hash}`)
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new OnyxError('Onyx is temporarily unavailable.')
  const body = await response.json()
  const receipt = body.result?.tx_result?.ResponseBase
  if (!receipt) return { status: 'submitted', id: null }
  if (receipt.Error)
    return {
      status: 'rejected',
      id: null,
      error: receipt.Error.value ?? 'Onyx rejected the transaction.',
    }
  const events: { type: string; pkg_path: string; attrs: { key: string; value: string }[] }[] =
    receipt.Events ?? []
  const event = events.find(
    (item) =>
      item.type === 'ProgramCreated' &&
      RELEASES.some((release) => item.pkg_path === realms(release).treasury),
  )
  const release = RELEASES.find((version) => event?.pkg_path === realms(version).treasury)
  return {
    status: 'confirmed',
    id: event?.attrs?.find((attribute) => attribute.key === 'program')?.value ?? null,
    release,
  }
}

export async function getPolicyDetails(
  release: Release,
  id: string,
  lane: Lane,
): Promise<PolicyDetails> {
  const { path, registered } = (await getProgram(release, id)).policies[lane]
  if (!registered) throw new OnyxError('This policy is still awaiting setup.', 404)
  return readPolicyRoles(path, id, lane)
}

async function readPolicyRoles(path: string, id: string, lane: Lane): Promise<PolicyDetails> {
  if (lane === 'maintenance') {
    const [submitter, ...reviewers] = await evaluate(
      path,
      `func() (address, address, address, address) { r := GetRoles(${id}); return r.Coordinator, r.Reviewers[0], r.Reviewers[1], r.Reviewers[2] }()`,
    )
    return { submitter: string(submitter), reviewers: reviewers.map(string) }
  }
  const [submitter, reviewer] = await evaluate(
    path,
    `func() (address, address) { r := GetRoles(${id}); return r.Clerk, r.FinanceOfficer }()`,
  )
  return { submitter: string(submitter), reviewers: [string(reviewer)] }
}

export async function getItemDetails(
  release: Release,
  id: string,
  lane: Lane,
  item: string,
): Promise<ItemDetails & { reservation: Reservation }> {
  const method = lane === 'maintenance' ? 'GetMilestone' : 'GetExpense'
  const { path, registered } = (await getProgram(release, id)).policies[lane]
  if (!registered) throw new OnyxError('This policy is still awaiting setup.', 404)
  const [result] = await evaluate(path, `${method}(${id}, ${item})`)
  const [evidence, decision, record] = fields(result, 3)
  const votes = lane === 'maintenance' ? decision.V?.List?.map(string) : [string(decision)]
  if (!votes) throw new OnyxError('Onyx returned unexpected votes.')
  return { evidence: string(evidence), votes, reservation: reservation(record) }
}
