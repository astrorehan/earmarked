'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { Amount } from '@/components/budget-card'
import { Icon } from '@/components/ui'
import {
  formatAmount,
  isLane,
  isNonNegativeInt64,
  LANES,
  percentageOf,
  POLICIES,
  programURL,
  shortenAddress,
  transactionLink,
  type Cursor,
  type HistoryEvent,
  type HistoryPage,
  type HistoryTransaction,
  type PeriodUsage,
  type Program,
} from '@/lib/budget'
import { Dialog } from './dialogs'
import { useTreasuryRead } from './read'

const eventLabels: Record<string, string> = {
  ProgramCreated: 'Program created',
  PolicyRegistered: 'Policy configured',
  MaintenanceConfigured: 'Maintenance roles assigned',
  ReimbursementsConfigured: 'Reimbursements roles assigned',
  ProgramOpened: 'Program opened and funded',
  ProgramFunded: 'Funds added',
  Reserved: 'Funds reserved',
  Approved: 'Payment approved',
  Rejected: 'Reservation rejected',
  Expired: 'Reservation expired',
  MilestoneSubmitted: 'Milestone evidence committed',
  ExpenseSubmitted: 'Expense evidence committed',
  MilestoneVote: 'Reviewer voted',
  ExpenseDecided: 'Finance decision recorded',
  IssuanceClosed: 'Issuance closed',
  ProgramClosed: 'Program finalized',
  Withdrawn: 'Payment withdrawn',
}

function eventLabel(event: HistoryEvent) {
  if (event.type === 'Withdrawn' && event.lane === 'refund') return 'Sponsor refund withdrawn'
  return eventLabels[event.type] ?? event.type
}

function downloadHistory(program: Program, transactions: HistoryTransaction[]) {
  const quote = (raw = '') => {
    const value = /^[=+@\-\t\r]/.test(raw) ? "'" + raw : raw
    return '"' + value.replaceAll('"', '""') + '"'
  }
  const lines = ['block,tx_hash,event,lane,item,amount_ugnot,origin_period,actor,decision']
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
  link.download = `shared-budget-v${program.release}-${program.id}.csv`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export function HistoryPanel({ program, revision }: { program: Program; revision: number }) {
  const [pages, setPages] = useState<(Cursor | undefined)[]>([undefined])
  const [retry, setRetry] = useState(0)
  const cursor = pages.at(-1)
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
      {loading && !data && (
        <p className="activity-empty muted" role="status">
          Reading Onyx transactions…
        </p>
      )}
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
        <p className="activity-empty muted">No indexed transactions on this page yet.</p>
      )}
      <ol className="history-list">
        {data?.transactions.map((tx) => (
          <li key={tx.hash} className="history-transaction">
            <div className="history-meta">
              <span className="label-mono">Block {formatAmount(String(tx.height))}</span>
              <a
                className="quiet-link"
                href={transactionLink(tx.hash)}
                target="_blank"
                rel="noreferrer"
              >
                Transaction <Icon name="external" size={15} />
              </a>
            </div>
            <ul className="history-events">
              {tx.events.map((event, index) => (
                <li className="history-event" key={index}>
                  <span>
                    <strong>{eventLabel(event)}</strong>
                    <small>
                      {isLane(event.lane) && event.item ? (
                        <Link
                          className="quiet-link"
                          href={programURL(program.release, program.id, {
                            lane: event.lane,
                            id: event.item,
                          })}
                        >
                          {POLICIES[event.lane].item} #{event.item}
                        </Link>
                      ) : isLane(event.lane) ? (
                        POLICIES[event.lane].title
                      ) : null}
                      {event.period !== undefined && ` · Period ${event.period}`}
                      {event.actor && (
                        <span title={event.actor}> · {shortenAddress(event.actor)}</span>
                      )}
                    </small>
                  </span>
                  {event.amount !== undefined ? (
                    <span className="history-value">
                      <Amount value={event.amount} /> <small>ugnot</small>
                    </span>
                  ) : (
                    event.decision && <span className="muted">{event.decision}</span>
                  )}
                </li>
              ))}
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

export function PeriodDialog({ program, onClose }: { program: Program; onClose: () => void }) {
  const [selected, setSelected] = useState(program.period)
  const [input, setInput] = useState(program.period)
  const [invalid, setInvalid] = useState(false)
  const { data, loading, error } = useTreasuryRead<PeriodUsage>(
    `view=period&release=${program.release}&program=${program.id}&period=${selected}`,
  )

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
      {loading && (
        <p className="muted" role="status">
          Reading period {selected}…
        </p>
      )}
      {data &&
        LANES.map((lane) => {
          const cap = program.policies[lane].periodCap
          return (
            <div className="policy-cap" key={lane}>
              <p className="label-mono">
                {POLICIES[lane].title} · Period {selected}
              </p>
              <p>
                <Amount value={data[lane]} />{' '}
                <span className="muted">
                  / <Amount value={cap} /> ugnot
                </span>
              </p>
              <progress
                className="policy-meter"
                value={percentageOf(data[lane], cap)}
                max={100}
                aria-label={`${POLICIES[lane].title} cap used`}
              />
              <p className="muted">
                <Amount value={(BigInt(cap) - BigInt(data[lane])).toString()} /> ugnot unallocated
                in this period
              </p>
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
