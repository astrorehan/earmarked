'use client'

import { useEffect, useState } from 'react'
import { CoinAmount } from '@/components/budget-card'
import { Icon, PolicyTile, Status } from '@/components/ui'
import { programAssetUnit } from '@/lib/assets'
import {
  hasDynamicLanes,
  isItemFilter,
  knownPolicyKind,
  policyInfo,
  programPolicies,
  type ActivityPage,
  type ItemFilter,
  type PolicyLane,
  type ProgramRoles,
  type Reservation,
  type Workspace,
} from '@/lib/budget'
import { ItemStatus } from './details'
import { useTreasuryRead } from './read'
import { EmptyState, Skeleton } from './states'

const filterLabels: Record<ItemFilter, string> = {
  all: 'All reservations',
  pending: 'Awaiting decision',
  review: 'Awaiting my decision',
  expiring: 'Ready to expire',
  claimable: 'Claimable',
  mine: 'Payable to my wallet',
  paid: 'Paid',
  closed: 'Rejected or expired',
}

export function Activity({
  workspace,
  revision,
  address,
  policy,
  initialLane,
  onItem,
  onRefund,
  onPolicy,
}: {
  workspace: Workspace
  revision: number
  address?: string
  policy: ProgramRoles
  initialLane?: PolicyLane
  onItem: (item: Reservation) => void
  onRefund: () => void
  onPolicy: (lane: PolicyLane) => void
}) {
  const { program, activity, refund } = workspace
  const unit = programAssetUnit(program)
  const lanes = programPolicies(program).map(({ lane, path }) => {
    const kind = policy[lane]?.kind ?? knownPolicyKind(program.release, lane, path)
    return { lane, kind, info: policyInfo(lane, kind) }
  })
  const laneKeys = lanes.map(({ lane }) => lane).join('\u0000')
  const [selectedLane, setLane] = useState<PolicyLane | undefined>(initialLane)
  const [filter, setFilter] = useState<ItemFilter>('all')
  const [pages, setPages] = useState([0])
  const [retry, setRetry] = useState(0)
  const selected = lanes.find((entry) => entry.lane === selectedLane) ?? lanes[0]
  const lane = selected?.lane
  const offset = pages.at(-1)!
  const base = `program=${program.id}&release=${program.release}`
  const roles = lane === undefined ? undefined : policy[lane]
  const canReviewLane = Boolean(address && (roles?.guardians ?? roles?.reviewers)?.includes(address))
  const constraint =
    (filter === 'mine' && !address) || (filter === 'review' && !canReviewLane) ? 'all' : filter
  const fromWorkspace = offset === 0 && constraint === 'all'
  const forWallet = constraint === 'mine' || constraint === 'review'
  const page = useTreasuryRead<ActivityPage>(
    fromWorkspace || !lane || program.pruned
      ? null
      : `view=activity&${base}&lane=${lane}&offset=${offset}&filter=${constraint}${forWallet ? `&address=${address}` : ''}`,
    revision + retry,
  )
  const records = fromWorkspace && lane ? activity[lane] : page.data
  const next = records?.next
  const availableRoles = lanes.flatMap((entry) => {
    if (!address) return []
    const roles = policy[entry.lane]
    if (address === roles?.submitter && program.status === 'active')
      return [{ ...entry, review: false }]
    if ((roles?.guardians ?? roles?.reviewers)?.includes(address) && program.activeReservations !== '0')
      return [{ ...entry, review: true }]
    return []
  })

  useEffect(() => {
    if (!initialLane || !lanes.some((entry) => entry.lane === initialLane)) return
    setLane(initialLane)
    setFilter('all')
    setPages([0])
  }, [initialLane, laneKeys])

  function select(nextLane: PolicyLane, nextFilter: ItemFilter) {
    setLane(nextLane)
    setFilter(nextFilter)
    setPages([0])
  }

  if (!selected) return <EmptyState icon="layers" title="Add a spending policy to start recording reservations." />
  const { kind, info } = selected

  return (
    <div className="activity-panel">
      {address &&
        (availableRoles.length > 0 || (address === refund?.recipient && !refund.paid)) && (
          <div className="task-shortcuts">
            <span className="label-mono">Your actions</span>
            {availableRoles.map(({ lane: key, kind, info, review }) => (
              <button
                key={key}
                className="button button-small button-outline"
                type="button"
                onClick={() => (review ? select(key, 'review') : onPolicy(key))}
              >
                {kind === 'optimistic'
                  ? review ? `Review ${info.title.toLowerCase()} proposals` : 'Propose spending'
                  : review ? `Review ${info.title.toLowerCase()}` : `Submit ${info.item.toLowerCase()}`}
              </button>
            ))}
            {address === refund?.recipient && !refund.paid && (
              <button
                type="button"
                className="button button-small button-outline"
                onClick={onRefund}
              >
                Withdraw refund
              </button>
            )}
          </div>
        )}
      {program.pruned ? <EmptyState icon="receipt" title="Reservation records were pruned." /> : <>
      <div className="activity-controls">
        <div className="activity-tabs policy-tabs" role="group" aria-label="Spending policy">
          {lanes.map(({ lane: key, info }) => (
            <button
              type="button"
              aria-pressed={lane === key}
              key={key}
              onClick={() => select(key, constraint)}
            >
              {info.title}
            </button>
          ))}
        </div>
        <label className="filter-field">
          <span>Filter</span>
          <select
            value={constraint}
            onChange={(event) => {
              if (isItemFilter(event.target.value)) select(selected.lane, event.target.value)
            }}
          >
            {Object.entries(filterLabels)
              .filter(([key]) => (key !== 'mine' || address) && (key !== 'review' || canReviewLane))
              .map(([value, label]) => (
                <option key={value} value={value}>
                  {value === 'closed' && hasDynamicLanes(program.release) ? 'Rejected, expired, or canceled' : label}
                </option>
              ))}
          </select>
        </label>
      </div>
      {page.error && (
        <p className="form-error" role="alert">
          {page.error}{' '}
          <button
            type="button"
            className="quiet-link"
            disabled={page.loading}
            onClick={() => setRetry((current) => current + 1)}
          >
            Retry
          </button>
        </p>
      )}
      <div className="activity-list" aria-busy={page.loading}>
        {records?.items.map((item) => (
          <button
            type="button"
            className="activity-row"
            key={`${lane}:${item.id}`}
            aria-haspopup="dialog"
            onClick={() => onItem(item)}
          >
            <PolicyTile lane={selected.lane} kind={kind} />
            <span className="activity-info">
              <strong>
                {info.item} <span className="mono">#{item.id}</span>
              </strong>
              <small>
                Period <span className="mono">{item.period}</span>
                {address === item.recipient ? ' · Your payment' : ''}
              </small>
              {item.memo && <small className="reservation-memo">{item.memo}</small>}
            </span>
            <span className="activity-state">
              <ItemStatus item={item} />
            </span>
            <CoinAmount className="activity-amount" value={item.amount} unit={unit} />
            <Icon name="arrow" size={17} className="activity-arrow" />
          </button>
        ))}
        {page.loading && !records && <Skeleton label="Reading reservations…" />}
        {records?.items.length === 0 && (
          <EmptyState icon="layers" title="No matching reservations on this page.">
            {constraint !== 'all' || offset > 0 ? (
              <button type="button" className="quiet-link" onClick={() => select(selected.lane, 'all')}>Show all reservations</button>
            ) : (
              <button type="button" className="quiet-link" onClick={() => onPolicy(selected.lane)}>View {info.title} policy <Icon name="arrow" size={15} /></button>
            )}
          </EmptyState>
        )}
      </div>
      {(offset > 0 || next != null) && (
        <div className="pagination">
          <button
            type="button"
            className="button button-small button-outline"
            disabled={pages.length === 1 || page.loading}
            onClick={() => setPages((current) => current.slice(0, -1))}
          >
            Previous
          </button>
          <span className="label-mono">Page {pages.length}</span>
          <button
            type="button"
            className="button button-small button-outline"
            disabled={next == null || page.loading}
            onClick={() => {
              if (next != null) setPages((current) => [...current, next])
            }}
          >
            Next
          </button>
        </div>
      )}
      </>}
      {refund &&
        (constraint === 'all' ||
          (constraint === 'claimable' && !refund.paid) ||
          (constraint === 'paid' && refund.paid) ||
          (constraint === 'mine' && address === refund.recipient && !refund.paid)) && (
          <button
            type="button"
            className="activity-row activity-refund"
            aria-haspopup="dialog"
            onClick={onRefund}
          >
            <span className="candy-tile candy-green">
              <Icon name="wallet" />
            </span>
            <span className="activity-info">
              <strong>Sponsor refund</strong>
            </span>
            <span className="activity-state">
              <Status tone={refund.paid ? 'green' : 'violet'}>
                {refund.paid ? 'Paid' : 'Claimable'}
              </Status>
            </span>
            <CoinAmount className="activity-amount" value={refund.amount} unit={unit} />
            <Icon name="arrow" size={17} className="activity-arrow" />
          </button>
        )}
    </div>
  )
}
