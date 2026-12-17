import { AMOUNT_COMMA_MESSAGE, compactAmount, formatGnot, isPositiveInt64, parseGnotToUgnot, type PolicyLane, type Reservation } from './budget'

/**
 * A team's budget plan: what the treasurer expects each team to ask for, period by period. Onyx keeps the caps and
 * the requests; the plan lives in this browser, in a shared link or in a spreadsheet, and meets the chain through
 * the request memo. A request whose memo names a plan line counts against that line.
 */
export type PlanLine = {
  id: string
  /** What the money is for. It becomes the memo of the request, which is how Onyx and the plan meet. */
  item: string
  team: PolicyLane
  /** The program period the line belongs to. Onyx counts periods from 0. */
  period: number
  /** In ugnot. */
  amount: string
  /** Who will ask: a name or a g1 address. */
  owner?: string
}

export type PlanStatus = 'planned' | 'waiting' | 'approved' | 'paid' | 'declined'

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  planned: 'Not asked yet',
  waiting: 'Waiting for approval',
  approved: 'Approved · ready to collect',
  paid: 'Paid',
  declined: 'Not approved',
}

export type PlanMatch = { line: PlanLine; status: PlanStatus; request?: Reservation }

export const MAX_PLAN_LINES = 200
const MAX_ITEM_BYTES = 80

function normalize(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export function requestStatus(request: Reservation): PlanStatus {
  if (request.status === 'reserved') return 'waiting'
  if (request.status === 'approved') return request.paid ? 'paid' : 'approved'
  return 'declined'
}

/** How closely a request's memo names a plan line: 2 for the same words, 1 when one contains the other. */
function memoScore(line: PlanLine, request: Reservation) {
  if (line.team !== request.lane) return 0
  // A request without a memo can still be named by its number, as in "Milestone #1".
  if (!request.memo) return new RegExp(`#${request.id}(?![0-9])`).test(line.item) ? 2 : 0
  const item = normalize(line.item)
  const memo = normalize(request.memo)
  if (!item || !memo) return 0
  if (item === memo) return 2
  const shorter = item.length < memo.length ? item : memo
  return shorter.length >= 4 && (memo.includes(item) || item.includes(memo)) ? 1 : 0
}

/**
 * Pairs each plan line with at most one request of its team whose memo names it, exact names first. A declined
 * request leaves the line open for a new one, so a later live request wins over it. Requests that no line names
 * come back as unplanned.
 */
export function matchPlan(lines: PlanLine[], requests: Reservation[]) {
  const used = new Set<Reservation>()
  const matches = new Map<string, PlanMatch>()
  const rank = (request: Reservation) => (requestStatus(request) === 'declined' ? 0 : 1)
  for (const strength of [2, 1]) {
    for (const line of lines) {
      if (matches.has(line.id)) continue
      const candidates = requests
        .filter((request) => !used.has(request) && memoScore(line, request) === strength)
        .sort((a, b) => rank(b) - rank(a) || Number(BigInt(b.id) - BigInt(a.id)))
      const request = candidates[0]
      if (!request) continue
      used.add(request)
      matches.set(line.id, { line, status: requestStatus(request), request })
    }
  }
  return {
    lines: lines.map((line) => matches.get(line.id) ?? { line, status: 'planned' as const }),
    unplanned: requests.filter((request) => !used.has(request)),
  }
}

export type PlanTotals = {
  planned: bigint
  /** Asked for and not declined: waiting, approved or paid. */
  asked: bigint
  paid: bigint
  /** Lines nobody has asked for yet, or whose request was declined. */
  toAsk: bigint
}

export function planTotals(matches: PlanMatch[]): PlanTotals {
  const totals: PlanTotals = { planned: 0n, asked: 0n, paid: 0n, toAsk: 0n }
  for (const { line, status, request } of matches) {
    const amount = BigInt(line.amount)
    totals.planned += amount
    if (status === 'planned' || status === 'declined') totals.toAsk += amount
    else {
      totals.asked += BigInt(request?.amount ?? line.amount)
      if (status === 'paid') totals.paid += BigInt(request?.amount ?? line.amount)
    }
  }
  return totals
}

/** Plan totals for one team in one period, beside the cap the team has on Onyx. */
export function teamPeriodLoad(lines: PlanLine[], team: PolicyLane, period: number) {
  return lines
    .filter((line) => line.team === team && line.period === period)
    .reduce((sum, line) => sum + BigInt(line.amount), 0n)
}

export function newLineId(existing: PlanLine[]) {
  const taken = new Set(existing.map((line) => line.id))
  for (let n = existing.length + 1; ; n++) {
    const id = `l${n.toString(36)}`
    if (!taken.has(id)) return id
  }
}

function clampItem(text: string) {
  const encoder = new TextEncoder()
  let value = text.replace(/[\r\n\t|[\]<>]+/g, ' ').replace(/\s+/g, ' ').trim()
  while (encoder.encode(value).length > MAX_ITEM_BYTES) value = value.slice(0, -1)
  return value
}

/** Keeps a line only if it has a team, a whole period and an amount Onyx can hold. */
export function cleanLine(line: Partial<PlanLine> & { id: string }): PlanLine | null {
  const amount = typeof line.amount === 'string' && /^[0-9]{1,19}$/.test(line.amount) ? line.amount.replace(/^0+(?=\d)/, '') : null
  const period = Number(line.period)
  if (!line.team || !/^[a-z][a-z0-9_-]{0,31}$/.test(line.team)) return null
  if (amount === null || !Number.isInteger(period) || period < 0 || period > 1_000_000) return null
  const owner = typeof line.owner === 'string' ? line.owner.trim().slice(0, 80) : ''
  return { id: line.id, item: clampItem(String(line.item ?? '')), team: line.team, period, amount, ...(owner ? { owner } : {}) }
}

// ---------------------------------------------------------------------------------------------------------------
// Spreadsheets. Columns follow the plan page; a header row may reorder them. Tab-separated text is what Google
// Sheets and Excel put on the clipboard, so pasting a block of cells works the same as importing a CSV file.

export const CSV_COLUMNS = ['What', 'Team', 'Who asks', 'Period', 'Amount (GNOT)'] as const

function csvCell(value: string) {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

export function planToCSV(matches: PlanMatch[], unit = 'ugnot') {
  const isGnot = unit === 'ugnot'
  const columns = isGnot ? [...CSV_COLUMNS] : ['What', 'Team', 'Who asks', 'Period', `Amount (${unit})`]
  const rows = [[...columns, 'Status', 'Request'].map(csvCell).join(',')]
  for (const { line, status, request } of matches) {
    rows.push([
      line.item,
      line.team,
      line.owner ?? '',
      String(line.period),
      isGnot ? formatGnot(line.amount).replace(/ GNOT$/, '').replace(/,/g, '') : line.amount,
      PLAN_STATUS_LABELS[status],
      request ? `#${request.id}` : '',
    ].map(csvCell).join(','))
  }
  return `${rows.join('\n')}\n`
}

/** Splits CSV or tab-separated text into rows of cells, honouring quoted cells. */
export function parseTable(text: string): string[][] {
  const delimiter = text.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"' && cell === '') quoted = true
    else if (char === delimiter) { row.push(cell); cell = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += char
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row) }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ''))
}

