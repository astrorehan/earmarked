import {
  hasDynamicLanes,
  hasEarmarks,
  hasMultiAsset,
  hasOpenFunding,
  isLane,
  isNonNegativeInt64,
  isPolicyLane,
  isPositiveInt64,
  normalizeHash,
  programPolicies,
  realms,
  type CapEvent,
  type Cursor,
  type HistoryEvent,
  type HistoryPage,
  type Program,
  type Release,
  type WalletPrograms,
} from './budget'
import { OnyxError } from './onyx'

const INDEXER = 'https://indexer.onyx.testnets.gno.land/graphql/query'
const TRANSACTIONS_PER_PAGE = 15
const deploymentBlock: Record<Release, number> = { '1': 1466570, '2': 1468424, '3': 1552677, '4': 1562614, '5': 1670512, '6': 1690052 }

type ChainEvent = {
  type?: string
  pkg_path?: string
  attrs?: { key: string; value: string }[]
}
type IndexedTransaction = {
  hash: string
  block_height: number
  index: number
  response?: { events: ChainEvent[] }
  messages?: { value?: { pkg_path?: string; func?: string; args?: string[] } }[]
}

function withEvent(path: string, type?: string, key?: string, value?: string) {
  return {
    response: {
      events: {
        GnoEvent: {
          pkg_path: { eq: path },
          ...(type && { type: { eq: type } }),
          ...(key && { attrs: { key: { eq: key }, value: { eq: value } } }),
        },
      },
    },
  }
}

async function indexedTransactions(
  release: Release,
  filter: Record<string, unknown>,
  cursor: Cursor | undefined,
  includeCalls: boolean,
) {
  const before = cursor && {
    _or: [
      { block_height: { lt: cursor.height } },
      { block_height: { eq: cursor.height }, index: { lt: cursor.index } },
    ],
  }
  const where = {
    ...filter,
    success: { eq: true },
    block_height: { gt: deploymentBlock[release] },
    ...(before && { _and: [before] }),
  }
  const query = `query($where: FilterTransaction!, $limit: Int!) {
    latestBlockHeight
    getTransactions(where: $where, order: {heightAndIndex: DESC}, limit: $limit) {
      hash block_height index
      response { events { ... on GnoEvent { type pkg_path attrs { key value } } } }
      ${includeCalls ? 'messages { value { ... on MsgCall { pkg_path func args } } }' : ''}
    }
  }`
  const response = await fetch(INDEXER, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { where, limit: TRANSACTIONS_PER_PAGE + 1 } }),
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok) throw new OnyxError('The Onyx transaction index is temporarily unavailable.')
  const { data, errors } = await response.json()
  if (
    errors?.length ||
    !Number.isInteger(data?.latestBlockHeight) ||
    (data.getTransactions !== null && !Array.isArray(data.getTransactions))
  )
    throw new OnyxError('The Onyx index could not load these transactions. Try again.')
  const records: IndexedTransaction[] = data.getTransactions ?? []
  const items = records.slice(0, TRANSACTIONS_PER_PAGE)
  const last = items.at(-1)
  return {
    items,
    indexedHeight: Number(data.latestBlockHeight),
    next:
      records.length > TRANSACTIONS_PER_PAGE && last
        ? { height: last.block_height, index: last.index }
        : null,
  }
}

function attributes(event: ChainEvent) {
  return Object.fromEntries((event.attrs ?? []).map(({ key, value }) => [key, value]))
}

export function historyAmount(attrs: Record<string, string>) {
  return attrs.amount ?? attrs.refund ?? attrs.reserve_floor ?? attrs.forwarded ?? attrs.redeemed
}

export function historyActor(type: string, attrs: Record<string, string>) {
  const actor = attrs.actor ?? attrs.reviewer ?? attrs.officer ?? attrs.sponsor ?? attrs.recipient ??
    attrs.guardian ?? attrs.proposer ?? attrs.coordinator ?? attrs.clerk ?? attrs.donor ??
    attrs.requester ?? attrs.applicant ?? attrs.petty_approver ?? attrs.finance_officer ?? attrs.refund_to
  if (type === 'ProgramFunded') return attrs.funder ?? actor
  if (type === 'Redeemed') return attrs.donor ?? actor
  // stipends/v6 names the payee on proposals and the voter as approver; neither is "recipient first".
  if (type === 'ScheduleProposed') return attrs.proposer ?? actor
  if (type === 'ScheduleVote') return attrs.approver ?? actor
  return actor
}

