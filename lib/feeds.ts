import { formatReadableAmount, programAssetUnit } from './assets'
import {
  findPolicy,
  formatAmount,
  hasEarmarks,
  knownPolicyKind,
  networkOf,
  policyInfo,
  programURL,
  releaseLabel,
  releasePlace,
  secondsPerBlock,
  shortenAddress,
  SITE_URL,
  type Cursor,
  type HistoryEvent,
  type HistoryTransaction,
  type Program,
  type Release,
  type Reservation,
} from './budget'
import { addressFeedUrl, fundFeedUrl, updatesFeedUrl } from './feed-urls'
import { actorRole, eventLabel } from './history-format'

export { addressFeedUrl, fundFeedUrl, updatesFeedUrl }
import {
  computeFundNextActions,
  type FundNextActionsResult,
  type NextActionEntry,
} from './mcp/authority'
import { nodeUrl, readNode } from './node-read'
import { getWorkspace, OnyxError } from './onyx'
import { getHistory, getWalletPrograms } from './onyx-indexer'
import { PROJECT_UPDATES } from './updates'

export const ATOM_CONTENT_TYPE = 'application/atom+xml; charset=utf-8'
export const FEED_CACHE_CONTROL = 'public, s-maxage=120, stale-while-revalidate=600'
export const MAX_FUND_FEED_ENTRIES = 30
export const MAX_FUND_HISTORY_PAGES = 3
export const MAX_ADDRESS_FEED_FUNDS = 5

export type AtomEntry = {
  id: string
  title: string
  link: string
  updated: string
  summary: string
  author?: string
  categories?: string[]
}

export type AtomFeed = {
  id: string
  title: string
  subtitle?: string
  selfUrl: string
  alternateUrl: string
  updated: string
  entries: AtomEntry[]
}

export type ChainClock = {
  height: number
  timeMs: number
}

// XML 1.0 forbids C0 control chars except tab, LF, and CR, plus U+FFFE/U+FFFF.
const INVALID_XML_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g

