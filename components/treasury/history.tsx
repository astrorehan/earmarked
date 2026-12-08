'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { CoinAmount } from '@/components/budget-card'
import { Icon } from '@/components/ui'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import {
  findPolicy,
  formatAmount,
  isNonNegativeInt64,
  knownPolicyKind,
  percentageOf,
  policyInfo,
  programURL,
  shortenAddress,
  transactionLink,
  type Cursor,
  type HistoryEvent,
  type HistoryPage,
  type HistoryTransaction,
  type LaneUsage,
  type PeriodReport,
  type Program,
  type ProgramRoles,
  type Reservation,
} from '@/lib/budget'
import { Dialog } from './dialog'
import { useTreasuryRead } from './read'
import { EmptyState, Skeleton } from './states'

const eventLabels: Record<string, string> = {
  ProgramCreated: 'Fund created',
  DraftCanceled: 'Draft canceled',
  PolicyQueued: 'New team queued',
  PolicyAddCanceled: 'New team canceled',
  PolicyAdded: 'Team added',
  PolicyRemoved: 'Team removed',
  PolicyRegistered: 'Team set up',
  PolicyRetired: 'Team retired',
  PolicyCapsQueued: 'Budget limits queued',
  PolicyCapsUpdated: 'Budget limits updated',
  PolicyCapsCanceled: 'Budget limits canceled',
  LaneFrozen: 'Team frozen',
  LaneUnfreezeQueued: 'Team unfreeze queued',
  LaneUnfrozen: 'Team unfrozen',
  SponsorTransferProposed: 'Treasurer transfer proposed',
  SponsorTransferred: 'Treasurer changed',
  ReserveFloorQueued: 'Emergency reserve change queued',
  ReserveFloorUpdated: 'Emergency reserve changed',
  ReserveFloorCanceled: 'Emergency reserve change canceled',
  MaintenanceConfigured: 'People assigned',
  ReimbursementsConfigured: 'People assigned',
  OptimisticConfigured: 'People assigned',
  EscalationConfigured: 'People and tier limits set',
  ProgramOpened: 'Fund opened with money',
  ProgramFunded: 'Money added',
  Redeemed: 'Contribution redeemed',
  EarmarkLapsed: 'Earmark lapsed to general fund',
  Reserved: 'Money set aside for a request',
  Approved: 'Payment approved',
  Rejected: 'Request turned down',
  Expired: 'Request ran out of time',
  Canceled: 'Request canceled',
  MilestoneSubmitted: 'Milestone receipt filed',
  ExpenseSubmitted: 'Expense receipt filed',
  RequestSubmitted: 'Escalation request filed',
  MilestoneDeadlocked: 'Milestone vote is stuck',
  RequestReviewed: 'Escalation review recorded',
  RequestDeadlocked: 'Escalation vote is stuck',
  LimitsQueued: 'Tier limits change queued',
  LimitsUpdated: 'Tier limits updated',
  LimitsCanceled: 'Tier limits change canceled',
  EscalationRolesRotated: 'People replaced',
  ReviewerRotated: 'Approver replaced',
  CoordinatorRotated: 'Requester replaced',
  ExpenseDecided: 'Finance decision recorded',
  RolesRotated: 'People replaced',
  OptimisticProposed: 'Proposal filed',
  OptimisticVetoed: 'Proposal blocked',
  OptimisticSettled: 'Proposal finalized',
  GuardianRotated: 'Guardian replaced',
  ProposerRotated: 'Requester replaced',
  IssuanceClosed: 'Fund stopped taking requests',
  ProgramClosed: 'Fund finalized',
  ProgramPruned: 'Fund records cleared',
  MaintenancePruned: 'Records cleared',
  ReimbursementsPruned: 'Records cleared',
  OptimisticPruned: 'Records cleared',
  EscalationPruned: 'Records cleared',
  OpenGrantsConfigured: 'Review committee configured',
  GrantApplied: 'Grant application filed',
  GrantVote: 'Committee vote recorded',
  GrantDecided: 'Grant decided',
  GrantDeadlocked: 'Grant vote is stuck',
  GrantCanceled: 'Grant application canceled',
  OpenGrantsPruned: 'Records cleared',
  DepositSwept: 'Deposit address swept into fund',
  DepositRefunded: 'Deposit address returned coins',
  DepositReturned: 'Deposit share returned to refund address',
  DepositRescued: 'Wrong coin rescued from deposit address',
  TokenRegistered: 'Token registered',
  Withdrawn: 'Payment collected',
}