export async function getHistory(program: Program, cursor?: Cursor): Promise<HistoryPage> {
  const releaseRealms = realms(program.release)
  const treasury = releaseRealms.treasury
  const pathLanes = new Map(programPolicies(program).map(({ path, lane }) => [path, lane]))
  const paths = [treasury, ...pathLanes.keys(), ...(hasOpenFunding(program.release) ? [realms(program.release).deposit] : [])]
  const { items, indexedHeight, next } = await indexedTransactions(
    program.release,
    { _or: paths.map((path) => withEvent(path, undefined, 'program', program.id)) },
    cursor,
    false,
  )
  const transactions = items.flatMap((tx) => {
    const hash = normalizeHash(tx.hash)
    if (!hash) return []
    const events: HistoryEvent[] = []
    for (const event of tx.response?.events ?? []) {
      if (!event.type || !event.pkg_path || !paths.includes(event.pkg_path)) continue
      const attrs = attributes(event)
      if (attrs.program !== program.id) continue
      const eventLane = hasDynamicLanes(program.release) ? isPolicyLane(attrs.lane, program.release) : isLane(attrs.lane)
      const lane = eventLane || attrs.lane === 'refund' ? attrs.lane : pathLanes.get(event.pkg_path)
      const amount = historyAmount(attrs)
      const earmark = Object.hasOwn(attrs, 'earmark') ? attrs.earmark : undefined
      const recipient = attrs.recipient ?? (
        event.type === 'DepositRefunded' || event.type === 'DepositReturned' || event.type === 'DepositRescued'
          ? attrs.refund_to
          : undefined
      )
      events.push({
        type: event.type,
        lane,
        item: isPositiveInt64(attrs.item) ? attrs.item : undefined,
        amount: isNonNegativeInt64(amount) ? amount : undefined,
        period: isNonNegativeInt64(attrs.period) ? attrs.period : undefined,
        actor: historyActor(event.type, attrs),
        ...(recipient && { recipient }),
        decision: attrs.decision,
        ...(earmark !== undefined && { earmark }),
        ...(isNonNegativeInt64(attrs.requested) && { requested: attrs.requested }),
        ...(isNonNegativeInt64(attrs.released) && { released: attrs.released }),
        ...(attrs.memo && { memo: attrs.memo }),
        ...(attrs.note && { note: attrs.note }),
        ...(attrs.reason && { reason: attrs.reason }),
        ...(attrs.tier && { tier: attrs.tier }),
        ...(isNonNegativeInt64(attrs.exposure) && { exposure: attrs.exposure }),
        ...(event.type === 'DepositRescued' && attrs.asset && { asset: attrs.asset }),
      })
    }
    return events.length ? [{ hash, height: tx.block_height, index: tx.index, events }] : []
  })
  return { transactions, indexedHeight, next }
}

function argHasAddress(arg: string, address: string) {
  return arg === address || arg.split(',').some((part) => part.trim() === address)
}