const headerKeys: Record<string, keyof PlanLine> = {
  what: 'item', item: 'item', description: 'item', memo: 'item', purpose: 'item',
  team: 'team', lane: 'team',
  who: 'owner', 'who asks': 'owner', owner: 'owner', requester: 'owner',
  period: 'period', when: 'period',
  amount: 'amount', 'amount (gnot)': 'amount', gnot: 'amount',
}

function headerKeyFor(cell: string, unit: string): keyof PlanLine | undefined {
  const key = cell.trim().toLowerCase()
  if (headerKeys[key]) return headerKeys[key]
  if (unit !== 'ugnot') {
    const lowerUnit = unit.toLowerCase()
    if (key === lowerUnit || key === `amount (${lowerUnit})`) return 'amount'
  }
  return undefined
}

export type ImportResult = { lines: PlanLine[]; skipped: number; problems: string[] }

/**
 * Reads plan lines from spreadsheet text. Teams match by lane name or title, amounts use GNOT for ugnot funds or
 * whole asset units otherwise, and a period may be blank (the current one), a number, or "this"/"next". Rows that
 * cannot become a line are counted and explained.
 */
export function importPlan(
  text: string,
  teams: { lane: PolicyLane; title: string }[],
  currentPeriod: number,
  existing: PlanLine[] = [],
  unit = 'ugnot',
): ImportResult {
  const rows = parseTable(text)
  const problems: string[] = []
  if (rows.length === 0) return { lines: [], skipped: 0, problems: ['The text has no rows.'] }
  const isGnot = unit === 'ugnot'
  const header = rows[0].map((cell) => headerKeyFor(cell, unit))
  const hasHeader = header.filter(Boolean).length >= 2
  const columns: (keyof PlanLine | undefined)[] = hasHeader ? header : ['item', 'team', 'owner', 'period', 'amount']
  const body = hasHeader ? rows.slice(1) : rows
  const lines: PlanLine[] = []
  let skipped = 0
  const teamOf = (value: string) => {
    const key = value.trim().toLowerCase()
    return teams.find(({ lane, title }) => lane === key || title.toLowerCase() === key)?.lane
  }
  const unitSuffix = !isGnot ? new RegExp(`${unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') : null
  body.forEach((cells, index) => {
    const value = (key: keyof PlanLine) => {
      const column = columns.indexOf(key)
      return column >= 0 ? (cells[column] ?? '').trim() : ''
    }
    const rowNumber = index + (hasHeader ? 2 : 1)
    const team = teamOf(value('team'))
    const rawAmount = compactAmount(value('amount'))
    let amount: string | null
    if (rawAmount === null) {
      amount = null
    } else if (isGnot) {
      const parsed = parseGnotToUgnot(rawAmount.replace(/gnot$/i, ''))
      amount = parsed !== null && isPositiveInt64(parsed) ? parsed : null
    } else {
      const stripped = rawAmount.replace(unitSuffix!, '').replace(/^0+(?=\d)/, '')
      amount = isPositiveInt64(stripped) ? stripped : null
    }
    const when = value('period').toLowerCase()
    const period = when === '' || when.startsWith('this') ? currentPeriod
      : when.startsWith('next') ? currentPeriod + 1
        : /^[0-9]+$/.test(when) ? Number(when) : NaN
    if (lines.length + existing.length >= MAX_PLAN_LINES) { skipped++; return }
    if (!team) { skipped++; problems.push(`Row ${rowNumber}: no team called “${value('team')}”.`); return }
    if (!amount || amount === '0') {
      skipped++
      problems.push(
        rawAmount === null
          ? `Row ${rowNumber}: the amount “${value('amount')}” has a comma. ${AMOUNT_COMMA_MESSAGE}`
          : isGnot
            ? `Row ${rowNumber}: the amount “${value('amount')}” is not a GNOT amount.`
            : `Row ${rowNumber}: the amount “${value('amount')}” is not a whole number of ${unit}.`,
      )
      return
    }
    if (!Number.isInteger(period)) { skipped++; problems.push(`Row ${rowNumber}: the period “${value('period')}” is not a number, “this” or “next”.`); return }
    const line = cleanLine({ id: newLineId([...existing, ...lines]), item: value('item'), team, period, amount, owner: value('owner') })
    if (line) lines.push(line)
    else skipped++
  })
  return { lines, skipped, problems: problems.slice(0, 5) }
}

// ---------------------------------------------------------------------------------------------------------------
// Sharing. A plan travels in the link's fragment, so it never reaches a server.

function toBase64Url(bytes: Uint8Array) {
  let binary = ''
  bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string) {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

type Packed = [string, string, number, string, string?]

export function encodePlan(lines: PlanLine[]) {
  const packed: Packed[] = lines.map(({ item, team, period, amount, owner }) => (owner ? [item, team, period, amount, owner] : [item, team, period, amount]))
  return toBase64Url(new TextEncoder().encode(JSON.stringify({ v: 1, l: packed })))
}

export function decodePlan(text: string): PlanLine[] | null {
  try {
    const value = JSON.parse(new TextDecoder().decode(fromBase64Url(text))) as { v?: number; l?: unknown }
    if (value.v !== 1 || !Array.isArray(value.l)) return null
    const lines: PlanLine[] = []
    for (const entry of value.l.slice(0, MAX_PLAN_LINES)) {
      if (!Array.isArray(entry)) continue
      const [item, team, period, amount, owner] = entry as Packed
      const line = cleanLine({ id: newLineId(lines), item, team, period, amount, owner })
      if (line) lines.push(line)
    }
    return lines
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The example a first visit opens with: the program's real requests as lines, plus one upcoming line per team, so
// the page shows a plan meeting the chain before anyone types.

const upcoming: Record<string, { item: string; share: bigint }> = {
  maintenance: { item: 'Next milestone: docs and tests', share: 25n },
  reimbursements: { item: 'Travel and venue refunds', share: 30n },
  optimistic: { item: 'Incident response on call', share: 25n },
  security: { item: 'Bug bounty payouts', share: 40n },
  custom: { item: 'Planned team spending', share: 25n },
}

export function examplePlan(
  teams: { lane: PolicyLane; kind: string; item: string; periodCap: string; owner?: string }[],
  requests: Reservation[],
  currentPeriod: number,
): PlanLine[] {
  const lines: PlanLine[] = []
  for (const request of requests) {
    const team = teams.find(({ lane }) => lane === request.lane)
    if (!team || lines.length >= 12) continue
    const line = cleanLine({
      id: newLineId(lines),
      item: request.memo || `${team.item} #${request.id}`,
      team: team.lane,
      period: Number(request.period),
      amount: request.amount,
      owner: team.owner,
    })
    if (line) lines.push(line)
  }
  for (const team of teams) {
    const idea = upcoming[team.lane] ?? upcoming[team.kind] ?? upcoming.custom
    const amount = (BigInt(team.periodCap) * idea.share) / 100n / 10_000n * 10_000n
    if (amount <= 0n) continue
    const line = cleanLine({ id: newLineId(lines), item: idea.item, team: team.lane, period: currentPeriod + 1, amount: amount.toString(), owner: team.owner })
    if (line) lines.push(line)
  }
  return lines
}