/** Escapes text for safe inclusion in XML text nodes and quoted attribute values. */
export function escapeXml(value: string): string {
  return value
    .replace(INVALID_XML_CHARS, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

/** Serializes an Atom 1.0 document without external XML dependencies. */
export function renderAtomFeed(feed: AtomFeed): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <id>${escapeXml(feed.id)}</id>`,
    `  <title>${escapeXml(feed.title)}</title>`,
  ]
  if (feed.subtitle) {
    lines.push(`  <subtitle>${escapeXml(feed.subtitle)}</subtitle>`)
  }
  lines.push(
    `  <link href="${escapeXml(feed.selfUrl)}" rel="self" type="application/atom+xml" />`,
    `  <link href="${escapeXml(feed.alternateUrl)}" rel="alternate" type="text/html" />`,
    `  <updated>${escapeXml(feed.updated)}</updated>`,
  )
  for (const entry of feed.entries) {
    lines.push(
      '  <entry>',
      `    <id>${escapeXml(entry.id)}</id>`,
      `    <title>${escapeXml(entry.title)}</title>`,
      `    <link href="${escapeXml(entry.link)}" rel="alternate" type="text/html" />`,
      `    <updated>${escapeXml(entry.updated)}</updated>`,
      `    <summary>${escapeXml(entry.summary)}</summary>`,
    )
    if (entry.author) {
      lines.push(`    <author><name>${escapeXml(entry.author)}</name></author>`)
    }
    for (const category of entry.categories ?? []) {
      lines.push(`    <category term="${escapeXml(category)}" />`)
    }
    lines.push('  </entry>')
  }
  lines.push('</feed>', '')
  return lines.join('\n')
}

export function atomResponse(xml: string, status = 200): Response {
  return new Response(xml, {
    status,
    headers: {
      'Content-Type': ATOM_CONTENT_TYPE,
      'Cache-Control': FEED_CACHE_CONTROL,
    },
  })
}

export function badRequestResponse(message: string): Response {
  return new Response(message, {
    status: 400,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

/** Reads the latest block height and block timestamp of the release's chain from RPC /status. */
export async function fetchChainClock(release: Release): Promise<ChainClock | null> {
  try {
    const response = await readNode(new URL('/status', nodeUrl(networkOf(release))), {}, { timeoutMs: 5_000 })
    if (!response.ok) return null
    const body = response.body as { result?: { sync_info?: { latest_block_height?: string; latest_block_time?: string } } }
    const sync = body?.result?.sync_info
    const height = Number(sync?.latest_block_height)
    const timeMs = Date.parse(String(sync?.latest_block_time ?? ''))
    if (!Number.isInteger(height) || height <= 0 || !Number.isFinite(timeMs)) return null
    return { height, timeMs }
  } catch {
    return null
  }
}

/** Converts a block height to an ISO 8601 timestamp, anchored to the clock of the release's chain at its pace. */
export function blockHeightToIso(
  blockHeight: number,
  release: Release,
  clock: ChainClock | null,
  fallbackHeight?: number,
  fallbackNowMs = Date.now(),
): string {
  const anchorHeight = clock ? clock.height : (fallbackHeight && fallbackHeight > 0 ? fallbackHeight : blockHeight)
  const anchorTimeMs = clock ? clock.timeMs : fallbackNowMs
  const deltaBlocks = anchorHeight - blockHeight
  const estimatedMs = anchorTimeMs - Math.round(deltaBlocks * secondsPerBlock(release) * 1000)
  return new Date(estimatedMs).toISOString()
}

function teamMeta(program: Program, lane?: string) {
  if (!lane || lane === 'refund') return undefined
  const policy = findPolicy(program, lane)
  const kind = policy ? knownPolicyKind(program.release, lane, policy.path) : undefined
  return { kind, ...policyInfo(lane, kind) }
}

function bucketTitle(earmark?: string): string {
  return earmark ? policyInfo(earmark).title : 'General fund'
}

/** Builds a plain-English Atom entry title for one indexed history event. */
export function formatFundEventTitle(
  event: HistoryEvent,
  program: Program,
  item?: Reservation,
): string {
  const unit = programAssetUnit(program)
  const rawAmount = event.amount && event.amount !== '0' ? event.amount : item?.amount
  const amount = rawAmount && rawAmount !== '0' ? formatReadableAmount(rawAmount, unit) : undefined
  const team = teamMeta(program, event.lane)
  const teamTitle = team?.title
  const memo = item?.memo?.trim()
  const itemRef = event.item ? ` #${event.item}` : ''
  const itemNoun = team ? `${team.item.toLowerCase()}${itemRef}` : `request${itemRef}`
  const fundLabel = program.title || `Fund #${program.id}`

  if (event.type === 'Reserved') {
    const prefix = teamTitle ? `${teamTitle}: ` : ''
    const subject = memo ? ` for ${memo}` : itemRef ? ` (${itemNoun})` : ''
    return `${prefix}${amount ? `${amount} ` : ''}requested${subject}`
  }
  if (event.type === 'GrantApplied') {
    const prefix = teamTitle ? `${teamTitle}: ` : ''
    const subject = memo ? ` for ${memo}` : itemRef ? ` (#${event.item})` : ''
    return `${prefix}${amount ? `${amount} ` : ''}grant application${subject}`
  }
  if (
    event.type === 'MilestoneSubmitted' ||
    event.type === 'ExpenseSubmitted' ||
    event.type === 'RequestSubmitted' ||
    event.type === 'OptimisticProposed'
  ) {
    const prefix = teamTitle ? `${teamTitle}: ` : ''
    const subject = memo ? ` for ${memo}` : itemRef ? ` (#${event.item})` : ''
    return `${prefix}${amount ? `${amount} ` : ''}${team ? team.item.toLowerCase() : 'request'} filed${subject}`
  }
  if (event.type === 'Approved') {
    const prefix = teamTitle ? `${teamTitle}: ` : ''
    const partial = Boolean(event.released && event.released !== '0')
    const verb = partial ? 'partially approved' : 'approved'
    const subject = memo ? ` for ${memo}` : itemRef ? ` (${itemNoun})` : ''
    return `${prefix}${amount ? `${amount} ` : ''}${verb}${subject}`
  }
  if (event.type === 'Withdrawn') {
    if (event.lane === 'refund') {
      return `${fundLabel}: ${amount ? `${amount} ` : ''}leftover collected by the treasurer`
    }
    const prefix = teamTitle ? `${teamTitle}: ` : ''
    const subject = memo ? ` for ${memo}` : itemRef ? ` (${itemNoun})` : ''
    return `${prefix}${amount ? `${amount} ` : ''}paid out${subject}`
  }
  if (event.type === 'Rejected') {
    const prefix = teamTitle ? `${teamTitle}: ` : ''
    return `${prefix}${itemNoun} rejected${memo ? ` (${memo})` : ''}`
  }
  if (event.type === 'Expired') {
    const prefix = teamTitle ? `${teamTitle}: ` : ''
    return `${prefix}${itemNoun} expired${amount ? ` (${amount} released)` : ''}`
  }
  if (event.type === 'Canceled' || event.type === 'GrantCanceled') {
    const prefix = teamTitle ? `${teamTitle}: ` : ''
    return `${prefix}${itemNoun} canceled${memo ? ` (${memo})` : ''}`
  }
  if (event.type === 'OptimisticVetoed') {
    const prefix = teamTitle ? `${teamTitle}: ` : ''
    return `${prefix}${itemNoun} blocked by guardian${memo ? ` (${memo})` : ''}`
  }
  if (event.type === 'OptimisticSettled') {
    const prefix = teamTitle ? `${teamTitle}: ` : ''
    return `${prefix}${itemNoun} settled${memo ? ` (${memo})` : ''}`
  }
  if (event.type === 'ProgramFunded') {
    if (event.earmark) {
      return `${policyInfo(event.earmark).title}: ${amount ? `${amount} ` : ''}earmarked`
    }
    return `General fund: ${amount ? `${amount} ` : ''}added`
  }
  if (event.type === 'ProgramOpened') {
    return `${fundLabel}: opened with ${amount ?? 'initial funds'}`
  }
  if (event.type === 'Redeemed') {
    return `${bucketTitle(event.earmark)}: ${amount ? `${amount} ` : ''}redeemed`
  }
  if (event.type === 'DepositSwept') {
    return `${bucketTitle(event.earmark ?? event.lane)}: ${amount ? `${amount} ` : ''}swept from deposit address`
  }
  if (event.type === 'DepositReturned') {
    return `${bucketTitle(event.earmark ?? event.lane)}: ${amount ? `${amount} ` : ''}returned to refund address`
  }
  if (event.type === 'DepositRefunded') {
    return `${bucketTitle(event.earmark ?? event.lane)}: ${amount ? `${amount} ` : ''}refunded from deposit address`
  }

  const label = eventLabel(event)
  if (teamTitle && !label.toLowerCase().startsWith(teamTitle.toLowerCase())) {
    const detail = memo ? ` (${memo})` : itemRef ? ` (${itemNoun})` : ''
    return `${teamTitle}: ${label.toLowerCase()}${detail}`
  }
  return amount && !label.includes(amount) ? `${label} (${amount})` : label
}

function fundEventLink(event: HistoryEvent, program: Program, baseUrl: string): string {
  const root = baseUrl.replace(/\/$/, '')
  if (event.lane && event.lane !== 'refund' && event.item && !program.pruned) {
    return `${root}${programURL(program.release, program.id, { lane: event.lane, id: event.item })}`
  }
  if (
    hasEarmarks(program.release) &&
    (event.type === 'ProgramFunded' ||
      event.type === 'Redeemed' ||
      event.type === 'DepositSwept' ||
      event.type === 'DepositReturned' ||
      event.type === 'DepositRefunded')
  ) {
    const params = new URLSearchParams({ program: program.id, release: program.release, by: 'donors' })
    return `${root}/treasury/members?${params}`
  }
  if (event.lane && event.lane !== 'refund') {
    const params = new URLSearchParams({ program: program.id, release: program.release })
    return `${root}/treasury/teams/${encodeURIComponent(event.lane)}?${params}`
  }
  const params = new URLSearchParams({ program: program.id, release: program.release })
  return `${root}/treasury/transactions?${params}`
}

function fundEventSummary(
  event: HistoryEvent,
  tx: HistoryTransaction,
  program: Program,
  item?: Reservation,
): string {
  const unit = programAssetUnit(program)
  const parts: string[] = [eventLabel(event)]
  if (event.amount && event.amount !== '0') {
    parts.push(`Amount: ${formatReadableAmount(event.amount, unit)}`)
  }
  if (item?.memo) {
    parts.push(`Memo: ${item.memo}`)
  }
  if (event.requested && event.released && event.released !== '0') {
    parts.push(
      `Requested ${formatReadableAmount(event.requested, unit)}, released ${formatReadableAmount(event.released, unit)}`,
    )
  }
  if (event.tier) {
    parts.push(`Tier ${event.tier}`)
  }
  if (event.note || (event.type !== 'Redeemed' && event.reason)) {
    parts.push(`Note: ${event.note ?? event.reason}`)
  }
  if (event.actor) {
    const role = actorRole(event, program, {})
    parts.push(role ? `${role}: ${shortenAddress(event.actor)}` : `Address: ${shortenAddress(event.actor)}`)
  }
  parts.push(`Block ${formatAmount(String(tx.height))}`)
  parts.push(`Tx ${tx.hash.slice(0, 12)}`)
  return `${parts.join('. ')}.`
}

/** Pure builder converting indexed fund transactions into Atom entries (newest first). */
export function buildFundFeedEntries(
  program: Program,
  transactions: HistoryTransaction[],
  itemsByKey: Map<string, Reservation>,
  clock: ChainClock | null,
  fallbackHeight: number,
  baseUrl = SITE_URL,
  limit = MAX_FUND_FEED_ENTRIES,
  nowMs = Date.now(),
): AtomEntry[] {
  const entries: AtomEntry[] = []
  for (const tx of transactions) {
    const updated = blockHeightToIso(tx.height, program.release, clock, fallbackHeight, nowMs)
    for (let eventIndex = 0; eventIndex < tx.events.length; eventIndex++) {
      if (entries.length >= limit) return entries
      const event = tx.events[eventIndex]
      const item = event.lane && event.item ? itemsByKey.get(`${event.lane}:${event.item}`) : undefined
      entries.push({
        id: `tag:earmarked.space,2026:fund:${program.release}:${program.id}:tx:${tx.hash}:${eventIndex}`,
        title: formatFundEventTitle(event, program, item),
        link: fundEventLink(event, program, baseUrl),
        updated,
        summary: fundEventSummary(event, tx, program, item),
        categories: [event.type, ...(event.lane ? [event.lane] : [])],
      })
    }
  }
  return entries
}

function degradedEntry(
  id: string,
  link: string,
  updated: string,
  detail: string,
  release: Release,
): AtomEntry {
  return {
    id,
    title: `${networkOf(release).short} or the transaction index is temporarily unavailable`,
    link,
    updated,
    summary: detail,
    categories: ['status'],
  }
}

/** Loads fund activity from the fund's chain and returns an Atom 1.0 feed, degrading cleanly on outages. */
export async function buildFundFeed(
  programId: string,
  release: Release,
  options: { baseUrl?: string; nowMs?: number } = {},
): Promise<AtomFeed> {
  const baseUrl = (options.baseUrl ?? SITE_URL).replace(/\/$/, '')
  const nowMs = options.nowMs ?? Date.now()
  const nowIso = new Date(nowMs).toISOString()
  const selfUrl = fundFeedUrl(programId, release, baseUrl)
  const alternateUrl = `${baseUrl}${programURL(release, programId)}`
  const feedId = `tag:earmarked.space,2026:feed:fund:${release}:${programId}`

  let program: Program
  let workspaceHeight = 0
  const itemsByKey = new Map<string, Reservation>()
  let clock: ChainClock | null = null

  try {
    const [workspace, fetchedClock] = await Promise.all([
      getWorkspace(release, programId),
      fetchChainClock(release),
    ])
    program = workspace.program
    workspaceHeight = Number(workspace.height || '0')
    clock = fetchedClock
    for (const [lane, page] of Object.entries(workspace.activity)) {
      for (const item of page?.items ?? []) {
        itemsByKey.set(`${lane}:${item.id}`, item)
      }
    }
  } catch (error) {
    const reason =
      error instanceof OnyxError
        ? error.message
        : `Could not reach ${networkOf(release).short} right now.`
    return {
      id: feedId,
      title: `Earmarked · Fund #${programId} (${releaseLabel(release)})`,
      subtitle: `On-chain treasury activity on ${releasePlace(release)}.`,
      selfUrl,
      alternateUrl,
      updated: nowIso,
      entries: [
        degradedEntry(
          `tag:earmarked.space,2026:status:fund:${release}:${programId}:unavailable`,
          alternateUrl,
          nowIso,
          `${reason} Feed readers will pick up Fund #${programId} events again automatically once ${networkOf(release).short} responds.`,
          release,
        ),
      ],
    }
  }

  const fundName = program.title || `Fund #${program.id}`

  try {
    const transactions: HistoryTransaction[] = []
    let cursor: Cursor | undefined
    let indexedHeight = workspaceHeight
    let eventCount = 0

    for (let page = 0; page < MAX_FUND_HISTORY_PAGES; page++) {
      const history = await getHistory(program, cursor)
      indexedHeight = Math.max(indexedHeight, history.indexedHeight)
      for (const tx of history.transactions) {
        transactions.push(tx)
        eventCount += tx.events.length
      }
      if (eventCount >= MAX_FUND_FEED_ENTRIES || !history.next) break
      cursor = history.next
    }

    const entries = buildFundFeedEntries(
      program,
      transactions,
      itemsByKey,
      clock,
      indexedHeight,
      baseUrl,
      MAX_FUND_FEED_ENTRIES,
      nowMs,
    )
    const updated =
      entries[0]?.updated ??
      (clock ? new Date(clock.timeMs).toISOString() : nowIso)

    return {
      id: feedId,
      title: `${fundName} · Activity · Earmarked`,
      subtitle: `Recent on-chain activity for Fund #${program.id} on ${releasePlace(release)}.`,
      selfUrl,
      alternateUrl,
      updated,
      entries,
    }
  } catch (error) {
    const reason =
      error instanceof OnyxError
        ? error.message
        : `The ${networkOf(release).short} transaction index is temporarily unavailable.`
    const updated = clock ? new Date(clock.timeMs).toISOString() : nowIso
    return {
      id: feedId,
      title: `${fundName} · Activity · Earmarked`,
      subtitle: `Recent on-chain activity for Fund #${program.id} on ${releasePlace(release)}.`,
      selfUrl,
      alternateUrl,
      updated,
      entries: [
        degradedEntry(
          `tag:earmarked.space,2026:status:fund:${release}:${program.id}:indexer-unavailable`,
          alternateUrl,
          updated,
          `${reason} Fund #${program.id} is live on chain, and events will appear here automatically once the transaction index recovers.`,
          release,
        ),
      ],
    }
  }
}

function addressActionLink(
  action: NextActionEntry,
  release: Release,
  fundId: string,
  address: string,
  baseUrl: string,
): string {
  const root = baseUrl.replace(/\/$/, '')
  if (action.kind === 'redeem') {
    const params = new URLSearchParams({
      program: fundId,
      release,
      by: 'donors',
      donor: address,
    })
    if (action.team) params.set('earmark', action.team)
    return `${root}/treasury/members?${params}`
  }
  if (action.team && action.team !== 'refund' && action.item) {
    return `${root}${programURL(release, fundId, { lane: action.team, id: action.item })}`
  }
  if (
    action.team &&
    (action.kind === 'execute_caps' ||
      action.kind === 'execute_unfreeze' ||
      action.kind === 'execute_limits' ||
      action.kind === 'pay_due' ||
      action.kind === 'vote_schedule')
  ) {
    const params = new URLSearchParams({ program: fundId, release })
    return `${root}/treasury/teams/${encodeURIComponent(action.team)}?${params}`
  }
  const params = new URLSearchParams({ program: fundId, release })
  return `${root}/treasury/settings?${params}`
}

/** Computes a state-sensitive Atom entry ID so feed readers notify again when item state changes. */
export function addressActionEntryId(
  result: FundNextActionsResult,
  address: string,
  action: NextActionEntry,
): string {
  const { release, fund, workspace, donorReceipt } = result
  const target = action.team
    ? action.item
      ? `${action.team}:${action.item}`
      : action.schedule
        ? `${action.team}:schedule-${action.schedule}`
        : action.team
    : 'fund'

  let stateToken: string = result.status
  if (action.team && action.team !== 'refund' && action.item) {
    const item = workspace.activity[action.team]?.items.find((entry) => entry.id === action.item)
    const policy = findPolicy(workspace.program, action.team)
    const status = item?.status ?? 'open'
    if (action.kind === 'review') {
      stateToken = `${status}${policy?.frozen ? '-frozen' : ''}`
    } else if (action.kind === 'withdraw') {
      stateToken = `${status}-${item?.paid ? 'paid' : 'unpaid'}`
    } else if (action.kind === 'settle') {
      stateToken = `${status}-settle-ready`
    } else if (action.kind === 'expire') {
      stateToken = `${status}-expired`
    } else if (action.kind === 'resolve_deadlock') {
      stateToken = `${status}-deadlocked`
    } else {
      stateToken = status
    }
  } else if (action.kind === 'withdraw' && action.team === 'refund') {
    stateToken = workspace.refund?.paid ? 'paid' : 'unpaid'
  } else if (action.kind === 'redeem') {
    const earmark = action.team ?? ''
    const stake = donorReceipt?.stakes.find((s) => s.earmark === earmark)
    stateToken = `${result.status}-redeemed-${stake?.redeemed ?? '0'}`
  } else if (action.timing.dueAtBlock) {
    stateToken = `due-${action.timing.dueAtBlock}`
  }

  return `tag:earmarked.space,2026:needs:${release}:${fund}:${address}:${action.kind}:${target}:${stateToken}`
}

/** Pure builder converting one fund's next-actions snapshot into Atom entries for `address`. */
export function buildAddressFeedEntriesForFund(
  result: FundNextActionsResult,
  address: string,
  clock: ChainClock | null,
  baseUrl = SITE_URL,
  nowMs = Date.now(),
): { personal: AtomEntry[]; keeper: AtomEntry[] } {
  const { release, fund, workspace, teams } = result
  const { program } = workspace
  const unit = programAssetUnit(program)
  const fundLabel = program.title || `Fund #${fund}`
  const currentHeight = Number(result.height || '0')
  const defaultUpdated = clock
    ? new Date(clock.timeMs).toISOString()
    : new Date(nowMs).toISOString()

  const personal: AtomEntry[] = []
  const keeper: AtomEntry[] = []

  for (const action of result.actions) {
    const dueBlock = action.timing.dueAtBlock ? Number(action.timing.dueAtBlock) : 0
    const updated =
      dueBlock > 0 && currentHeight > 0
        ? blockHeightToIso(dueBlock, release, clock, currentHeight, nowMs)
        : defaultUpdated

    const item =
      action.team && action.team !== 'refund' && action.item
        ? workspace.activity[action.team]?.items.find((entry) => entry.id === action.item)
        : undefined
    const team = action.team ? teams.find((t) => t.lane === action.team) : undefined

    let title = `${fundLabel}: ${action.what}`
    let summary = action.why
    if (action.kind === 'withdraw' && team?.kind === 'open_grants' && item) {
      const amount = formatReadableAmount(item.amount, unit)
      const partial = item.requested && item.requested !== item.amount
      title = `${fundLabel}: ${team.title} grant application #${item.id} approved (${amount} ready to collect)`
      summary = `${partial ? `Approved in part (${amount} of ${formatReadableAmount(item.requested!, unit)}). ` : `Approved for ${amount}. `}${item.memo ? `Memo: ${item.memo}. ` : ''}${item.note ? `Note: ${item.note}. ` : ''}Collect the payout in Earmarked.`
    } else if (item?.memo && !summary.includes(item.memo)) {
      summary = `${summary} Memo: ${item.memo}.`
    }

    const entry: AtomEntry = {
      id: addressActionEntryId(result, address, action),
      title,
      link: addressActionLink(action, release, fund, address, baseUrl),
      updated,
      summary,
      categories: [action.kind, action.who === 'you' ? 'personal' : 'keeper'],
    }
    if (action.who === 'you') personal.push(entry)
    else keeper.push(entry)
  }

  // Surface rejected open-grant decisions on this address's applications (approved ones are already listed above as collectable payouts).
  for (const team of teams) {
    if (team.kind !== 'open_grants') continue
    for (const item of workspace.activity[team.lane]?.items ?? []) {
      if (item.recipient !== address || item.status !== 'rejected') continue
      const asked = formatReadableAmount(item.requested ?? item.amount, unit)
      personal.push({
        id: `tag:earmarked.space,2026:needs:${release}:${fund}:${address}:grant_decision:${team.lane}:${item.id}:rejected`,
        title: `${fundLabel}: ${team.title} grant application #${item.id} was not approved`,
        link: `${baseUrl.replace(/\/$/, '')}${programURL(release, fund, { lane: team.lane, id: item.id })}`,
        updated: defaultUpdated,
        summary: `Your ${team.title} grant application #${item.id}${item.memo ? ` ("${item.memo}")` : ''} for ${asked} was turned down by the committee.${item.note ? ` Reason: ${item.note}` : ''}`,
        categories: ['grant_decision', 'personal'],
      })
    }
  }

  return { personal, keeper }
}

/** Loads what `address` can act on right now (for one fund or across their funds) as an Atom 1.0 feed. */
export async function buildAddressFeed(
  address: string,
  release: Release,
  programId?: string,
  options: { baseUrl?: string; nowMs?: number } = {},
): Promise<AtomFeed> {
  const baseUrl = (options.baseUrl ?? SITE_URL).replace(/\/$/, '')
  const nowMs = options.nowMs ?? Date.now()
  const nowIso = new Date(nowMs).toISOString()
  const selfUrl = addressFeedUrl(address, release, programId, baseUrl)
  const alternateParams = new URLSearchParams({ release })
  if (programId) alternateParams.set('program', programId)
  const alternateUrl = `${baseUrl}/treasury/for-me?${alternateParams}`
  const shortAddr = shortenAddress(address)
  const feedId = `tag:earmarked.space,2026:feed:address:${release}:${programId ?? 'all'}:${address}`
  const title = programId
    ? `Needs ${shortAddr} · Fund #${programId} · Earmarked`
    : `Needs ${shortAddr} · Earmarked`
  const subtitle = programId
    ? `Reviews, claims, grant decisions, refunds and due duties for ${address} in Fund #${programId} (${releasePlace(release)}).`
    : `Reviews, claims, grant decisions, refunds and due duties for ${address} across ${releasePlace(release)} funds.`

  let fundIds: string[]
  let clock: ChainClock | null = null

  try {
    if (programId) {
      fundIds = [programId]
      clock = await fetchChainClock(release)
    } else {
      const [walletPrograms, fetchedClock] = await Promise.all([
        getWalletPrograms(release, address),
        fetchChainClock(release),
      ])
      fundIds = walletPrograms.ids.slice(0, MAX_ADDRESS_FEED_FUNDS)
      clock = fetchedClock
    }
  } catch (error) {
    const reason =
      error instanceof OnyxError
        ? error.message
        : `Could not reach ${networkOf(release).short} or the transaction index right now.`
    return {
      id: feedId,
      title,
      subtitle,
      selfUrl,
      alternateUrl,
      updated: nowIso,
      entries: [
        degradedEntry(
          `tag:earmarked.space,2026:status:address:${release}:${programId ?? 'all'}:${address}:unavailable`,
          alternateUrl,
          nowIso,
          `${reason} Your feed will resume automatically once ${networkOf(release).short} responds.`,
          release,
        ),
      ],
    }
  }

  if (fundIds.length === 0) {
    return {
      id: feedId,
      title,
      subtitle,
      selfUrl,
      alternateUrl,
      updated: clock ? new Date(clock.timeMs).toISOString() : nowIso,
      entries: [],
    }
  }

  const settled = await Promise.allSettled(
    fundIds.map((id) => computeFundNextActions(release, id, address, { siteUrl: baseUrl })),
  )

  const personalEntries: AtomEntry[] = []
  const keeperEntries: AtomEntry[] = []
  let succeeded = 0
  let firstError: unknown

  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      succeeded++
      const { personal, keeper } = buildAddressFeedEntriesForFund(
        outcome.value,
        address,
        clock,
        baseUrl,
        nowMs,
      )
      personalEntries.push(...personal)
      keeperEntries.push(...keeper)
    } else if (!firstError) {
      firstError = outcome.reason
    }
  }

  if (succeeded === 0) {
    const reason =
      firstError instanceof OnyxError
        ? firstError.message
        : `${networkOf(release).short} is temporarily unavailable.`
    const updated = clock ? new Date(clock.timeMs).toISOString() : nowIso
    return {
      id: feedId,
      title,
      subtitle,
      selfUrl,
      alternateUrl,
      updated,
      entries: [
        degradedEntry(
          `tag:earmarked.space,2026:status:address:${release}:${programId ?? 'all'}:${address}:unavailable`,
          alternateUrl,
          updated,
          `${reason} Your feed will resume automatically once ${networkOf(release).short} responds.`,
          release,
        ),
      ],
    }
  }

  const entries = [...personalEntries, ...keeperEntries]
  const updated =
    entries[0]?.updated ??
    (clock ? new Date(clock.timeMs).toISOString() : nowIso)

  return {
    id: feedId,
    title,
    subtitle,
    selfUrl,
    alternateUrl,
    updated,
    entries,
  }
}

/** Builds the Atom 1.0 feed for public Earmarked project updates. */
export function buildUpdatesFeed(baseUrl = SITE_URL): AtomFeed {
  const root = baseUrl.replace(/\/$/, '')
  return {
    id: 'tag:earmarked.space,2026:feed:updates',
    title: 'Earmarked · Project updates',
    subtitle: 'Release notes and on-chain milestones for Earmarked on Gno.land mainnet and the Onyx testnet.',
    selfUrl: updatesFeedUrl(root),
    alternateUrl: `${root}/updates`,
    updated: PROJECT_UPDATES[0]?.updatedIso ?? '2026-12-07T18:00:00Z',
    entries: PROJECT_UPDATES.map((update) => ({
      id: `tag:earmarked.space,2026:updates:${update.slug}`,
      title: `${update.version}: ${update.title}`,
      link: `${root}/updates#${update.slug}`,
      updated: update.updatedIso,
      summary: `${update.summary} ${update.bullets.join(' ')} (${update.blocks}.)`,
      categories: [update.slug],
    })),
  }
}
