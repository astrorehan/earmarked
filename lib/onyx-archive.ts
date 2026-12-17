import { networkOf, realms, type Cursor, type Release } from './budget'
import { indexerUrl, readNode } from './node-read'
import { OnyxError } from './onyx'

/** No release has events at or before this block. */
export const deploymentBlock: Record<Release, number> = {
  '1': 1466570,
  '2': 1468424,
  '3': 1552677,
  '4': 1562614,
  '5': 1670512,
  '6': 1690052,
  // Gno.land mainnet: treasury/v6 was submitted at this height and enabled after GPAS review.
  mainnet: 2324333,
}

export type ChainEvent = {
  type?: string
  pkg_path?: string
  attrs?: { key: string; value: string }[]
}
export type IndexedTransaction = {
  hash: string
  block_height: number
  index: number
  response?: { events: ChainEvent[] }
  messages?: { value?: { pkg_path?: string; func?: string; args?: string[] } }[]
}
type IndexerReply = {
  data?: { latestBlockHeight?: number; getTransactions?: IndexedTransaction[] | null }
  errors?: unknown[]
}

/** Every successful transaction that touched one release's realms, newest first. */
export type Archive = { transactions: IndexedTransaction[]; indexedHeight: number }

/** Keeps a value for good, across requests and deployments. It must not keep a failed load. */
export type Remember = <T>(key: string, load: () => Promise<T>) => Promise<T>

/** Blocks below a boundary never change, so each closed piece is read once and kept. Big pieces keep the list short. */
const PIECE_SIZES = [50_000, 5_000]
/** The index runs on more than one machine, and one can be this far behind another. */
const SETTLED_BLOCKS = 50
/** A block takes about 4 seconds, so asking more often than this cannot find anything new. */
const FRESH_MS = 1_500
/** The only calls whose arguments say who takes part in a fund. */
const ROLE_CALLS = ['Configure', 'RotateRoles']

/** `settled` is the last block that no machine of the index can still add a transaction to. */
type KnownArchive = Archive & { settled: number; syncedAt: number }

let remember: Remember | undefined
const archives = new Map<Release, KnownArchive>()
const syncs = new Map<Release, Promise<Archive>>()

/** Turns the archive on. Without it every history read asks the index to search the whole chain. */
export function keepArchive(store: Remember) {
  remember = store
}

export function forgetArchive() {
  remember = undefined
  archives.clear()
  syncs.clear()
}

/** The index scans every block it is asked about, so a slow answer is normal and only a very slow one is asked again. */
export async function queryIndexer(release: Release, query: string, variables: Record<string, unknown> = {}) {
  const network = networkOf(release)
  const response = await readNode(
    indexerUrl(network),
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) },
    { timeoutMs: 12_000, hedgeMs: [5_000] },
  )
  if (!response.ok) throw new OnyxError(`The ${network.short} transaction index is temporarily unavailable.`)
  return (response.body ?? {}) as IndexerReply
}

export function readableTransactions({ data, errors }: IndexerReply, release: Release) {
  if (
    errors?.length ||
    !data ||
    !Number.isInteger(data.latestBlockHeight) ||
    (data.getTransactions !== null && !Array.isArray(data.getTransactions))
  )
    throw new OnyxError(`The ${networkOf(release).short} index could not load these transactions. Try again.`)
  return { transactions: data.getTransactions ?? [], indexedHeight: Number(data.latestBlockHeight) }
}

/** The realms whose transactions the archive holds. A fund can also use a team rule that is not among them. */
export function archivedRealms(release: Release): string[] {
  const paths = Object.values(realms(release)).filter(Boolean)
  // Release 4 got a corrected reimbursements realm after it was deployed.
  return release === '4' ? [...paths, realms(release).reimbursements.replace('/v4', '/v5')] : paths
}

/** Splits the closed blocks after `deployed` into pieces. `open` is the first block that is not in one. */
export function archivePieces(deployed: number, latest: number) {
  const pieces: { from: number; to: number }[] = []
  let open = deployed + 1
  for (const size of PIECE_SIZES) {
    for (let to = (Math.floor(open / size) + 1) * size; to + SETTLED_BLOCKS <= latest; to += size) {
      pieces.push({ from: open, to })
      open = to
    }
  }
  return { pieces, open }
}

