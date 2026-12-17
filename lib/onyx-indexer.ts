import {
  hasDynamicLanes,
  hasEarmarks,
  hasMultiAsset,
  hasOpenFunding,
  isLane,
  isNonNegativeInt64,
  isPolicyLane,
  isPositiveInt64,
  MAX_WALLET_FUNDS,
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
import {
  archivedRealms,
  deploymentBlock,
  isBefore,
  queryIndexer,
  readableTransactions,
  readArchive,
  type ChainEvent,
  type IndexedTransaction,
} from './onyx-archive'

const TRANSACTIONS_PER_PAGE = 15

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

type TransactionSearch = {
  release: Release
  /** Every realm the matching events can come from. */
  paths: string[]
  matches: (transaction: IndexedTransaction) => boolean
  /** The same question for the index, which may answer with a few transactions that do not match. */
  filter: Record<string, unknown>
  cursor?: Cursor
  includeCalls: boolean
}

/** One page of matching transactions, newest first: from the archive when it has them, otherwise from the index. */
async function indexedTransactions({ release, paths, matches, filter, cursor, includeCalls }: TransactionSearch) {
  const known = archivedRealms(release)
  const archive = paths.every((path) => known.includes(path)) ? await readArchive(release) : undefined
  const { transactions: records, indexedHeight } = archive
    ? {
        transactions: archive.transactions.filter((tx) => (!cursor || isBefore(tx, cursor)) && matches(tx)),
        indexedHeight: archive.indexedHeight,
      }
    : await searchIndex(release, filter, cursor, includeCalls)
  const items = records.slice(0, TRANSACTIONS_PER_PAGE)
  const last = items.at(-1)
  return {
    items,
    indexedHeight,
    next:
      records.length > TRANSACTIONS_PER_PAGE && last
        ? { height: last.block_height, index: last.index }
        : null,
  }
}

async function searchIndex(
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
  return readableTransactions(await queryIndexer(release, query, { where, limit: TRANSACTIONS_PER_PAGE + 1 }), release)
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
  const { items, indexedHeight, next } = await indexedTransactions({
    release: program.release,
    paths,
    matches: (tx) =>
      Boolean(tx.response?.events.some((event) =>
        event.type && event.pkg_path && paths.includes(event.pkg_path) && attributes(event).program === program.id)),
    filter: { _or: paths.map((path) => withEvent(path, undefined, 'program', program.id)) },
    cursor,
    includeCalls: false,
  })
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
  const { treasury, maintenance, reimbursements, optimistic, escalation, openGrants, deposit } = realms(release)
  const multiAsset = hasMultiAsset(release)
  const earmarks = hasEarmarks(release)
  const walletEvents = [
    { path: maintenance, type: 'ReviewerRotated', roles: ['reviewer'] },
    { path: reimbursements, type: 'RolesRotated', roles: ['clerk', 'finance'] },
    ...(optimistic ? [{ path: optimistic, type: 'GuardianRotated', roles: ['guardian'] }] : []),
    ...(multiAsset ? [{ path: maintenance, type: 'CoordinatorRotated', roles: ['coordinator'] }] : []),
    ...(multiAsset && optimistic ? [{ path: optimistic, type: 'ProposerRotated', roles: ['proposer'] }] : []),
    ...(multiAsset ? [{ path: treasury, type: 'SponsorTransferred', roles: ['sponsor'] }] : []),
    ...(escalation ? [{ path: escalation, type: 'EscalationRolesRotated', roles: ['requester', 'petty_approver', 'finance'] }] : []),
    ...(openGrants ? [{ path: openGrants, type: 'ReviewerRotated', roles: ['reviewer'] }] : []),
    // The treasury records the deposit subrealm as funder. Only the deposit event names the refund wallet.
    ...(deposit ? ['DepositSwept', 'DepositReturned', 'DepositRefunded', 'DepositRescued'].map((type) => ({
      path: deposit, type, roles: ['refund_to'],
    })) : []),
  ]
  const filter = {
    _or: [
      withEvent(treasury, 'ProgramCreated', 'sponsor', address),
      withEvent(treasury, 'Reserved', 'recipient', address),
      {
        ...withEvent(treasury, 'PolicyRegistered'),
        messages: { value: { MsgCall: { func: { eq: 'Configure' }, args: { like: address } } } },
      },
      ...walletEvents.flatMap(({ path, type, roles }) => roles.map((role) => withEvent(path, type, role, address))),
      ...(escalation ? [{
        ...withEvent(escalation, 'EscalationRolesRotated'),
        messages: { value: { MsgCall: { func: { eq: 'RotateRoles' }, args: { like: address } } } },
      }] : []),
      ...(earmarks ? [withEvent(treasury, 'ProgramFunded', 'funder', address)] : []),
    ],
  }
  const programsIn = (tx: IndexedTransaction) => {
    const ids: string[] = []
    for (const event of tx.response?.events ?? []) {
      const attrs = attributes(event)
      if (!isPositiveInt64(attrs.program)) continue
      const walletEvent = walletEvents.some(({ path, type, roles }) =>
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
      if (walletEvent || treasuryEvent) ids.push(attrs.program)
    }
    return ids
  }
  const { items, next } = await indexedTransactions({
    release,
    paths: [treasury, ...walletEvents.map(({ path }) => path)],
    matches: (tx) => programsIn(tx).length > 0,
    filter,
    cursor,
    includeCalls: true,
  })
  return { ids: [...new Set(items.flatMap(programsIn))], next }
}

const MAX_WALLET_PROGRAM_PAGES = 4

/** Share the same bounded search across inbox and feed. Keep earlier pages if the index fails partway. */
export async function getRecentWalletPrograms(release: Release, address: string): Promise<{
  ids: Set<string>
  hasMoreFunds: boolean
  indexerError?: string
}> {
  const ids = new Set<string>()
  let cursor: Cursor | undefined
  try {
    for (let page = 0; page < MAX_WALLET_PROGRAM_PAGES; page++) {
      const batch = await getWalletPrograms(release, address, cursor)
      for (const id of batch.ids) {
        if (ids.has(id)) continue
        if (ids.size >= MAX_WALLET_FUNDS) return { ids, hasMoreFunds: true }
        ids.add(id)
      }
      if (!batch.next) return { ids, hasMoreFunds: false }
      cursor = batch.next
    }
    return { ids, hasMoreFunds: true }
  } catch (error) {
    return {
      ids,
      hasMoreFunds: false,
      indexerError: error instanceof OnyxError ? error.message : 'Could not reach the transaction index right now.',
    }
  }
}

const CAP_EVENT_PAGES = 5
const CAP_EVENTS_PER_PAGE = 50
const CAP_EVENT_TYPES = ['PolicyAdded', 'PolicyCapsUpdated']

/**
 * Lists every cap a program's lanes have had, oldest first. Returns null when the index cannot
 * be read or holds more history than this reader pages through.
 */
export async function getCapHistory(release: Release, programId: string): Promise<CapEvent[] | null> {
  const treasury = realms(release).treasury
  const capsIn = (tx: IndexedTransaction) =>
    (tx.response?.events ?? []).flatMap((event): CapEvent[] => {
      if (event.pkg_path !== treasury || !event.type || !CAP_EVENT_TYPES.includes(event.type)) return []
      const attrs = attributes(event)
      if (attrs.program !== programId || !attrs.lane || !isPositiveInt64(attrs.period_cap)) return []
      return [{ height: tx.block_height, index: tx.index, lane: attrs.lane, periodCap: attrs.period_cap }]
    })
  try {
    const archive = await readArchive(release)
    if (archive) return archive.transactions.toReversed().flatMap(capsIn)
    return await searchCapHistory(release, programId, treasury, capsIn)
  } catch {
    return null
  }
}

async function searchCapHistory(
  release: Release,
  programId: string,
  treasury: string,
  capsIn: (tx: IndexedTransaction) => CapEvent[],
): Promise<CapEvent[] | null> {
  const events: CapEvent[] = []
  let after: Cursor | undefined
  for (let page = 0; page < CAP_EVENT_PAGES; page++) {
    const where = {
      success: { eq: true },
      block_height: { gt: deploymentBlock[release] },
      _or: CAP_EVENT_TYPES.map((type) => withEvent(treasury, type, 'program', programId)),
      ...(after && {
        _and: [{
          _or: [
            { block_height: { gt: after.height } },
            { block_height: { eq: after.height }, index: { gt: after.index } },
          ],
        }],
      }),
    }
    const { data, errors } = await queryIndexer(release, `query($where: FilterTransaction!, $limit: Int!) {
      getTransactions(where: $where, order: {heightAndIndex: ASC}, limit: $limit) {
        block_height index
        response { events { ... on GnoEvent { type pkg_path attrs { key value } } } }
      }
    }`, { where, limit: CAP_EVENTS_PER_PAGE })
    const records = data?.getTransactions
    if (errors?.length || !Array.isArray(records)) return null
    events.push(...records.flatMap(capsIn))
    if (records.length < CAP_EVENTS_PER_PAGE) return events
    const last = records.at(-1)!
    after = { height: last.block_height, index: last.index }
  }
  return null
}
