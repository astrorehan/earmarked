import { formatDecimalAmount, programAssetUnit } from './assets'
import {
  networkOf,
  type Cursor,
  type HistoryEvent,
  type HistoryTransaction,
  type Program,
  type Release,
} from './budget'
import { getProgram } from './onyx'
import { readBlockTimes } from './onyx-archive'
import { getHistory } from './onyx-indexer'

export const MAX_EXPORT_ROWS = 2_000
export const MAX_EXPORT_PAGES = 200
const MAX_BLOCK_TIME_CACHE = 5_000
const BLOCK_TIMES_PER_READ = 250

export const EXPORT_COLUMNS = [
  'date_utc',
  'block',
  'tx_hash',
  'event',
  'team',
  'earmark',
  'actor',
  'recipient',
  'amount',
  'amount_raw',
  'denom',
  'memo',
] as const

export type ExportColumn = (typeof EXPORT_COLUMNS)[number]
export type ExportRow = Record<ExportColumn, string>

/** Block times per chain: both chains count blocks from 1, so a height alone does not name a block. */
const blockTimeCaches = new Map<string, Map<number, string>>()

function blockTimeCache(release: Release) {
  const id = networkOf(release).id
  let cache = blockTimeCaches.get(id)
  if (!cache) blockTimeCaches.set(id, (cache = new Map()))
  return cache
}

/**
 * Treasury item lifecycle events only emit `recipient` (not the signing policy actor),
 * except Withdrawn where the recipient is the transaction signer.
 */
const recipientOnlyTreasuryEvents = new Set([
  'Reserved',
  'Approved',
  'Rejected',
  'Expired',
  'Canceled',
])

/** RFC 4180 CSV cell quoting with spreadsheet formula-injection neutralization. */
export function escapeCsvCell(raw = ''): string {
  const safe = /^[=+@\-\t\r]/.test(raw) ? `'${raw}` : raw
  if (/[",\r\n]/.test(safe) || safe !== raw) {
    return `"${safe.replaceAll('"', '""')}"`
  }
  return safe
}

function eventMemo(event: HistoryEvent): string {
  const parts: string[] = []
  for (const candidate of [event.memo, event.note, event.reason]) {
    const trimmed = candidate?.trim()
    if (trimmed && !parts.includes(trimmed)) parts.push(trimmed)
  }
  return parts.join(' · ')
}

function eventRecipient(event: HistoryEvent): string {
  if (event.recipient) return event.recipient
  if (event.type === 'Redeemed' || event.type === 'GrantApplied') return event.actor ?? ''
  return ''
}

function eventActor(event: HistoryEvent, recipient: string): string {
  if (!event.actor) return ''
  if (recipientOnlyTreasuryEvents.has(event.type) && event.actor === recipient) return ''
  return event.actor
}

export function buildExportRows(
  program: Pick<Program, 'release' | 'asset'>,
  transactions: readonly HistoryTransaction[],
  blockTimes: ReadonlyMap<number, string> = new Map(),
  maxRows = MAX_EXPORT_ROWS,
): { rows: ExportRow[]; truncated: boolean } {
  const defaultDenom = programAssetUnit(program)
  const rows: ExportRow[] = []
  let truncated = false

  for (const tx of transactions) {
    const dateUtc = blockTimes.get(tx.height) ?? ''
    const block = String(tx.height)
    for (const event of tx.events) {
      if (rows.length >= maxRows) {
        truncated = true
        return { rows, truncated }
      }
      const denom = event.asset || defaultDenom
      const recipient = eventRecipient(event)
      const actor = eventActor(event, recipient)
      const amountRaw = event.amount ?? ''
      rows.push({
        date_utc: dateUtc,
        block,
        tx_hash: tx.hash,
        event: event.type,
        team: event.lane ?? '',
        earmark: event.earmark === undefined ? '' : event.earmark || 'general',
        actor,
        recipient,
        amount: formatDecimalAmount(amountRaw, denom),
        amount_raw: amountRaw,
        denom,
        memo: eventMemo(event),
      })
    }
  }
  return { rows, truncated }
}

export function serializeExportCsv(rows: readonly ExportRow[]): string {
  const lines = [EXPORT_COLUMNS.join(',')]
  for (const row of rows) {
    lines.push(EXPORT_COLUMNS.map((col) => escapeCsvCell(row[col])).join(','))
  }
  return `${lines.join('\r\n')}\r\n`
}

/** Looks up when each block was made, asking the index only for blocks this process has not seen. */
export async function fetchBlockTimes(
  heights: Iterable<number>,
  release: Release,
  cache: Map<number, string> = blockTimeCache(release),
): Promise<Map<number, string>> {
  const wanted = [...new Set(heights)].filter((height) => Number.isInteger(height) && height > 0)
  const resolved = new Map<number, string>()
  const missing = wanted.filter((height) => {
    const cached = cache.get(height)
    if (cached) resolved.set(height, cached)
    return !cached
  })
  const batches = Array.from({ length: Math.ceil(missing.length / BLOCK_TIMES_PER_READ) }, (_, i) =>
    missing.slice(i * BLOCK_TIMES_PER_READ, (i + 1) * BLOCK_TIMES_PER_READ))
  // A block time that cannot be read stays blank rather than failing the whole export.
  for (const read of await Promise.allSettled(batches.map((batch) => readBlockTimes(batch, release)))) {
    if (read.status === 'rejected') continue
    for (const [height, iso] of read.value) {
      resolved.set(height, iso)
      if (cache.size >= MAX_BLOCK_TIME_CACHE) cache.delete(cache.keys().next().value!)
      cache.set(height, iso)
    }
  }
  return resolved
}

export type ProgramExportResult = {
  program: Program
  rows: ExportRow[]
  csv: string
  truncated: boolean
  indexedHeight: number
}

export async function exportProgramHistory(
  release: Release,
  programId: string,
  options: {
    maxRows?: number
    maxPages?: number
    cache?: Map<number, string>
  } = {},
): Promise<ProgramExportResult> {
  const maxRows = options.maxRows ?? MAX_EXPORT_ROWS
  const maxPages = options.maxPages ?? MAX_EXPORT_PAGES
  const program = await getProgram(release, programId)
  const transactions: HistoryTransaction[] = []
  let cursor: Cursor | undefined
  let indexedHeight = 0
  let eventCount = 0
  let truncated = false

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
    const page = await getHistory(program, cursor)
    if (pageIndex === 0) indexedHeight = page.indexedHeight

    for (const tx of page.transactions) {
      if (eventCount >= maxRows) {
        truncated = true
        break
      }
      transactions.push(tx)
      eventCount += tx.events.length
    }

    if (eventCount > maxRows) {
      truncated = true
      break
    }
    if (!page.next) break
    if (eventCount >= maxRows || pageIndex + 1 >= maxPages) {
      truncated = true
      break
    }
    cursor = page.next
  }

  const blockTimes = await fetchBlockTimes(transactions.map((tx) => tx.height), release, options.cache)
  const built = buildExportRows(program, transactions, blockTimes, maxRows)
  const isTruncated = truncated || built.truncated
  return {
    program,
    rows: built.rows,
    csv: serializeExportCsv(built.rows),
    truncated: isTruncated,
    indexedHeight,
  }
}