/** Events a policy realm emits for whichever team uses it, so the team's own name says which one. */
const teamEvents = new Set([
  'MaintenanceConfigured', 'ReimbursementsConfigured', 'OptimisticConfigured', 'EscalationConfigured', 'OpenGrantsConfigured',
  'RolesRotated', 'EscalationRolesRotated', 'ReviewerRotated', 'CoordinatorRotated', 'GuardianRotated', 'ProposerRotated',
  'PolicyQueued', 'PolicyAddCanceled', 'PolicyAdded', 'PolicyRemoved', 'PolicyRegistered', 'PolicyRetired',
  'PolicyCapsQueued', 'PolicyCapsUpdated', 'PolicyCapsCanceled',
  'LimitsQueued', 'LimitsUpdated', 'LimitsCanceled',
  'LaneFrozen', 'LaneUnfreezeQueued', 'LaneUnfrozen', 'EarmarkLapsed',
  'MaintenancePruned', 'ReimbursementsPruned', 'OptimisticPruned', 'EscalationPruned', 'OpenGrantsPruned',
])

const redeemReasons: Record<string, string> = {
  closed: 'fund closed',
  retired: 'team retired',
  exit_window: 'exit window',
}

function humanizeEventType(type: string) {
  const words = type
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0) return type
  return words
    .map((word, index) => {
      const lower = word.toLowerCase()
      return index === 0 ? lower[0].toUpperCase() + lower.slice(1) : lower
    })
    .join(' ')
}

export function eventLabel(event: HistoryEvent) {
  if (event.type === 'Withdrawn' && event.lane === 'refund') return 'Leftover collected by the treasurer'
  if (event.type === 'MilestoneVote') {
    if (event.decision === 'rejected') return 'Approver said no'
    if (event.decision === 'approved') return 'Approver said yes'
    return 'Milestone vote recorded'
  }
  if (event.type === 'ProgramFunded' && event.earmark !== undefined) {
    return event.earmark ? `Money earmarked for ${policyInfo(event.earmark).title}` : 'Money added to general fund'
  }
  if (event.type === 'Redeemed') {
    const bucket = event.earmark ? policyInfo(event.earmark).title : 'general fund'
    const why = event.reason ? ` (${redeemReasons[event.reason] ?? event.reason})` : ''
    return `Redeemed from ${bucket}${why}`
  }
  if (event.type === 'Approved' && event.released && event.released !== '0') {
    return 'Partial payment approved'
  }
  const label = eventLabels[event.type] ?? humanizeEventType(event.type)
  return teamEvents.has(event.type) && event.lane && event.lane !== 'refund' ? `${policyInfo(event.lane).title}: ${label.toLowerCase()}` : label
}