export async function getWalletPrograms(
  release: Release,
  address: string,
  cursor?: Cursor,
): Promise<WalletPrograms> {
  const { treasury, maintenance, reimbursements, optimistic, escalation, openGrants } = realms(release)
  const multiAsset = hasMultiAsset(release)
  const earmarks = hasEarmarks(release)
  const rotations = [
    { path: maintenance, type: 'ReviewerRotated', roles: ['reviewer'] },
    { path: reimbursements, type: 'RolesRotated', roles: ['clerk', 'finance'] },
    ...(optimistic ? [{ path: optimistic, type: 'GuardianRotated', roles: ['guardian'] }] : []),
    ...(multiAsset ? [{ path: maintenance, type: 'CoordinatorRotated', roles: ['coordinator'] }] : []),
    ...(multiAsset && optimistic ? [{ path: optimistic, type: 'ProposerRotated', roles: ['proposer'] }] : []),
    ...(multiAsset ? [{ path: treasury, type: 'SponsorTransferred', roles: ['sponsor'] }] : []),
    ...(escalation ? [{ path: escalation, type: 'EscalationRolesRotated', roles: ['requester', 'petty_approver', 'finance'] }] : []),
    ...(openGrants ? [{ path: openGrants, type: 'ReviewerRotated', roles: ['reviewer'] }] : []),
  ]
  const { items, next } = await indexedTransactions(
    release,
    {
      _or: [
        withEvent(treasury, 'ProgramCreated', 'sponsor', address),
        withEvent(treasury, 'Reserved', 'recipient', address),
        {
          ...withEvent(treasury, 'PolicyRegistered'),
          messages: { value: { MsgCall: { func: { eq: 'Configure' }, args: { like: address } } } },
        },
        ...rotations.flatMap(({ path, type, roles }) => roles.map((role) => withEvent(path, type, role, address))),
        ...(escalation ? [{
          ...withEvent(escalation, 'EscalationRolesRotated'),
          messages: { value: { MsgCall: { func: { eq: 'RotateRoles' }, args: { like: address } } } },
        }] : []),
        ...(earmarks ? [withEvent(treasury, 'ProgramFunded', 'funder', address)] : []),
      ],
    },
    cursor,
    true,
  )
  const ids = new Set<string>()
  for (const tx of items) {
    for (const event of tx.response?.events ?? []) {
      const attrs = attributes(event)
      if (!isPositiveInt64(attrs.program)) continue
      const rotation = rotations.some(({ path, type, roles }) =>
        event.pkg_path === path && event.type === type && roles.some((role) => attrs[role] === address),
      ) || Boolean(
        escalation &&
        event.pkg_path === escalation &&
        event.type === 'EscalationRolesRotated' &&
        tx.messages?.some(
          ({ value }) =>
            value?.func === 'RotateRoles' &&
            value.pkg_path === escalation &&
            value.args?.[0] === attrs.program &&
            value.args.slice(1).some((arg) => argHasAddress(arg, address)),
        ),
      )
      const treasuryEvent = event.pkg_path === treasury && (
        (event.type === 'ProgramCreated' && attrs.sponsor === address) ||
        (event.type === 'Reserved' && attrs.recipient === address) ||
        (earmarks && event.type === 'ProgramFunded' && attrs.funder === address) ||
        (event.type === 'PolicyRegistered' &&
          tx.messages?.some(
            ({ value }) =>
              value?.func === 'Configure' &&
              value.pkg_path === attrs.path &&
              value.args?.[0] === attrs.program &&
              value.args.slice(1).some((arg) => argHasAddress(arg, address)),
          ))
      )
      if (rotation || treasuryEvent) ids.add(attrs.program)
    }
  }
  return { ids: [...ids], next }
}

const CAP_EVENT_PAGES = 5
const CAP_EVENTS_PER_PAGE = 50

/**
 * Lists every cap a program's lanes have had, oldest first. Returns null when the index cannot
 * be read or holds more history than this reader pages through.
 */
export async function getCapHistory(release: Release, programId: string): Promise<CapEvent[] | null> {
  const treasury = realms(release).treasury
  const types = ['PolicyAdded', 'PolicyCapsUpdated']
  const events: CapEvent[] = []
  let after: Cursor | undefined
  for (let page = 0; page < CAP_EVENT_PAGES; page++) {
    const where = {
      success: { eq: true },
      block_height: { gt: deploymentBlock[release] },
      _or: types.map((type) => withEvent(treasury, type, 'program', programId)),
      ...(after && {
        _and: [{
          _or: [
            { block_height: { gt: after.height } },
            { block_height: { eq: after.height }, index: { gt: after.index } },
          ],
        }],
      }),
    }
    const query = `query($where: FilterTransaction!, $limit: Int!) {
      getTransactions(where: $where, order: {heightAndIndex: ASC}, limit: $limit) {
        block_height index
        response { events { ... on GnoEvent { type pkg_path attrs { key value } } } }
      }
    }`
    let records: IndexedTransaction[]
    try {
      const response = await fetch(INDEXER, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query, variables: { where, limit: CAP_EVENTS_PER_PAGE } }),
        cache: 'no-store',
        signal: AbortSignal.timeout(12_000),
      })
      if (!response.ok) return null
      const { data, errors } = await response.json()
      if (errors?.length || !Array.isArray(data?.getTransactions)) return null
      records = data.getTransactions
    } catch {
      return null
    }
    for (const tx of records) {
      for (const event of tx.response?.events ?? []) {
        if (event.pkg_path !== treasury || !event.type || !types.includes(event.type)) continue
        const attrs = attributes(event)
        if (attrs.program !== programId || !attrs.lane || !isPositiveInt64(attrs.period_cap)) continue
        events.push({ height: tx.block_height, index: tx.index, lane: attrs.lane, periodCap: attrs.period_cap })
      }
    }
    if (records.length < CAP_EVENTS_PER_PAGE) return events
    const last = records.at(-1)!
    after = { height: last.block_height, index: last.index }
  }
  return null
}