/** Reads blocks from `from` up to but not including `to`. */
async function readBlocks(release: Release, from: number, to?: number): Promise<Archive> {
  const paths = archivedRealms(release)
  const reply = await queryIndexer(
    release,
    `query($where: FilterTransaction!) {
      latestBlockHeight
      getTransactions(where: $where, order: {heightAndIndex: DESC}) {
        hash block_height index
        response { events { ... on GnoEvent { type pkg_path attrs { key value } } } }
        messages { value { ... on MsgCall { pkg_path func args } } }
      }
    }`,
    {
      where: {
        success: { eq: true },
        block_height: { gt: from - 1, ...(to && { lt: to }) },
        _or: paths.map((path) => ({ response: { events: { GnoEvent: { pkg_path: { eq: path } } } } })),
      },
    },
  )
  const { transactions, indexedHeight } = readableTransactions(reply, release)
  return {
    indexedHeight,
    transactions: transactions.map(({ hash, block_height, index, response, messages }) => {
      const calls = messages?.filter(({ value }) => value?.func && ROLE_CALLS.includes(value.func))
      return {
        hash,
        block_height,
        index,
        response: { events: (response?.events ?? []).filter(({ pkg_path }) => pkg_path && paths.includes(pkg_path)) },
        ...(calls?.length && { messages: calls }),
      }
    }),
  }
}

async function readPiece(release: Release, from: number, to: number) {
  const { transactions, indexedHeight } = await readBlocks(release, from, to)
  if (indexedHeight < to + SETTLED_BLOCKS) {
    throw new OnyxError(`The ${networkOf(release).short} transaction index is still catching up.`)
  }
  return transactions
}

async function readClosedPieces(release: Release, keep: Remember) {
  const { data } = await queryIndexer(release, '{ latestBlockHeight }')
  if (!Number.isInteger(data?.latestBlockHeight)) {
    throw new OnyxError(`The ${networkOf(release).short} transaction index is temporarily unavailable.`)
  }
  const { pieces, open } = archivePieces(deploymentBlock[release], Number(data!.latestBlockHeight))
  const loaded = await Promise.all(
    pieces.map(({ from, to }) => keep(`archive:${release}:${from}-${to}`, () => readPiece(release, from, to))),
  )
  return { transactions: loaded.reverse().flat(), indexedHeight: open - 1, settled: open - 1 }
}

const position = ({ block_height, index }: IndexedTransaction) => `${block_height}:${index}`

async function syncArchive(release: Release, keep: Remember): Promise<Archive> {
  const known = archives.get(release) ?? (await readClosedPieces(release, keep))
  const { transactions, indexedHeight } = await readBlocks(release, known.settled + 1)
  // The newest blocks are read again each time, so most of their transactions are usually here already.
  const recent = new Set(known.transactions.filter(({ block_height }) => block_height > known.settled).map(position))
  const added = transactions.filter((transaction) => !recent.has(position(transaction)))
  const archive = {
    transactions: added.length
      ? [...added, ...known.transactions].sort((a, b) => b.block_height - a.block_height || b.index - a.index)
      : known.transactions,
    indexedHeight: Math.max(known.indexedHeight, indexedHeight),
    settled: Math.max(known.settled, indexedHeight - SETTLED_BLOCKS),
    syncedAt: Date.now(),
  }
  archives.set(release, archive)
  return archive
}

/**
 * The release's transactions up to the newest indexed block, or undefined when the archive is off.
 *
 * Only blocks that came in since the last read are asked for, so a read costs the same however long the chain gets.
 * When the index does not answer, what is already known is better than nothing, and `indexedHeight` says how old it is.
 */
export async function readArchive(release: Release): Promise<Archive | undefined> {
  if (!remember) return
  const known = archives.get(release)
  if (known && Date.now() - known.syncedAt < FRESH_MS) return known
  let sync = syncs.get(release)
  if (!sync) {
    sync = syncArchive(release, remember).finally(() => syncs.delete(release))
    syncs.set(release, sync)
  }
  return known ? sync.catch(() => known) : sync
}

export function isBefore({ block_height, index }: IndexedTransaction, cursor: Cursor) {
  return block_height < cursor.height || (block_height === cursor.height && index < cursor.index)
}

/** The exact time of each block, from one request. Blocks the index does not know are left out. */
export async function readBlockTimes(heights: readonly number[], release: Release): Promise<Map<number, string>> {
  const times = new Map<number, string>()
  if (!heights.length) return times
  const reply = await queryIndexer(
    release,
    `{ ${heights.map((height, i) => `b${i}: getBlocks(where: {height: {eq: ${height}}}) { height time }`).join(' ')} }`,
  )
  for (const blocks of Object.values((reply.data ?? {}) as Record<string, unknown>)) {
    if (!Array.isArray(blocks)) continue
    for (const block of blocks as { height?: number; time?: string }[]) {
      const time = Date.parse(block.time ?? '')
      if (block.height && Number.isFinite(time)) times.set(block.height, new Date(time).toISOString())
    }
  }
  return times
}