export function actorRole(event: HistoryEvent, program: Program, roles: ProgramRoles) {
  const { actor, type, lane } = event
  if (!actor) return
  const policy = lane && findPolicy(program, lane)
  const laneRoles = lane ? roles[lane] : undefined
  const kind = laneRoles?.kind ?? (lane && policy && knownPolicyKind(program.release, lane, policy.path))
  const maintenance = kind === 'maintenance' ? laneRoles : roles.maintenance
  const reimbursements = kind === 'reimbursements' ? laneRoles : roles.reimbursements
  const escalation = kind === 'escalation' ? laneRoles : undefined
  const openGrants = kind === 'open_grants' ? laneRoles : undefined
  const reviewer = maintenance?.reviewers.indexOf(actor) ?? -1
  const escalationReviewer = escalation?.reviewers.indexOf(actor) ?? -1
  const openGrantsReviewer = openGrants?.reviewers.indexOf(actor) ?? -1
  const finance = actor === reimbursements?.reviewers[0] || actor === escalation?.financeOfficer
  if (type === 'MilestoneVote' && reviewer >= 0) return `Approver ${reviewer + 1}`
  if (type === 'GrantVote') return openGrantsReviewer >= 0 ? `Reviewer ${openGrantsReviewer + 1}` : 'Reviewer'
  if (type === 'GrantApplied') return 'Applicant'
  if (type === 'ExpenseDecided' && finance) return 'Finance approver'
  if (type === 'RequestReviewed') {
    if (actor === escalation?.financeOfficer) return 'Finance approver'
    if (event.tier === '3' && escalationReviewer >= 0) return `Reviewer ${escalationReviewer + 1}`
    if (actor === escalation?.pettyApprover) return 'Petty approver'
    if (escalationReviewer >= 0) return `Reviewer ${escalationReviewer + 1}`
  }
  if (type === 'OptimisticVetoed' || type === 'GuardianRotated') return 'Guardian'
  if (
    type === 'OptimisticProposed' ||
    type === 'OptimisticConfigured' ||
    type === 'ProposerRotated' ||
    type === 'CoordinatorRotated' ||
    type === 'RequestSubmitted' ||
    type === 'EscalationConfigured' ||
    type === 'EscalationRolesRotated'
  ) {
    return 'Requester'
  }
  if (type === 'ReviewerRotated') {
    if (kind === 'open_grants') return openGrantsReviewer >= 0 ? `Reviewer ${openGrantsReviewer + 1}` : 'Reviewer'
    return reviewer >= 0 ? `Approver ${reviewer + 1}` : 'Approver'
  }
  if (type === 'SponsorTransferProposed' || type === 'SponsorTransferred') return 'Treasurer'
  // Treasury item events carry only the recipient, so the address shown is the payee, not whoever signed.
  if (['Withdrawn', 'Reserved', 'Approved', 'Rejected', 'Canceled', 'Expired'].includes(type)) {
    return lane === 'refund' ? 'Treasurer' : 'Payee'
  }
  if (type === 'Redeemed') return 'Donor'
  if (actor === program.sponsor) return 'Treasurer'
  if (actor === laneRoles?.submitter || actor === maintenance?.submitter || actor === reimbursements?.submitter) return 'Requester'
  if (actor === escalation?.pettyApprover) return 'Petty approver'
  if (actor === escalation?.financeOfficer) return 'Finance approver'
  if (escalationReviewer >= 0) return `Reviewer ${escalationReviewer + 1}`
  if (openGrantsReviewer >= 0) return `Reviewer ${openGrantsReviewer + 1}`
  if (reviewer >= 0) return `Approver ${reviewer + 1}`
  if (finance) return 'Finance approver'
}

