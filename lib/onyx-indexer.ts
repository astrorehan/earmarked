import {
  hasDynamicLanes,
  isLane,
  isNonNegativeInt64,
  isPolicyLane,
  isPositiveInt64,
  normalizeHash,
  programPolicies,
  realms,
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
const deploymentBlock: Record<Release, number> = { '1': 1466570, '2': 1468424, '3': 1552677, '4': 1562614 }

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

export async function getHistory(program: Program, cursor?: Cursor): Promise<HistoryPage> {
  const treasury = realms(program.release).treasury
  const pathLanes = new Map(programPolicies(program).map(({ path, lane }) => [path, lane]))
  const paths = [treasury, ...pathLanes.keys()]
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
      const eventLane = hasDynamicLanes(program.release) ? isPolicyLane(attrs.lane) : isLane(attrs.lane)
      const lane = eventLane || attrs.lane === 'refund' ? attrs.lane : pathLanes.get(event.pkg_path)
      const amount = attrs.amount ?? attrs.refund ?? attrs.reserve_floor
      events.push({
        type: event.type,
        lane,
        item: isPositiveInt64(attrs.item) ? attrs.item : undefined,
        amount: isNonNegativeInt64(amount) ? amount : undefined,
        period: isNonNegativeInt64(attrs.period) ? attrs.period : undefined,
        actor: attrs.actor ?? attrs.reviewer ?? attrs.officer ?? attrs.sponsor ?? attrs.recipient ??
          attrs.guardian ?? attrs.proposer ?? attrs.coordinator ?? attrs.clerk,
        decision: attrs.decision,
      })
    }
    return events.length ? [{ hash, height: tx.block_height, index: tx.index, events }] : []
  })
  return { transactions, indexedHeight, next }
}

export async function getWalletPrograms(
  release: Release,
  address: string,
  cursor?: Cursor,
): Promise<WalletPrograms> {
  const { treasury, maintenance, reimbursements, optimistic } = realms(release)
  const rotations = [
    { path: maintenance, type: 'ReviewerRotated', roles: ['reviewer'] },
    { path: reimbursements, type: 'RolesRotated', roles: ['clerk', 'finance'] },
    ...(optimistic ? [{ path: optimistic, type: 'GuardianRotated', roles: ['guardian'] }] : []),
  ]
  const { items, next } = await indexedTransactions(
    release,
    {
      _or: [
        withEvent(treasury, 'ProgramCreated', 'sponsor', address),
        withEvent(treasury, 'Reserved', 'recipient', address),
        {
          ...withEvent(treasury, 'PolicyRegistered'),
          messages: { value: { MsgCall: { func: { eq: 'Configure' }, args: { eq: address } } } },
        },
        ...rotations.flatMap(({ path, type, roles }) => roles.map((role) => withEvent(path, type, role, address))),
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
      )
      const treasuryEvent = event.pkg_path === treasury && (
        (event.type === 'ProgramCreated' && attrs.sponsor === address) ||
        (event.type === 'Reserved' && attrs.recipient === address) ||
        (event.type === 'PolicyRegistered' &&
          tx.messages?.some(
            ({ value }) =>
              value?.func === 'Configure' &&
              value.pkg_path === attrs.path &&
              value.args?.[0] === attrs.program &&
              value.args.slice(1).includes(address),
          ))
      )
      if (rotation || treasuryEvent) ids.add(attrs.program)
    }
  }
  return { ids: [...ids], next }
}
