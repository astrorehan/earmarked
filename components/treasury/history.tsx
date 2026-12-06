'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { Amount, CoinAmount } from '@/components/budget-card'
import { Icon } from '@/components/ui'
import { formatAssetAmount, programAssetUnit } from '@/lib/assets'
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
  ProgramCreated: 'Program created',
  PolicyAdded: 'Policy added',
  PolicyRegistered: 'Policy configured',
  MaintenanceConfigured: 'Maintenance roles assigned',
  ReimbursementsConfigured: 'Reimbursements roles assigned',
  ProgramOpened: 'Program opened and funded',
  ProgramFunded: 'Funds added',
  ReserveFloorUpdated: 'Reserve floor updated',
  Reserved: 'Funds reserved',
  Approved: 'Payment approved',
  Rejected: 'Reservation rejected',
  Expired: 'Reservation expired',
  Canceled: 'Reservation canceled',
  MilestoneSubmitted: 'Milestone evidence committed',
  ExpenseSubmitted: 'Expense evidence committed',
  MilestoneVote: 'Reviewer voted',
  MilestoneDeadlocked: 'Milestone vote deadlocked',
  ReviewerRotated: 'Reviewer reassigned',
  ExpenseDecided: 'Finance decision recorded',
  RolesRotated: 'Reimbursement roles reassigned',
  OptimisticConfigured: 'Optimistic roles assigned',
  OptimisticProposed: 'Proposal submitted',
  OptimisticVetoed: 'Proposal vetoed',
  OptimisticSettled: 'Proposal settled',
  GuardianRotated: 'Guardian reassigned',
  IssuanceClosed: 'Issuance closed',
  ProgramClosed: 'Program finalized',
  ProgramPruned: 'Program pruned',
  Withdrawn: 'Payment withdrawn',
}

function eventLabel(event: HistoryEvent) {
  if (event.type === 'Withdrawn' && event.lane === 'refund') return 'Sponsor refund withdrawn'
  return eventLabels[event.type] ?? event.type
}

function actorRole(event: HistoryEvent, program: Program, roles: ProgramRoles) {
  const { actor, type, lane } = event
  if (!actor) return
  const policy = lane && findPolicy(program, lane)
  const laneRoles = lane ? roles[lane] : undefined
  const kind = laneRoles?.kind ?? (lane && policy && knownPolicyKind(program.release, lane, policy.path))
  const maintenance = kind === 'maintenance' ? laneRoles : roles.maintenance
  const reimbursements = kind === 'reimbursements' ? laneRoles : roles.reimbursements
  const reviewer = maintenance?.reviewers.indexOf(actor) ?? -1
  const finance = actor === reimbursements?.reviewers[0]
  if (type === 'MilestoneVote' && reviewer >= 0) return `Reviewer ${reviewer + 1}`
  if (type === 'ExpenseDecided' && finance) return 'Finance officer'
  if (type === 'OptimisticVetoed' || type === 'GuardianRotated') return 'Guardian'
  if (type === 'OptimisticProposed' || type === 'OptimisticConfigured') return 'Proposer'
  if (type === 'Withdrawn' || type === 'Reserved') return lane === 'refund' ? 'Sponsor' : 'Recipient'
  if (actor === program.sponsor) return 'Sponsor'
  if (actor === maintenance?.submitter) return 'Coordinator'
  if (actor === reimbursements?.submitter) return 'Clerk'
  if (reviewer >= 0) return `Reviewer ${reviewer + 1}`
  if (finance) return 'Finance officer'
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
                          {info.item} #{event.item}
                        </Link>
                      ) : info ? (event.item ? `${info.item} #${event.item}` : info.title) : null}
                      {event.period !== undefined && ` · Period ${event.period}`}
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

function capLabel({ periodCap, capBasis }: LaneUsage, unit: string) {
  const cap = formatAssetAmount(periodCap, unit)
  if (capBasis === 'changed') return `of ${cap}, the cap at the start of the period`
  if (capBasis === 'current') return `of ${cap}, the current cap. The cap for this period could not be confirmed.`
  return `of ${cap}`
}

function PeriodStatusNote({ report }: { report: PeriodReport }) {
  const blocks = `Blocks ${formatAmount(report.startHeight)}–${formatAmount((BigInt(report.endHeight) - 1n).toString())}`
  const read = report.height ? ` · Read at block ${formatAmount(report.height)}` : ''
  const message = {
    recorded: undefined,
    empty: `No usage was charged to period ${report.period}.`,
    future: `Period ${report.period} has not started. The program is in period ${report.currentPeriod}.`,
    pruned: 'The usage records for this program were pruned, so usage for this period is unknown. ' +
      'Onyx returns zero for pruned periods. The ledger totals and transaction history still show every payout.',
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
    <Dialog title="Period usage" onClose={onClose}>
      <p className="dialog-intro">
        Usage includes reservations and approved payments charged to their original period.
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
                      <Amount value={(BigInt(cap) - BigInt(used)).toString()} /> {unit} unallocated
                      in this period
                    </p>
                  )}
                </>
              )}
              {row.capChanges?.map(({ height, periodCap }) => (
                <p className="muted" key={height}>
                  Cap changed to {formatAssetAmount(periodCap, unit)} at block {formatAmount(height)}.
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