function downloadHistory(program: Program, transactions: HistoryTransaction[]) {
  const quote = (raw = '') => {
    const value = /^[=+@\-\t\r]/.test(raw) ? "'" + raw : raw
    return '"' + value.replaceAll('"', '""') + '"'
  }
  const unit = programAssetUnit(program)
  const lines = ['block,tx_hash,event,lane,item,amount_raw,program_asset,origin_period,actor,decision']
  for (const tx of transactions) {
    for (const event of tx.events) {
      lines.push(
        [
          String(tx.height),
          tx.hash,
          event.type,
          event.lane,
          event.item,
          event.amount,
          unit,
          event.period,
          event.actor,
          event.decision,
        ]
          .map(quote)
          .join(','),
      )
    }
  }
  const url = URL.createObjectURL(
    new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = `earmarked-v${program.release}-${program.id}.csv`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export function HistoryPanel({ program, revision, roles, onInspect, itemHref }: {
  program: Program
  revision: number
  roles: ProgramRoles
  /** Where a request link goes. Defaults to the program overview with the request open. */
  itemHref?: (item: Pick<Reservation, 'lane' | 'id'>) => string
  onInspect: (hash: string) => void
}) {
  const [pages, setPages] = useState<(Cursor | undefined)[]>([undefined])
  const [retry, setRetry] = useState(0)
  const cursor = pages.at(-1)
  const unit = programAssetUnit(program)
  const { data, loading, error } = useTreasuryRead<HistoryPage>(
    `view=history&release=${program.release}&program=${program.id}${cursor ? `&height=${cursor.height}&index=${cursor.index}` : ''}`,
    revision + retry,
  )
  return (
    <div className="history-panel" aria-busy={loading}>
      <div className="history-meta">
        {data && (
          <span className="muted">
            Indexed through block {formatAmount(String(data.indexedHeight))}
          </span>
        )}
        {data && data.transactions.length > 0 && (
          <button
            type="button"
            className="quiet-link"
            onClick={() => downloadHistory(program, data.transactions)}
          >
            Download page CSV <Icon name="arrow" size={15} />
          </button>
        )}
      </div>
      {loading && !data && <Skeleton label="Reading Onyx transactions…" />}
      {error && (
        <p className="form-error" role="alert">
          {error}{' '}
          <button
            type="button"
            className="quiet-link"
            onClick={() => setRetry((current) => current + 1)}
          >
            Retry
          </button>
        </p>
      )}
      {data?.transactions.length === 0 && (
        <EmptyState icon="receipt" title="No indexed transactions on this page yet.">
          <button type="button" className="quiet-link" onClick={() => setRetry((current) => current + 1)}>Refresh history</button>
        </EmptyState>
      )}
      <ol className="history-list">
        {data?.transactions.map((tx) => (
          <li key={tx.hash} className="history-transaction">
            <div className="history-meta">
              <span className="label-mono">Block {formatAmount(String(tx.height))}</span>
              <div className="history-links">
                <button className="button button-small button-outline" type="button" aria-haspopup="dialog" onClick={() => onInspect(tx.hash)}>
                  <Icon name="receipt" size={15} /> Inspect receipt
                </button>
                <a className="quiet-link" href={transactionLink(tx.hash)} target="_blank" rel="noreferrer">
                  Transaction <Icon name="external" size={15} />
                </a>
              </div>
            </div>
            <ul className="history-events">
              {tx.events.map((event, index) => {
                const role = actorRole(event, program, roles)
                const lane = event.lane
                const policy = lane && findPolicy(program, lane)
                const info = lane && policy && policyInfo(lane, roles[lane]?.kind ?? knownPolicyKind(program.release, lane, policy.path))
                return (
                <li className="history-event" key={index}>
                  <span>
                    <strong>{eventLabel(event)}</strong>
                    <small>
                      {info && lane && event.item && !program.pruned ? (
                        <Link
                          className="quiet-link"
                          scroll={false}
                          href={(itemHref ?? ((item) => programURL(program.release, program.id, item)))({ lane, id: event.item })}
                        >
                          {info.title} {info.item.toLowerCase()} #{event.item}
                        </Link>
                      ) : info ? (event.item ? `${info.title} ${info.item.toLowerCase()} #${event.item}` : info.title) : null}
                      {event.period !== undefined && ` · Period ${event.period}`}
                      {event.tier && ` · Tier ${event.tier}`}
                      {event.exposure && ` · Exposure ${formatReadableAmount(event.exposure, unit)}`}
                      {event.requested && event.released && event.released !== '0' &&
                        ` · Requested ${formatReadableAmount(event.requested, unit)}, released ${formatReadableAmount(event.released, unit)}`}
                      {(event.note || (event.type !== 'Redeemed' && event.reason)) && ` · ${event.note ?? event.reason}`}
                    </small>
                    {event.actor && (
                      <span className="history-actor" title={event.actor}>
                        {role && <span>{role} · </span>}
                        <span className="mono">{shortenAddress(event.actor)}</span>
                      </span>
                    )}
                  </span>
                  {event.amount !== undefined ? (
                    <CoinAmount className="history-value" value={event.amount} unit={unit} />
                  ) : (
                    event.decision && <span className="muted">{event.decision}</span>
                  )}
                </li>
                )
              })}
            </ul>
          </li>
        ))}
      </ol>
      {(cursor || data?.next) && (
        <div className="pagination">
          <button
            type="button"
            className="button button-small button-outline"
            disabled={!cursor || loading}
            onClick={() => setPages((current) => current.slice(0, -1))}
          >
            Newer
          </button>
          <span className="label-mono">Page {pages.length}</span>
          <button
            type="button"
            className="button button-small button-outline"
            disabled={!data?.next || loading}
            onClick={() => {
              if (data?.next) setPages((current) => [...current, data.next!])
            }}
          >
            Older
          </button>
        </div>
      )}
    </div>
  )
}

export function periodRemaining(cap: string, used: string) {
  const diff = BigInt(cap) - BigInt(used)
  return diff > 0n ? diff.toString() : '0'
}

function capLabel({ periodCap, capBasis }: LaneUsage, unit: string) {
  const cap = formatReadableAmount(periodCap, unit)
  if (capBasis === 'changed') return `of ${cap}, the budget when the period started`
  if (capBasis === 'current') return `of ${cap}, today's budget. The budget for that period could not be confirmed.`
  return `of ${cap}`
}

function PeriodStatusNote({ report }: { report: PeriodReport }) {
  const blocks = `Blocks ${formatAmount(report.startHeight)}–${formatAmount((BigInt(report.endHeight) - 1n).toString())}`
  const read = report.height ? ` · Read at block ${formatAmount(report.height)}` : ''
  const message = {
    recorded: undefined,
    empty: `No usage was charged to period ${report.period}.`,
    future: `Period ${report.period} has not started. The fund is in period ${report.currentPeriod}.`,
    pruned: 'The old records for this fund were cleared, so spending for this period is unknown. ' +
      'Onyx returns zero for cleared periods. The totals and the transaction history still show every payout.',
  }[report.status]
  return (
    <div className="period-status" data-status={report.status}>
      <p className="label-mono">{blocks}{read}</p>
      {message && <p role="status">{message}</p>}
    </div>
  )
}

export function PeriodDialog({ program, onClose }: { program: Program; onClose: () => void }) {
  const [selected, setSelected] = useState(program.period)
  const [input, setInput] = useState(program.period)
  const [invalid, setInvalid] = useState(false)
  const { data, loading, error } = useTreasuryRead<PeriodReport>(
    `view=period&release=${program.release}&program=${program.id}&period=${selected}`,
  )
  const unit = programAssetUnit(program)
  const report = data?.period === selected ? data : undefined

  function change(period: string) {
    setInput(period)
    setSelected(period)
    setInvalid(false)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isNonNegativeInt64(input) && BigInt(input) <= BigInt(program.period)) change(input)
    else setInvalid(true)
  }

  return (
    <Dialog title="Spending by period" onClose={onClose}>
      <p className="dialog-intro">
        What each team used of its budget in one period. Money still waiting for approval counts too.
      </p>
      <form className="period-picker" onSubmit={submit}>
        <label className="form-field">
          <span>Period (0–{program.period})</span>
          <input
            value={input}
            onChange={(event) => {
              setInput(event.target.value)
              setInvalid(false)
            }}
            inputMode="numeric"
            maxLength={19}
            required
          />
        </label>
        <button type="submit" className="button button-small button-outline">
          View period
        </button>
      </form>
      {invalid && (
        <p className="form-error" role="alert">
          Choose a period from 0 to {program.period}.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && !report && <Skeleton label={`Reading period ${selected}…`} variant="policy" />}
      {report && <PeriodStatusNote report={report} />}
      {report?.lanes.map((row) => {
          const { lane, used, periodCap: cap } = row
          const policy = findPolicy(program, lane)
          const kind = policy && knownPolicyKind(program.release, lane, policy.path)
          const { title } = policyInfo(lane, kind)
          return (
            <div className="policy-cap" data-lane={kind ?? lane} data-cap-basis={row.capBasis} key={lane}>
              <p className="label-mono">
                {title} · Period {selected}
              </p>
              <div className="period-cap-values">
                {used === undefined ? <strong>Usage unknown</strong> : <CoinAmount value={used} unit={unit} />}
                <small className="muted">{capLabel(row, unit)}</small>
              </div>
              {used !== undefined && (
                <>
                  <progress
                    className="policy-meter"
                    value={percentageOf(used, cap)}
                    max={100}
                    aria-label={`${title} cap used`}
                  />
                  {row.capBasis !== 'changed' && (
                    <p className="muted">
                      {formatReadableAmount(periodRemaining(cap, used), unit)} not used
                      in this period
                    </p>
                  )}
                </>
              )}
              {row.capChanges?.map(({ height, periodCap }) => (
                <p className="muted" key={height}>
                  Cap changed to {formatReadableAmount(periodCap, unit)} at block {formatAmount(height)}.
                </p>
              ))}
            </div>
          )
        })}
      <div className="dialog-shortcuts">
        <button
          type="button"
          className="button button-small button-outline"
          disabled={selected === '0'}
          onClick={() => change((BigInt(selected) - 1n).toString())}
        >
          Previous period
        </button>
        <button
          type="button"
          className="button button-small button-outline"
          disabled={selected === program.period}
          onClick={() => change((BigInt(selected) + 1n).toString())}
        >
          Next period
        </button>
      </div>
    </Dialog>
  )
}
