import { programAssetUnit } from './assets'
import {
  RPC_URL,
  type Cursor,
  type HistoryEvent,
  type HistoryTransaction,
  type Program,
  type Release,
} from './budget'
import { getProgram } from './onyx'
import { getHistory } from './onyx-indexer'

export const MAX_EXPORT_ROWS = 2_000
export const MAX_EXPORT_PAGES = 200
const MAX_BLOCK_TIME_CACHE = 5_000
const BLOCK_TIME_CONCURRENCY = 6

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

const blockTimeCache = new Map<number, string>()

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

/** Formats a raw integer amount as a spreadsheet-ready decimal string in the fund's unit. */
export function formatDecimalAmount(raw: string | undefined, denom: string): string {
  if (raw === undefined || raw === '') return ''
  if (denom !== 'ugnot') return raw
  if (!/^-?\d+$/.test(raw)) return raw
  const value = BigInt(raw)
  const negative = value < 0n
  const abs = negative ? -value : value
  const whole = abs / 1_000_000n
  const frac = (abs % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
  const sign = negative ? '-' : ''
  return frac ? `${sign}${whole}.${frac}` : `${sign}${whole}`
}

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

function parseBlockTime(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined
  const result = (body as { result?: unknown }).result
  if (!result || typeof result !== 'object') return undefined
  const r = result as {
    block?: { header?: { time?: unknown } }
    block_meta?: { header?: { time?: unknown } }
  }
  const raw = r.block?.header?.time ?? r.block_meta?.header?.time
  if (typeof raw !== 'string' || !raw.trim()) return undefined
  const parsed = Date.parse(raw)
  if (!Number.isFinite(parsed)) return undefined
  return new Date(parsed).toISOString()
}

function setCachedBlockTime(cache: Map<number, string>, height: number, iso: string) {
  if (cache.size >= MAX_BLOCK_TIME_CACHE) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(height, iso)
}

/** Fetches ISO 8601 UTC block times from Onyx RPC `/block?height=` with caching and bounded concurrency. */
export async function fetchBlockTimes(
  heights: Iterable<number>,
  options: {
    rpcUrl?: string
    cache?: Map<number, string>
    concurrency?: number
  } = {},
): Promise<Map<number, string>> {
  const rpcUrl = options.rpcUrl ?? RPC_URL
  const cache = options.cache ?? blockTimeCache
  const concurrency = Math.max(1, options.concurrency ?? BLOCK_TIME_CONCURRENCY)
  const resolved = new Map<number, string>()
  const missing: number[] = []
  const seen = new Set<number>()

  for (const height of heights) {
    if (!Number.isInteger(height) || height <= 0 || seen.has(height)) continue
    seen.add(height)
    const cached = cache.get(height)
    if (cached) resolved.set(height, cached)
    else missing.push(height)
  }

  let cursor = 0
  async function worker() {
    while (cursor < missing.length) {
      const height = missing[cursor++]
      try {
        const url = new URL('/block', rpcUrl)
        url.searchParams.set('height', String(height))
        const response = await fetch(url, {
          cache: 'no-store',
          signal: AbortSignal.timeout(8_000),
        })
        if (!response.ok) continue
        const iso = parseBlockTime(await response.json())
        if (iso) {
          setCachedBlockTime(cache, height, iso)
          resolved.set(height, iso)
        }
      } catch {
        /* Leave missing block time blank rather than aborting the whole export. */
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, missing.length) }, () => worker())
  await Promise.all(workers)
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
    rpcUrl?: string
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

  const blockTimes = await fetchBlockTimes(
    transactions.map((tx) => tx.height),
    { rpcUrl: options.rpcUrl, cache: options.cache },
  )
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
